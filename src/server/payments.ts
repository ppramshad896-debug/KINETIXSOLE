import crypto from 'node:crypto';
import Stripe from 'stripe';
import { db, getSetting } from './db.ts';

export function getPaymentGatewayStatus() {
  return {
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    stripePublishableKey: process.env.VITE_STRIPE_PUBLISHABLE_KEY?.trim() || '',
    razorpayConfigured: Boolean(
      process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim(),
    ),
    razorpayKeyId: process.env.RAZORPAY_KEY_ID?.trim() || '',
  };
}

export function getStripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  return new Stripe(key);
}

export interface OrderLineItem {
  productId: string;
  title: string;
  size: string;
  quantity: number;
  unitPriceCents: number;
  sellerId: string;
  sellerSharePct: number;
  sellerPayoutAccount: string;
}

export async function createStripeCheckoutSession(params: {
  orderId: string;
  orderNumber: string;
  customerEmail: string;
  items: OrderLineItem[];
  totalCents: number;
  currency: string;
  originUrl: string;
}) {
  const stripe = getStripeClient();
  if (!stripe) {
    throw new Error(
      'Stripe is not configured on the server. Set STRIPE_SECRET_KEY in environment secrets to enable card checkout.',
    );
  }

  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = params.items.map((item) => ({
    price_data: {
      currency: params.currency.toLowerCase(),
      product_data: {
        name: `${item.title} (${item.size})`,
      },
      unit_amount: item.unitPriceCents,
    },
    quantity: item.quantity,
  }));

  const uniqueSellerAccounts = Array.from(
    new Set(params.items.map((i) => i.sellerPayoutAccount).filter((a) => a.startsWith('acct_'))),
  );

  const sessionParams: Stripe.Checkout.SessionCreateParams = {
    mode: 'payment',
    customer_email: params.customerEmail,
    line_items: lineItems,
    metadata: {
      order_id: params.orderId,
      order_number: params.orderNumber,
    },
    success_url: `${params.originUrl}/?order_status=success&order_number=${encodeURIComponent(
      params.orderNumber,
    )}`,
    cancel_url: `${params.originUrl}/?order_status=cancelled&order_number=${encodeURIComponent(
      params.orderNumber,
    )}`,
  };

  if (uniqueSellerAccounts.length === 1) {
    const sellerAccount = uniqueSellerAccounts[0];
    const totalSellerCents = params.items.reduce(
      (sum, item) =>
        sum + Math.round((item.unitPriceCents * item.quantity * item.sellerSharePct) / 100),
      0,
    );
    const applicationFee = Math.max(0, params.totalCents - totalSellerCents);
    sessionParams.payment_intent_data = {
      application_fee_amount: applicationFee,
      transfer_data: {
        destination: sellerAccount,
      },
    };
  }

  const session = await stripe.checkout.sessions.create(sessionParams);
  return {
    checkoutUrl: session.url,
    sessionId: session.id,
  };
}

