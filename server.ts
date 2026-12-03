import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { db, getSetting, hashPasscode, initDatabase, setSetting } from './src/server/db.ts';
import {
  createRazorpayOrder,
  createStripeCheckoutSession,
  executeOrderSplitSettlement,
  getPaymentGatewayStatus,
  getStripeClient,
  verifyRazorpaySignature,
  type OrderLineItem,
} from './src/server/payments.ts';
import {
  attachSession,
  checkLockout,
  clearLockout,
  clearSessionCookie,
  isAuthorizedOperatorEmail,
  recordFailedAttempt,
  requireAuth,
  requireOperator,
  sanitizeLinkUrl,
  sanitizeMediaUrl,
  setSessionCookie,
  signSessionToken,
  validateSafeExternalUrl,
  verifyOperatorPasscode,
  type AuthenticatedRequest,
} from './src/server/security.ts';
import { syncSellerSource } from './src/server/sync.ts';

dotenv.config();
initDatabase();

const PORT = Number(process.env.PORT) || 3000;

function formatProductRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    title: String(row.title),
    subtitle: String(row.subtitle || ''),
    caption: String(row.caption || ''),
    imageUrl: String(row.image_url || ''),
    galleryUrls: JSON.parse(String(row.gallery_urls || '[]')) as string[],
    sourceUrl: String(row.source_url || ''),
    sourceId: row.source_id ? String(row.source_id) : null,
    regularPriceCents: Number(row.regular_price_cents),
    offerPriceCents: row.offer_price_cents !== null ? Number(row.offer_price_cents) : null,
    offerTag: String(row.offer_tag || ''),
    sizes: JSON.parse(String(row.sizes || '[]')) as string[],
    hue: String(row.hue || '#2F3440'),
    soleSpec: String(row.sole_spec || ''),
    sellerId: row.seller_id ? String(row.seller_id) : null,
    sellerSharePct: Number(row.seller_share_pct ?? 70),
    status: String(row.status || 'pending'),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  // Stripe Webhook must receive raw body before express.json()
  app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
    const stripe = getStripeClient();
    const sig = req.headers['stripe-signature'];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!stripe || !webhookSecret || typeof sig !== 'string') {
      res.status(400).json({ error: 'Stripe webhook configuration missing' });
      return;
    }
    try {
      const event = stripe.webhooks.constructEvent(req.body as Buffer, sig, webhookSecret);
      db.prepare(
        `INSERT INTO webhook_logs (id, provider, event_type, reference_id, signature_valid, payload_summary, created_at)
         VALUES (?, 'stripe', ?, ?, 1, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        event.type,
        event.id,
        JSON.stringify({ id: event.id, type: event.type }).slice(0, 300),
        new Date().toISOString(),
      );

      if (event.type === 'checkout.session.completed') {
        const session = event.data.object;
        const orderId = session.metadata?.order_id;
        if (orderId) {
          db.prepare(
            `UPDATE orders SET payment_status = 'paid', order_status = 'confirmed', gateway_reference = ?, updated_at = ? WHERE id = ?`,
          ).run(session.id, new Date().toISOString(), orderId);
          await executeOrderSplitSettlement({
            orderId,
            settlementMethod: 'stripe_connect',
            gatewayPaymentId:
              typeof session.payment_intent === 'string' ? session.payment_intent : session.id,
            webhookEvent: event.id,
          });
        }
      }
      res.json({ received: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid signature' });
    }
  });

  // Razorpay Webhook also uses raw body string for HMAC verification
  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json' }),
    async (req, res) => {
      const rawBody = (req.body as Buffer).toString('utf8');
      const sig = req.headers['x-razorpay-signature'];
      const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
      const valid = verifyRazorpaySignature(
        rawBody,
        typeof sig === 'string' ? sig : undefined,
        secret,
      );
      if (!valid) {
        res.status(400).json({ error: 'Invalid Razorpay webhook signature' });
        return;
      }
      try {
        const parsed = JSON.parse(rawBody) as {
          event?: string;
          payload?: {
            payment?: { entity?: { id?: string; order_id?: string; notes?: { order_id?: string } } };
          };
        };
        const paymentEntity = parsed.payload?.payment?.entity;
        const orderId = paymentEntity?.notes?.order_id;
        db.prepare(
          `INSERT INTO webhook_logs (id, provider, event_type, reference_id, signature_valid, payload_summary, created_at)
           VALUES (?, 'razorpay', ?, ?, 1, ?, ?)`,
        ).run(
          crypto.randomUUID(),
          parsed.event || 'unknown',
          paymentEntity?.id || 'none',
          rawBody.slice(0, 300),
          new Date().toISOString(),
        );

        if (parsed.event === 'payment.captured' && orderId) {
          db.prepare(
            `UPDATE orders SET payment_status = 'paid', order_status = 'confirmed', gateway_reference = ?, updated_at = ? WHERE id = ?`,
          ).run(paymentEntity?.id || '', new Date().toISOString(), orderId);
          await executeOrderSplitSettlement({
            orderId,
            settlementMethod: 'razorpay_route',
            gatewayPaymentId: paymentEntity?.id,
            webhookEvent: parsed.event,
          });
        }
        res.json({ received: true });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Webhook error' });
      }
    },
  );

  app.use(express.json({ limit: '6mb' }));
  app.use(express.text({ type: 'text/plain', limit: '256kb' }));
  app.use(attachSession);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Public Storefront Bootstrap (Zero "Admin" trace)
  app.get('/api/storefront/bootstrap', (req: AuthenticatedRequest, res) => {
    const approvedRows = db
      .prepare(`SELECT * FROM products WHERE status = 'approved' ORDER BY created_at DESC`)
      .all() as Array<Record<string, unknown>>;

    const reviewAgg = db
      .prepare(
        `SELECT product_id, COUNT(*) as count, AVG(rating) as avg_rating FROM reviews GROUP BY product_id`,
      )
      .all() as Array<{ product_id: string; count: number; avg_rating: number }>;
    const reviewMap = new Map(reviewAgg.map((r) => [r.product_id, r]));

    const products = approvedRows.map((row) => {
      const formatted = formatProductRow(row);
      const rev = reviewMap.get(formatted.id);
      return {
        ...formatted,
        reviewCount: rev ? rev.count : 0,
        averageRating: rev ? Number(rev.avg_rating.toFixed(1)) : 0,
      };
    });

    const gateways = getPaymentGatewayStatus();

    res.json({
      config: {
        accentColor: getSetting('accent_color', 'pale-blue'),
        heroScrollVh: Number(getSetting('hero_scroll_vh', '135')) || 135,
        heroMediaUrl: getSetting('hero_media_url', ''),
        privacyPolicy: getSetting('privacy_policy_text', ''),
        currency: getSetting('currency', 'USD'),
        googleClientId: process.env.VITE_GOOGLE_CLIENT_ID?.trim() || process.env.GOOGLE_CLIENT_ID?.trim() || '',
        gateways,
      },
      products,
      session: req.session
        ? {
            email: req.session.email,
            name: req.session.name,
            provider: req.session.provider,
            picture: req.session.picture || '',
            viewMode: req.session.viewMode,
            workspaceAvailable:
              req.session.role === 'operator' && isAuthorizedOperatorEmail(req.session.email),
          }
        : null,
    });
  });

  app.get('/api/products/:id', (req, res) => {
    const row = db
      .prepare(`SELECT * FROM products WHERE id = ? AND status = 'approved'`)
      .get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const reviews = db
      .prepare(
        `SELECT id, author_name, rating, comment, created_at FROM reviews WHERE product_id = ? ORDER BY created_at DESC`,
      )
      .all(req.params.id) as Array<Record<string, unknown>>;
    res.json({
      product: formatProductRow(row),
      reviews: reviews.map((r) => ({
        id: String(r.id),
        authorName: String(r.author_name),
        rating: Number(r.rating),
        comment: String(r.comment),
        createdAt: String(r.created_at),
      })),
    });
  });

  app.post('/api/products/:id/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
    const product = db
      .prepare(`SELECT id FROM products WHERE id = ? AND status = 'approved'`)
      .get(req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const rating = Number(req.body?.rating);
    const comment = String(req.body?.comment || '').trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Rating must be between 1 and 5' });
      return;
    }
    if (comment.length < 3 || comment.length > 600) {
      res.status(400).json({ error: 'Review comment must be 3 to 600 characters' });
      return;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO reviews (id, product_id, author_name, author_email, rating, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.params.id, req.session!.name, req.session!.email, rating, comment, now);

    res.status(201).json({
      review: {
        id,
        authorName: req.session!.name,
        rating,
        comment,
        createdAt: now,
      },
    });
  });

  // Bag & Favorites endpoints (persisted in SQLite per sessionKey or authenticated email)
  function getActorScope(req: AuthenticatedRequest) {
    const sessionKey = String(req.headers['x-session-id'] || req.query.sessionKey || 'anon').slice(
      0,
      80,
    );
    const userEmail = req.session?.email || null;
    return { sessionKey, userEmail };
  }

  app.get('/api/bag', (req: AuthenticatedRequest, res) => {
    const { sessionKey, userEmail } = getActorScope(req);
    const rows = (
      userEmail
        ? db
            .prepare(
              `SELECT b.id, b.size, b.quantity, p.* FROM bag_items b
               JOIN products p ON p.id = b.product_id
               WHERE (b.user_email = ? OR b.session_key = ?) AND p.status = 'approved'
               ORDER BY b.created_at DESC`,
            )
            .all(userEmail, sessionKey)
        : db
            .prepare(
              `SELECT b.id, b.size, b.quantity, p.* FROM bag_items b
               JOIN products p ON p.id = b.product_id
               WHERE b.session_key = ? AND p.status = 'approved'
               ORDER BY b.created_at DESC`,
            )
            .all(sessionKey)
    ) as Array<Record<string, unknown>>;

    res.json({
      items: rows.map((r) => ({
        bagItemId: String(r.id),
        size: String(r.size),
        quantity: Number(r.quantity),
        product: formatProductRow(r),
      })),
    });
  });

  app.post('/api/bag', (req: AuthenticatedRequest, res) => {
    const { sessionKey, userEmail } = getActorScope(req);
    const productId = String(req.body?.productId || '');
    const size = String(req.body?.size || 'US 9').slice(0, 20);
    const quantity = Math.max(1, Math.min(10, Number(req.body?.quantity) || 1));

    const prod = db
      .prepare(`SELECT id FROM products WHERE id = ? AND status = 'approved'`)
      .get(productId);
    if (!prod) {
      res.status(404).json({ error: 'Product unavailable' });
      return;
    }

    const existing = db
      .prepare(
        `SELECT id, quantity FROM bag_items WHERE product_id = ? AND size = ? AND (session_key = ? OR (? IS NOT NULL AND user_email = ?))`,
      )
      .get(productId, size, sessionKey, userEmail, userEmail) as
      | { id: string; quantity: number }
      | undefined;

    if (existing) {
      db.prepare('UPDATE bag_items SET quantity = ? WHERE id = ?').run(
        Math.min(10, existing.quantity + quantity),
        existing.id,
      );
    } else {
      db.prepare(
        `INSERT INTO bag_items (id, session_key, user_email, product_id, size, quantity, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(crypto.randomUUID(), sessionKey, userEmail, productId, size, quantity, new Date().toISOString());
    }
    res.status(201).json({ ok: true });
  });

  app.patch('/api/bag/:id', (req: AuthenticatedRequest, res) => {
    const { sessionKey, userEmail } = getActorScope(req);
    const quantity = Number(req.body?.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      res.status(400).json({ error: 'Quantity must be 1 to 10' });
      return;
    }
    db.prepare(
      `UPDATE bag_items SET quantity = ? WHERE id = ? AND (session_key = ? OR (? IS NOT NULL AND user_email = ?))`,
    ).run(quantity, req.params.id, sessionKey, userEmail, userEmail);
    res.json({ ok: true });
  });

  app.delete('/api/bag/:id', (req: AuthenticatedRequest, res) => {
    const { sessionKey, userEmail } = getActorScope(req);
    db.prepare(
      `DELETE FROM bag_items WHERE id = ? AND (session_key = ? OR (? IS NOT NULL AND user_email = ?))`,
    ).run(req.params.id, sessionKey, userEmail, userEmail);
    res.json({ ok: true });
  });

  app.get('/api/favorites', (req: AuthenticatedRequest, res) => {
    const { sessionKey, userEmail } = getActorScope(req);
    const rows = (
      userEmail
        ? db
            .prepare(
              `SELECT DISTINCT product_id FROM favorites WHERE user_email = ? OR session_key = ?`,
            )
            .all(userEmail, sessionKey)
        : db.prepare(`SELECT DISTINCT product_id FROM favorites WHERE session_key = ?`).all(sessionKey)
    ) as Array<{ product_id: string }>;
    res.json({ productIds: rows.map((r) => r.product_id) });
  });

  app.post('/api/favorites/toggle', (req: AuthenticatedRequest, res) => {
    const { sessionKey, userEmail } = getActorScope(req);
    const productId = String(req.body?.productId || '');
    const prod = db
      .prepare(`SELECT id FROM products WHERE id = ? AND status = 'approved'`)
      .get(productId);
    if (!prod) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const existing = db
      .prepare(
        `SELECT id FROM favorites WHERE product_id = ? AND (session_key = ? OR (? IS NOT NULL AND user_email = ?))`,
      )
      .get(productId, sessionKey, userEmail, userEmail) as { id: string } | undefined;

    if (existing) {
      db.prepare('DELETE FROM favorites WHERE id = ?').run(existing.id);
      res.json({ favorited: false });
    } else {
      db.prepare(
        `INSERT INTO favorites (id, session_key, user_email, product_id, created_at) VALUES (?, ?, ?, ?, ?)`,
      ).run(crypto.randomUUID(), sessionKey, userEmail, productId, new Date().toISOString());
      res.json({ favorited: true });
    }
  });

  // Live Visitor & Traffic Analytics Ingestion
  app.post('/api/analytics/event', (req, res) => {
    try {
      const payload =
        typeof req.body === 'string'
          ? (JSON.parse(req.body) as Record<string, unknown>)
          : (req.body as Record<string, unknown>);
      const sessionId = String(payload?.sessionId || '').slice(0, 80);
      const eventType = String(payload?.eventType || 'page_view').slice(0, 40);
      const allowedTypes = new Set(['page_view', 'page_exit', 'product_view', 'ad_click']);
      if (!sessionId || !allowedTypes.has(eventType)) {
        res.status(204).end();
        return;
      }
      const utmSource = String(payload?.utmSource || 'direct')
        .toLowerCase()
        .slice(0, 60);
      const utmMedium = String(payload?.utmMedium || '').slice(0, 60);
      const utmCampaign = String(payload?.utmCampaign || '').slice(0, 80);
      const referrer = String(payload?.referrer || '').slice(0, 200);
      const deviceType = String(payload?.deviceType || 'desktop').slice(0, 20);
      const productId = payload?.productId ? String(payload.productId).slice(0, 80) : null;
      const reqPath = String(payload?.path || '/').slice(0, 120);

      db.prepare(
        `INSERT INTO analytics_events (
          id, session_id, event_type, path, product_id, utm_source, utm_medium,
          utm_campaign, referrer, device_type, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        sessionId,
        eventType,
        reqPath,
        productId,
        utmSource || 'direct',
        utmMedium,
        utmCampaign,
        referrer,
        deviceType,
        new Date().toISOString(),
      );

      if (utmCampaign) {
        db.prepare(`UPDATE ad_campaigns SET clicks = clicks + 1 WHERE utm_campaign = ?`).run(
          utmCampaign,
        );
      }
    } catch {
      // Ignore malformed beacon
    }
    res.status(204).end();
  });

  // Authentication: Two-step Email -> Passcode (strict 2-email rule) & Google OAuth
  app.post('/api/auth/email-step', (req, res) => {
    const rawEmail = String(req.body?.email || '').trim().toLowerCase();
    const rawName = String(req.body?.name || '').trim().slice(0, 80);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address' });
      return;
    }

    if (isAuthorizedOperatorEmail(rawEmail)) {
      res.json({
        step: 'passcode_required',
        email: rawEmail,
      });
      return;
    }

    const displayName = rawName || rawEmail.split('@')[0];
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (id, email, name, auth_provider, picture, created_at, last_seen_at)
       VALUES (?, ?, ?, 'email', '', ?, ?)
       ON CONFLICT(email) DO UPDATE SET name = excluded.name, last_seen_at = excluded.last_seen_at`,
    ).run(crypto.randomUUID(), rawEmail, displayName, now, now);

    const token = signSessionToken({
      email: rawEmail,
      name: displayName,
      role: 'customer',
      viewMode: 'customer',
      provider: 'email',
    });
    setSessionCookie(res, token);

    res.json({
      step: 'signed_in',
      token,
      session: {
        email: rawEmail,
        name: displayName,
        provider: 'email',
        picture: '',
        viewMode: 'customer',
        workspaceAvailable: false,
      },
    });
  });

  app.post('/api/auth/verify-passcode', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const passcode = String(req.body?.passcode || '').trim();
    if (!isAuthorizedOperatorEmail(email)) {
      res.status(403).json({ error: 'Unauthorized account' });
      return;
    }

    const lockKey = `${email}:${req.ip || 'unknown'}`;
    const lockState = checkLockout(lockKey);
    if (lockState.locked) {
      res.status(429).json({
        error: `Too many failed attempts. Try again in ${Math.ceil(lockState.retryAfterSec / 60)} minutes.`,
      });
      return;
    }

    if (!verifyOperatorPasscode(passcode)) {
      const attemptInfo = recordFailedAttempt(lockKey);
      res.status(401).json({
        error: attemptInfo.locked
          ? 'Passcode locked for 15 minutes due to repeated failed attempts.'
          : `Invalid passcode. ${attemptInfo.attemptsRemaining} attempts remaining.`,
      });
      return;
    }

    clearLockout(lockKey);
    const now = new Date().toISOString();
    const displayName = email.split('@')[0];
    db.prepare(
      `INSERT INTO users (id, email, name, auth_provider, picture, created_at, last_seen_at)
       VALUES (?, ?, ?, 'email', '', ?, ?)
       ON CONFLICT(email) DO UPDATE SET last_seen_at = excluded.last_seen_at`,
    ).run(crypto.randomUUID(), email, displayName, now, now);

    const token = signSessionToken({
      email,
      name: displayName,
      role: 'operator',
      viewMode: 'workspace',
      provider: 'email',
    });
    setSessionCookie(res, token);

    res.json({
      token,
      session: {
        email,
        name: displayName,
        provider: 'email',
        picture: '',
        viewMode: 'workspace',
        workspaceAvailable: true,
      },
    });
  });

  // Real Google ID Token / OAuth2 UserInfo verification
  app.post('/api/auth/google', async (req, res) => {
    const idToken = String(req.body?.idToken || '').trim();
    const accessToken = String(req.body?.accessToken || '').trim();
    if (!idToken && !accessToken) {
      res.status(400).json({ error: 'Google credential token is required' });
      return;
    }

    try {
      let email = '';
      let name = '';
      let picture = '';

      if (idToken) {
        const verifyRes = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
        );
        if (!verifyRes.ok) {
          res.status(401).json({ error: 'Invalid Google ID token' });
          return;
        }
        const info = (await verifyRes.json()) as {
          email?: string;
          email_verified?: string | boolean;
          name?: string;
          picture?: string;
          aud?: string;
        };
        const expectedClientId =
          process.env.VITE_GOOGLE_CLIENT_ID?.trim() || process.env.GOOGLE_CLIENT_ID?.trim();
        if (expectedClientId && info.aud !== expectedClientId) {
          res.status(401).json({ error: 'Google token audience mismatch' });
          return;
        }
        if (!info.email || String(info.email_verified) === 'false') {
          res.status(401).json({ error: 'Google email is not verified' });
          return;
        }
        email = info.email.toLowerCase();
        name = info.name || email.split('@')[0];
        picture = sanitizeMediaUrl(info.picture);
      } else {
        const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!userRes.ok) {
          res.status(401).json({ error: 'Invalid Google access token' });
          return;
        }
        const info = (await userRes.json()) as {
          email?: string;
          email_verified?: boolean;
          name?: string;
          picture?: string;
        };
        if (!info.email || info.email_verified === false) {
          res.status(401).json({ error: 'Google email is not verified' });
          return;
        }
        email = info.email.toLowerCase();
        name = info.name || email.split('@')[0];
        picture = sanitizeMediaUrl(info.picture);
      }

      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO users (id, email, name, auth_provider, picture, created_at, last_seen_at)
         VALUES (?, ?, ?, 'google', ?, ?, ?)
         ON CONFLICT(email) DO UPDATE SET name = excluded.name, picture = excluded.picture, auth_provider = 'google', last_seen_at = excluded.last_seen_at`,
      ).run(crypto.randomUUID(), email, name, picture, now, now);

      // Even if a Google login email happens to match an operator email, keep them in customer role until passcode verification
      const token = signSessionToken({
        email,
        name,
        role: 'customer',
        viewMode: 'customer',
        provider: 'google',
        picture,
      });
      setSessionCookie(res, token);

      res.json({
        token,
        session: {
          email,
          name,
          provider: 'google',
          picture,
          viewMode: 'customer',
          workspaceAvailable: false,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Google auth error' });
    }
  });

  app.post('/api/auth/switch-view', requireOperator, (req: AuthenticatedRequest, res) => {
    const viewMode = req.body?.viewMode === 'workspace' ? 'workspace' : 'customer';
    const token = signSessionToken({
      email: req.session!.email,
      name: req.session!.name,
      role: 'operator',
      viewMode,
      provider: req.session!.provider,
      picture: req.session!.picture,
    });
    setSessionCookie(res, token);
    res.json({
      token,
      viewMode,
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // Real Checkout (Stripe Connect, Razorpay Route, or COD)
  app.post('/api/checkout', async (req: AuthenticatedRequest, res) => {
    try {
      const customerName = String(req.body?.customerName || '').trim().slice(0, 100);
      const customerEmail = String(req.body?.customerEmail || req.session?.email || '')
        .trim()
        .toLowerCase();
      const customerPhone = String(req.body?.customerPhone || '').trim().slice(0, 30);
      const shippingAddress = String(req.body?.shippingAddress || '').trim().slice(0, 260);
      const postalCode = String(req.body?.postalCode || '').trim().slice(0, 20);
      const paymentMethod = String(req.body?.paymentMethod || '');
      const utmSource = String(req.body?.utmSource || 'direct').slice(0, 60);
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

      if (!customerName || !customerEmail || !customerPhone || !shippingAddress || !postalCode) {
        res.status(400).json({ error: 'All shipping and contact fields are required' });
        return;
      }
      if (!['card', 'online_upi', 'cod'].includes(paymentMethod)) {
        res.status(400).json({ error: 'Unsupported payment method' });
        return;
      }
      if (!rawItems.length) {
        res.status(400).json({ error: 'Bag is empty' });
        return;
      }

      const verifiedItems: OrderLineItem[] = [];
      let totalCents = 0;

      for (const entry of rawItems) {
        const productId = String(entry?.productId || '');
        const size = String(entry?.size || 'US 9').slice(0, 20);
        const qty = Math.max(1, Math.min(10, Number(entry?.quantity) || 1));

        const prod = db
          .prepare(`SELECT p.*, s.seller_payout_account FROM products p LEFT JOIN seller_sources s ON s.id = p.seller_id WHERE p.id = ? AND p.status = 'approved'`)
          .get(productId) as Record<string, unknown> | undefined;
        if (!prod) {
          res.status(400).json({ error: 'One or more products are no longer available' });
          return;
        }
        const unitPrice =
          prod.offer_price_cents !== null && Number(prod.offer_price_cents) > 0
            ? Number(prod.offer_price_cents)
            : Number(prod.regular_price_cents);
        totalCents += unitPrice * qty;
        verifiedItems.push({
          productId: String(prod.id),
          title: String(prod.title),
          size,
          quantity: qty,
          unitPriceCents: unitPrice,
          sellerId: prod.seller_id ? String(prod.seller_id) : 'studio_house',
          sellerSharePct: Number(prod.seller_share_pct ?? 70),
          sellerPayoutAccount: String(prod.seller_payout_account || ''),
        });
      }

      const orderId = crypto.randomUUID();
      const orderNumber = `KS-${Date.now().toString().slice(-6)}-${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;
      const currency = getSetting('currency', 'USD');
      const now = new Date().toISOString();
      const gatewayProvider =
        paymentMethod === 'card'
          ? 'stripe'
          : paymentMethod === 'online_upi'
            ? 'razorpay'
            : 'cod';

      const originUrl =
        process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

      if (paymentMethod === 'card') {
        const stripeSession = await createStripeCheckoutSession({
          orderId,
          orderNumber,
          customerEmail,
          items: verifiedItems,
          totalCents,
          currency,
          originUrl,
        });
        db.prepare(
          `INSERT INTO orders (
            id, order_number, customer_name, customer_email, customer_phone,
            shipping_address, postal_code, items_json, total_cents, currency,
            payment_method, payment_status, order_status, gateway_provider,
            gateway_reference, utm_source, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'new', 'stripe', ?, ?, ?, ?)`,
        ).run(
          orderId,
          orderNumber,
          customerName,
          customerEmail,
          customerPhone,
          shippingAddress,
          postalCode,
          JSON.stringify(verifiedItems),
          totalCents,
          currency,
          paymentMethod,
          stripeSession.sessionId,
          utmSource,
          now,
          now,
        );
        res.status(201).json({
          orderId,
          orderNumber,
          paymentMethod,
          checkoutUrl: stripeSession.checkoutUrl,
        });
        return;
      }

      if (paymentMethod === 'online_upi') {
        const rzpOrder = await createRazorpayOrder({
          orderId,
          orderNumber,
          totalCents,
          currency,
        });
        db.prepare(
          `INSERT INTO orders (
            id, order_number, customer_name, customer_email, customer_phone,
            shipping_address, postal_code, items_json, total_cents, currency,
            payment_method, payment_status, order_status, gateway_provider,
            gateway_reference, utm_source, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'new', 'razorpay', ?, ?, ?, ?)`,
        ).run(
          orderId,
          orderNumber,
          customerName,
          customerEmail,
          customerPhone,
          shippingAddress,
          postalCode,
          JSON.stringify(verifiedItems),
          totalCents,
          currency,
          paymentMethod,
          rzpOrder.razorpayOrderId,
          utmSource,
          now,
          now,
        );
        res.status(201).json({
          orderId,
          orderNumber,
          paymentMethod,
          razorpay: rzpOrder,
        });
        return;
      }

      // Cash on Delivery (COD)
      db.prepare(
        `INSERT INTO orders (
          id, order_number, customer_name, customer_email, customer_phone,
          shipping_address, postal_code, items_json, total_cents, currency,
          payment_method, payment_status, order_status, gateway_provider,
          gateway_reference, utm_source, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'cod', 'pending', 'new', ?, '', ?, ?, ?)`,
      ).run(
        orderId,
        orderNumber,
        customerName,
        customerEmail,
        customerPhone,
        shippingAddress,
        postalCode,
        JSON.stringify(verifiedItems),
        totalCents,
        currency,
        gatewayProvider,
        utmSource,
        now,
        now,
      );

      // Clear caller bag after confirmed order creation
      const sessionKey = String(req.headers['x-session-id'] || '').slice(0, 80);
      if (sessionKey || req.session?.email) {
        db.prepare(
          `DELETE FROM bag_items WHERE session_key = ? OR (? IS NOT NULL AND user_email = ?)`,
        ).run(sessionKey, req.session?.email || null, req.session?.email || null);
      }

      res.status(201).json({
        orderId,
        orderNumber,
        paymentMethod: 'cod',
        totalCents,
        currency,
        orderStatus: 'new',
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Checkout failed' });
    }
  });

  app.post('/api/checkout/razorpay-verify', async (req, res) => {
    const razorpayOrderId = String(req.body?.razorpay_order_id || '');
    const razorpayPaymentId = String(req.body?.razorpay_payment_id || '');
    const razorpaySignature = String(req.body?.razorpay_signature || '');
    const secret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    if (!secret || razorpaySignature !== expected) {
      res.status(400).json({ error: 'Razorpay payment signature verification failed' });
      return;
    }

    const order = db
      .prepare('SELECT id, order_number FROM orders WHERE gateway_reference = ?')
      .get(razorpayOrderId) as { id: string; order_number: string } | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    db.prepare(
      `UPDATE orders SET payment_status = 'paid', order_status = 'confirmed', gateway_reference = ?, updated_at = ? WHERE id = ?`,
    ).run(razorpayPaymentId, new Date().toISOString(), order.id);

    await executeOrderSplitSettlement({
      orderId: order.id,
      settlementMethod: 'razorpay_route',
      gatewayPaymentId: razorpayPaymentId,
      webhookEvent: 'client_verified',
    });

    res.json({ ok: true, orderNumber: order.order_number });
  });

  app.get('/api/orders/track/:orderNumber', (req, res) => {
    const order = db
      .prepare(
        `SELECT order_number, total_cents, currency, payment_method, payment_status, order_status, items_json, created_at
         FROM orders WHERE order_number = ?`,
      )
      .get(req.params.orderNumber) as Record<string, unknown> | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    res.json({
      orderNumber: String(order.order_number),
      totalCents: Number(order.total_cents),
      currency: String(order.currency),
      paymentMethod: String(order.payment_method),
      paymentStatus: String(order.payment_status),
      orderStatus: String(order.order_status),
      items: JSON.parse(String(order.items_json)),
      createdAt: String(order.created_at),
    });
  });

  // =========================================================================
  // PROTECTED MANAGEMENT WORKSPACE ROUTES (Strictly 2 Authorized Emails)
  // =========================================================================

  app.get('/api/workspace/overview', requireOperator, (_req, res) => {
    const products = (
      db.prepare('SELECT * FROM products ORDER BY created_at DESC').all() as Array<
        Record<string, unknown>
      >
    ).map(formatProductRow);

    const sources = db
      .prepare('SELECT * FROM seller_sources ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;

    const orders = db
      .prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 250')
      .all() as Array<Record<string, unknown>>;

    const ledger = db
      .prepare('SELECT * FROM split_ledger ORDER BY created_at DESC LIMIT 100')
      .all() as Array<Record<string, unknown>>;

    const webhookLogs = db
      .prepare('SELECT * FROM webhook_logs ORDER BY created_at DESC LIMIT 50')
      .all() as Array<Record<string, unknown>>;

    const campaigns = db
      .prepare('SELECT * FROM ad_campaigns ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;

    // Real Analytics Calculations (starts at 0 until real events occur)
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayOrders = orders.filter((o) => String(o.created_at).startsWith(todayPrefix));
    const todayRevenueCents = todayOrders
      .filter((o) => o.order_status !== 'cancelled')
      .reduce((acc, o) => acc + Number(o.total_cents), 0);

    const totalVisitorsRow = db
      .prepare(
        `SELECT COUNT(DISTINCT session_id) as visitors FROM analytics_events WHERE event_type = 'page_view'`,
      )
      .get() as { visitors: number };
    const totalPageViewsRow = db
      .prepare(`SELECT COUNT(*) as views FROM analytics_events WHERE event_type = 'page_view'`)
      .get() as { views: number };
    const totalExitsRow = db
      .prepare(
        `SELECT COUNT(DISTINCT session_id) as exits FROM analytics_events WHERE event_type = 'page_exit'`,
      )
      .get() as { exits: number };

    const sourceBreakdown = db
      .prepare(
        `SELECT utm_source as source, COUNT(DISTINCT session_id) as visitors, COUNT(*) as views
         FROM analytics_events WHERE event_type = 'page_view'
         GROUP BY utm_source ORDER BY visitors DESC`,
      )
      .all() as Array<{ source: string; visitors: number; views: number }>;

    const recentSessions = db
      .prepare(
        `SELECT session_id, MAX(utm_source) as utm_source, MAX(device_type) as device_type,
                MAX(CASE WHEN event_type = 'page_exit' THEN 1 ELSE 0 END) as exited,
                MIN(created_at) as arrived_at, MAX(created_at) as last_event_at,
                MAX(path) as last_path
         FROM analytics_events
         GROUP BY session_id
         ORDER BY arrived_at DESC LIMIT 25`,
      )
      .all() as Array<Record<string, unknown>>;

    // 7-day order & visitor chart series
    const chartDays: Array<{ date: string; orders: number; revenueCents: number; visitors: number }> =
      [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      const dayOrders = orders.filter((o) => String(o.created_at).startsWith(d));
      const dayVis = db
        .prepare(
          `SELECT COUNT(DISTINCT session_id) as c FROM analytics_events WHERE event_type = 'page_view' AND created_at LIKE ?`,
        )
        .get(`${d}%`) as { c: number };
      chartDays.push({
        date: d,
        orders: dayOrders.length,
        revenueCents: dayOrders
          .filter((o) => o.order_status !== 'cancelled')
          .reduce((sum, o) => sum + Number(o.total_cents), 0),
        visitors: dayVis.c,
      });
    }

    res.json({
      products,
      sources: sources.map((s) => ({
        id: String(s.id),
        name: String(s.name),
        feedUrl: String(s.feed_url),
        feedType: String(s.feed_type),
        sellerPayoutAccount: String(s.seller_payout_account),
        splitPct: Number(s.split_pct),
        lastSyncedAt: s.last_synced_at ? String(s.last_synced_at) : null,
        status: String(s.status),
      })),
      orders: orders.map((o) => ({
        id: String(o.id),
        orderNumber: String(o.order_number),
        customerName: String(o.customer_name),
        customerEmail: String(o.customer_email),
        customerPhone: String(o.customer_phone),
        shippingAddress: String(o.shipping_address),
        postalCode: String(o.postal_code),
        items: JSON.parse(String(o.items_json)),
        totalCents: Number(o.total_cents),
        currency: String(o.currency),
        paymentMethod: String(o.payment_method),
        paymentStatus: String(o.payment_status),
        orderStatus: String(o.order_status),
        gatewayProvider: String(o.gateway_provider),
        gatewayReference: String(o.gateway_reference),
        utmSource: String(o.utm_source),
        createdAt: String(o.created_at),
      })),
      ledger: ledger.map((l) => ({
        id: String(l.id),
        orderId: String(l.order_id),
        orderNumber: String(l.order_number),
        sellerId: String(l.seller_id),
        sellerAccount: String(l.seller_account),
        adminAccount: String(l.admin_account),
        grossCents: Number(l.gross_cents),
        adminCents: Number(l.admin_cents),
        sellerCents: Number(l.seller_cents),
        settlementMethod: String(l.settlement_method),
        transferId: String(l.transfer_id),
        status: String(l.status),
        webhookEvent: String(l.webhook_event),
        createdAt: String(l.created_at),
      })),
      webhookLogs: webhookLogs.map((w) => ({
        id: String(w.id),
        provider: String(w.provider),
        eventType: String(w.event_type),
        referenceId: String(w.reference_id),
        signatureValid: Boolean(w.signature_valid),
        createdAt: String(w.created_at),
      })),
      campaigns: campaigns.map((c) => ({
        id: String(c.id),
        platform: String(c.platform),
        title: String(c.title),
        targetProductId: c.target_product_id ? String(c.target_product_id) : null,
        utmSource: String(c.utm_source),
        utmMedium: String(c.utm_medium),
        utmCampaign: String(c.utm_campaign),
        targetUrl: String(c.target_url),
        clicks: Number(c.clicks),
        createdAt: String(c.created_at),
      })),
      analytics: {
        todayOrdersCount: todayOrders.length,
        todayRevenueCents,
        totalVisitors: totalVisitorsRow.visitors,
        totalPageViews: totalPageViewsRow.views,
        totalExits: totalExitsRow.exits,
        sourceBreakdown,
        recentSessions,
        chartDays,
      },
      settings: {
        accentColor: getSetting('accent_color', 'pale-blue'),
        heroScrollVh: Number(getSetting('hero_scroll_vh', '135')) || 135,
        heroMediaUrl: getSetting('hero_media_url', ''),
        privacyPolicy: getSetting('privacy_policy_text', ''),
        adminPayoutAccount: getSetting('admin_payout_account', ''),
        defaultSellerSplitPct: Number(getSetting('default_seller_split_pct', '70')) || 70,
        currency: getSetting('currency', 'USD'),
        gateways: getPaymentGatewayStatus(),
      },
    });
  });

  app.post('/api/workspace/products', requireOperator, (req, res) => {
    const title = String(req.body?.title || '').trim().slice(0, 120);
    const subtitle = String(req.body?.subtitle || '').trim().slice(0, 100);
    const caption = String(req.body?.caption || '').trim().slice(0, 600);
    const imageUrl = sanitizeMediaUrl(req.body?.imageUrl);
    const sourceUrl = sanitizeLinkUrl(req.body?.sourceUrl);
    const regularPriceCents = Math.round(Number(req.body?.regularPrice) * 100);
    const rawOffer = req.body?.offerPrice !== '' && req.body?.offerPrice !== null && req.body?.offerPrice !== undefined
      ? Math.round(Number(req.body?.offerPrice) * 100)
      : null;
    const offerTag = String(req.body?.offerTag || '').trim().slice(0, 40);
    const hue = /^#[0-9a-fA-F]{6}$/.test(String(req.body?.hue || '')) ? String(req.body.hue) : '#2F3440';
    const soleSpec = String(req.body?.soleSpec || 'Dual-density elastomer & carbon shank').slice(0, 120);
    const sellerId = req.body?.sellerId ? String(req.body.sellerId) : null;
    const sellerSharePct = Math.max(0, Math.min(100, Number(req.body?.sellerSharePct) || 70));
    const sizes = Array.isArray(req.body?.sizes) && req.body.sizes.length
      ? req.body.sizes.map((s: unknown) => String(s).trim()).filter(Boolean)
      : ['US 7', 'US 8', 'US 9', 'US 10', 'US 11', 'US 12'];
    const status = req.body?.approveImmediately === false ? 'pending' : 'approved';

    if (!title || !Number.isFinite(regularPriceCents) || regularPriceCents <= 0) {
      res.status(400).json({ error: 'Product title and valid regular price are required' });
      return;
    }
    const offerPriceCents =
      rawOffer !== null && Number.isFinite(rawOffer) && rawOffer > 0 && rawOffer < regularPriceCents
        ? rawOffer
        : null;

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO products (
        id, title, subtitle, caption, image_url, gallery_urls, source_url,
        regular_price_cents, offer_price_cents, offer_tag, sizes, hue, sole_spec,
        seller_id, seller_share_pct, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      title,
      subtitle,
      caption,
      imageUrl,
      sourceUrl,
      regularPriceCents,
      offerPriceCents,
      offerTag,
      JSON.stringify(sizes),
      hue,
      soleSpec,
      sellerId,
      sellerSharePct,
      status,
      now,
      now,
    );

    const created = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ product: formatProductRow(created) });
  });

  app.post('/api/workspace/products/:id/decision', requireOperator, (req, res) => {
    const decision = String(req.body?.decision || '');
    if (!['approved', 'discarded', 'pending'].includes(decision)) {
      res.status(400).json({ error: 'Invalid product decision' });
      return;
    }
    db.prepare('UPDATE products SET status = ?, updated_at = ? WHERE id = ?').run(
      decision,
      new Date().toISOString(),
      req.params.id,
    );
    res.json({ ok: true, status: decision });
  });

  app.delete('/api/workspace/products/:id', requireOperator, (req, res) => {
    db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/workspace/seller-sources', requireOperator, async (req, res) => {
    try {
      const name = String(req.body?.name || '').trim().slice(0, 80);
      const feedUrlRaw = String(req.body?.feedUrl || '').trim();
      const feedType = req.body?.feedType === 'csv' ? 'csv' : 'json';
      const sellerPayoutAccount = String(req.body?.sellerPayoutAccount || '').trim().slice(0, 120);
      const splitPct = Math.max(0, Math.min(100, Number(req.body?.splitPct) || 70));

      if (!name || !feedUrlRaw) {
        res.status(400).json({ error: 'Source name and feed URL are required' });
        return;
      }
      const safeUrl = await validateSafeExternalUrl(feedUrlRaw);
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO seller_sources (id, name, feed_url, feed_type, seller_payout_account, split_pct, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
      ).run(id, name, safeUrl.toString(), feedType, sellerPayoutAccount, splitPct, now);

      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid seller source' });
    }
  });

  app.post('/api/workspace/seller-sources/:id/sync', requireOperator, async (req, res) => {
    try {
      const result = await syncSellerSource(req.params.id);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Sync failed' });
    }
  });

  app.delete('/api/workspace/seller-sources/:id', requireOperator, (req, res) => {
    db.prepare('DELETE FROM seller_sources WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  app.patch('/api/workspace/orders/:id/status', requireOperator, async (req, res) => {
    const nextStatus = String(req.body?.orderStatus || '');
    if (!['new', 'confirmed', 'shipped', 'delivered', 'cancelled'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid order status' });
      return;
    }

    const order = db
      .prepare('SELECT id, payment_method, payment_status FROM orders WHERE id = ?')
      .get(req.params.id) as
      | { id: string; payment_method: string; payment_status: string }
      | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const now = new Date().toISOString();
    const nextPaymentStatus =
      nextStatus === 'delivered' && order.payment_method === 'cod'
        ? 'paid'
        : order.payment_status;

    db.prepare(
      'UPDATE orders SET order_status = ?, payment_status = ?, updated_at = ? WHERE id = ?',
    ).run(nextStatus, nextPaymentStatus, now, order.id);

    if (nextStatus === 'delivered' && order.payment_method === 'cod') {
      await executeOrderSplitSettlement({
        orderId: order.id,
        settlementMethod: 'cod_settlement',
        webhookEvent: 'cod_delivered_and_paid',
      });
    }

    res.json({ ok: true, orderStatus: nextStatus, paymentStatus: nextPaymentStatus });
  });

  app.post('/api/workspace/campaigns', requireOperator, (req, res) => {
    const platform = String(req.body?.platform || 'Instagram').slice(0, 40);
    const title = String(req.body?.title || '').trim().slice(0, 100);
    const targetProductId = req.body?.targetProductId ? String(req.body.targetProductId) : null;
    const utmSource = platform.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const utmMedium = String(req.body?.utmMedium || 'paid_social').slice(0, 40);
    const utmCampaign = String(
      req.body?.utmCampaign || `ks_${utmSource}_${Date.now().toString().slice(-5)}`,
    )
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');

    const baseOrigin = String(req.body?.baseOrigin || '').trim() || '/';
    const params = new URLSearchParams();
    if (targetProductId) params.set('product', targetProductId);
    params.set('utm_source', utmSource);
    params.set('utm_medium', utmMedium);
    params.set('utm_campaign', utmCampaign);
    const targetUrl = `${baseOrigin.replace(/\/$/, '')}/?${params.toString()}`;

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO ad_campaigns (id, platform, title, target_product_id, utm_source, utm_medium, utm_campaign, target_url, clicks, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    ).run(
      id,
      platform,
      title || `${platform} Launch`,
      targetProductId,
      utmSource,
      utmMedium,
      utmCampaign,
      targetUrl,
      now,
    );

    res.status(201).json({ id, targetUrl });
  });

  app.patch('/api/workspace/settings', requireOperator, (req, res) => {
    const allowedAccents = new Set(['pale-blue', 'mid-blue', 'deep-slate-blue', 'warm-sand']);
    if (req.body?.accentColor && allowedAccents.has(String(req.body.accentColor))) {
      setSetting('accent_color', String(req.body.accentColor));
    }
    if (req.body?.heroScrollVh !== undefined) {
      const vh = Math.max(80, Math.min(260, Number(req.body.heroScrollVh) || 135));
      setSetting('hero_scroll_vh', String(vh));
    }
    if (req.body?.heroMediaUrl !== undefined) {
      setSetting('hero_media_url', sanitizeMediaUrl(req.body.heroMediaUrl));
    }
    if (req.body?.privacyPolicy !== undefined) {
      setSetting('privacy_policy_text', String(req.body.privacyPolicy).slice(0, 8000));
    }
    if (req.body?.adminPayoutAccount !== undefined) {
      setSetting('admin_payout_account', String(req.body.adminPayoutAccount).trim().slice(0, 120));
    }
    if (req.body?.defaultSellerSplitPct !== undefined) {
      const pct = Math.max(0, Math.min(100, Number(req.body.defaultSellerSplitPct) || 70));
      setSetting('default_seller_split_pct', String(pct));
    }
    if (req.body?.currency && ['USD', 'INR', 'EUR', 'GBP'].includes(String(req.body.currency))) {
      setSetting('currency', String(req.body.currency));
    }
    res.json({ ok: true });
  });

  app.post('/api/workspace/passcode', requireOperator, (req, res) => {
    const currentPasscode = String(req.body?.currentPasscode || '');
    const nextPasscode = String(req.body?.nextPasscode || '').trim();
    if (!verifyOperatorPasscode(currentPasscode)) {
      res.status(401).json({ error: 'Current passcode is incorrect' });
      return;
    }
    if (nextPasscode.length < 4 || nextPasscode.length > 32) {
      res.status(400).json({ error: 'New passcode must be 4 to 32 characters' });
      return;
    }
    setSetting('passcode_hash', hashPasscode(nextPasscode));
    res.json({ ok: true });
  });

  const httpServer = http.createServer(app);

  // Vite Dev Middleware or Static Production Build
  if (process.env.NODE_ENV !== 'production') {
    // Serve Web App Manifest in dev even when dev SW caching is disabled
    app.get('/manifest.webmanifest', (_req, res) => {
      res.setHeader('Content-Type', 'application/manifest+json');
      res.setHeader('Cache-Control', 'no-cache');
      res.json({
        id: '/',
        name: 'KINETIC SOLE — Custom Footwear House',
        short_name: 'KINETIC SOLE',
        description:
          'Custom footwear and engineered performance sneakers designed from the ground up.',
        theme_color: '#07070A',
        background_color: '#07070A',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      });
    });

    // Self-unregistering cleanup worker so browsers with an older cached dev-sw.js purge stale HTML
    app.get('/dev-sw.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
        self.addEventListener('install', () => self.skipWaiting());
        self.addEventListener('activate', (event) => {
          event.waitUntil((async () => {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
            const clients = await self.clients.matchAll({ type: 'window' });
            await self.registration.unregister();
            await Promise.all(clients.map((client) => client.navigate(client.url).catch(() => null)));
          })());
        });
      `);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KINETIC SOLE server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