export async function createRazorpayOrder(params: {
  orderId: string;
  orderNumber: string;
  totalCents: number;
  currency: string;
}) {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new Error(
      'Razorpay is not configured on the server. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in environment secrets.',
    );
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: params.totalCents,
      currency: params.currency.toUpperCase(),
      receipt: params.orderNumber,
      notes: {
        order_id: params.orderId,
        order_number: params.orderNumber,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Razorpay order creation failed: ${errText}`);
  }
  const data = (await res.json()) as { id: string; amount: number; currency: string };
  return {
    razorpayOrderId: data.id,
    amount: data.amount,
    currency: data.currency,
    keyId,
  };
}

export async function executeOrderSplitSettlement(params: {
  orderId: string;
  settlementMethod: 'stripe_connect' | 'razorpay_route' | 'cod_settlement';
  gatewayPaymentId?: string;
  webhookEvent?: string;
}) {
  const existing = db
    .prepare('SELECT id FROM split_ledger WHERE order_id = ?')
    .get(params.orderId) as { id: string } | undefined;
  if (existing) {
    return { alreadySettled: true };
  }

  const order = db
    .prepare('SELECT * FROM orders WHERE id = ?')
    .get(params.orderId) as
    | {
        id: string;
        order_number: string;
        items_json: string;
        total_cents: number;
        currency: string;
      }
    | undefined;
  if (!order) {
    throw new Error('Order not found for split settlement');
  }

  const items = JSON.parse(order.items_json) as OrderLineItem[];
  const adminAccount = getSetting('admin_payout_account', 'admin_primary_ledger');
  const defaultSplitPct = Number(getSetting('default_seller_split_pct', '70')) || 70;

  const bySeller = new Map<
    string,
    { sellerAccount: string; grossCents: number; sellerCents: number; adminCents: number }
  >();

  for (const item of items) {
    const gross = item.unitPriceCents * item.quantity;
    const sharePct =
      typeof item.sellerSharePct === 'number' ? item.sellerSharePct : defaultSplitPct;
    const sellerCents = Math.round((gross * sharePct) / 100);
    const adminCents = Math.max(0, gross - sellerCents);
    const sellerId = item.sellerId || 'studio_house';
    const sellerAccount = item.sellerPayoutAccount || 'studio_house_reserve';

    const cur = bySeller.get(sellerId) || {
      sellerAccount,
      grossCents: 0,
      sellerCents: 0,
      adminCents: 0,
    };
    cur.grossCents += gross;
    cur.sellerCents += sellerCents;
    cur.adminCents += adminCents;
    bySeller.set(sellerId, cur);
  }

  const stripe = getStripeClient();
  const rzpId = process.env.RAZORPAY_KEY_ID?.trim();
  const rzpSecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  const now = new Date().toISOString();

  for (const [sellerId, split] of bySeller.entries()) {
    let transferId = `${params.settlementMethod}_${crypto.randomUUID().slice(0, 12)}`;
    let ledgerStatus = 'settled';

    if (
      params.settlementMethod === 'stripe_connect' &&
      stripe &&
      split.sellerAccount.startsWith('acct_') &&
      split.sellerCents > 0
    ) {
      try {
        const transfer = await stripe.transfers.create({
          amount: split.sellerCents,
          currency: order.currency.toLowerCase(),
          destination: split.sellerAccount,
          transfer_group: order.order_number,
        });
        transferId = transfer.id;
      } catch (err) {
        ledgerStatus = 'transfer_pending';
        transferId = `err_${err instanceof Error ? err.message.slice(0, 40) : 'stripe'}`;
      }
    } else if (
      params.settlementMethod === 'razorpay_route' &&
      rzpId &&
      rzpSecret &&
      params.gatewayPaymentId &&
      split.sellerAccount.startsWith('acc_') &&
      split.sellerCents > 0
    ) {
      try {
        const auth = Buffer.from(`${rzpId}:${rzpSecret}`).toString('base64');
        const res = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.gatewayPaymentId)}/transfers`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              transfers: [
                {
                  account: split.sellerAccount,
                  amount: split.sellerCents,
                  currency: order.currency.toUpperCase(),
                },
              ],
            }),
          },
        );
        if (res.ok) {
          const data = (await res.json()) as { items?: Array<{ id: string }> };
          if (data.items?.[0]?.id) transferId = data.items[0].id;
        } else {
          ledgerStatus = 'transfer_pending';
        }
      } catch {
        ledgerStatus = 'transfer_pending';
      }
    }

    db.prepare(
      `INSERT INTO split_ledger (
        id, order_id, order_number, seller_id, seller_account, admin_account,
        gross_cents, admin_cents, seller_cents, settlement_method, transfer_id,
        status, webhook_event, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      order.id,
      order.order_number,
      sellerId,
      split.sellerAccount,
      adminAccount || 'admin_primary_account',
      split.grossCents,
      split.adminCents,
      split.sellerCents,
      params.settlementMethod,
      transferId,
      ledgerStatus,
      params.webhookEvent || '',
      now,
    );
  }

  return { alreadySettled: false };
}

export function verifyRazorpaySignature(
  rawBody: string,
  signature: string | undefined,
  secret: string,
): boolean {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  try {
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
