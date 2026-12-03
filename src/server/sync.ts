import crypto from 'node:crypto';
import { db } from './db.ts';
import { sanitizeLinkUrl, sanitizeMediaUrl, validateSafeExternalUrl } from './security.ts';

interface RawFeedProduct {
  id?: string | number;
  external_id?: string | number;
  title?: string;
  name?: string;
  subtitle?: string;
  caption?: string;
  description?: string;
  body_html?: string;
  image_url?: string;
  image?: string | { src?: string };
  images?: Array<string | { src?: string }>;
  source_url?: string;
  url?: string;
  permalink?: string;
  regular_price?: number | string;
  compare_at_price?: number | string;
  price?: number | string;
  offer_price?: number | string;
  sale_price?: number | string;
  prices?: {
    regular_price?: string | number;
    sale_price?: string | number;
    price?: string | number;
    currency_minor_unit?: number;
  };
  offer_tag?: string;
  sizes?: string[] | string;
  variants?: Array<{ price?: string | number; compare_at_price?: string | number; title?: string }>;
  hue?: string;
  sole_spec?: string;
}

function stripHtml(text: string): string {
  return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function parsePriceToCents(val: unknown, minorUnit = 2): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.round(val * 100);
  }
  const cleaned = String(val).replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (minorUnit === 2 && !cleaned.includes('.') && num >= 1000 && String(val).length >= 4) {
    // Handles WooCommerce minor-unit strings like "19900" when currency_minor_unit is explicitly passed
    return Math.round(num);
  }
  return Math.round(num * 100);
}

function parseCsvRows(csvText: string): RawFeedProduct[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const parseLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = parseLine(lines[0]).map((h) => h.toLowerCase());
  const items: RawFeedProduct[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseLine(lines[i]);
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h] = cols[idx] || '';
    });
    items.push({
      external_id: rec.id || rec.external_id || rec.sku || `csv_${i}`,
      title: rec.title || rec.name || '',
      subtitle: rec.subtitle || '',
      caption: rec.caption || rec.description || '',
      image_url: rec.image_url || rec.image || '',
      source_url: rec.source_url || rec.url || '',
      regular_price: rec.regular_price || rec.price || '',
      offer_price: rec.offer_price || rec.sale_price || '',
      offer_tag: rec.offer_tag || '',
      sizes: rec.sizes || '',
      hue: rec.hue || '',
      sole_spec: rec.sole_spec || '',
    });
  }
  return items;
}

export async function syncSellerSource(sourceId: string): Promise<{
  imported: number;
  updated: number;
  skippedDiscarded: number;
}> {
  const source = db
    .prepare('SELECT * FROM seller_sources WHERE id = ?')
    .get(sourceId) as
    | {
        id: string;
        name: string;
        feed_url: string;
        feed_type: string;
        seller_payout_account: string;
        split_pct: number;
      }
    | undefined;

  if (!source) {
    throw new Error('Seller source not found');
  }

  const safeUrl = await validateSafeExternalUrl(source.feed_url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  let rawText = '';
  try {
    const response = await fetch(safeUrl.toString(), {
      signal: controller.signal,
      headers: {
        Accept: 'application/json, text/csv, text/plain;q=0.9',
        'User-Agent': 'KineticSole-CatalogSync/1.0',
      },
    });
    if (!response.ok) {
      throw new Error(`Feed responded with HTTP ${response.status}`);
    }
    rawText = await response.text();
  } finally {
    clearTimeout(timeout);
  }

  let rawItems: RawFeedProduct[] = [];
  if (source.feed_type === 'csv' || (!rawText.trim().startsWith('{') && !rawText.trim().startsWith('['))) {
    rawItems = parseCsvRows(rawText);
  } else {
    const parsed = JSON.parse(rawText) as unknown;
    if (Array.isArray(parsed)) {
      rawItems = parsed as RawFeedProduct[];
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.products)) rawItems = obj.products as RawFeedProduct[];
      else if (Array.isArray(obj.items)) rawItems = obj.items as RawFeedProduct[];
      else if (Array.isArray(obj.data)) rawItems = obj.data as RawFeedProduct[];
    }
  }

  let imported = 0;
  let updated = 0;
  let skippedDiscarded = 0;
  const now = new Date().toISOString();

  for (const raw of rawItems.slice(0, 100)) {
    const title = String(raw.title || raw.name || '').trim().slice(0, 120);
    if (!title) continue;

    const firstVariant = raw.variants?.[0];
    const wooPrices = raw.prices;
    const regularCents =
      (wooPrices ? parsePriceToCents(wooPrices.regular_price, wooPrices.currency_minor_unit ?? 2) : null) ||
      parsePriceToCents(raw.regular_price) ||
      parsePriceToCents(raw.compare_at_price) ||
      parsePriceToCents(firstVariant?.compare_at_price) ||
      parsePriceToCents(raw.price) ||
      parsePriceToCents(firstVariant?.price);

    if (!regularCents || regularCents <= 0) continue;

    let offerCents: number | null =
      (wooPrices ? parsePriceToCents(wooPrices.sale_price, wooPrices.currency_minor_unit ?? 2) : null) ||
      parsePriceToCents(raw.offer_price) ||
      parsePriceToCents(raw.sale_price) ||
      null;

    if (!offerCents && raw.compare_at_price && raw.price) {
      const sale = parsePriceToCents(raw.price);
      if (sale && sale < regularCents) offerCents = sale;
    }
    if (offerCents && offerCents >= regularCents) {
      offerCents = null;
    }

    let imageUrl = sanitizeMediaUrl(raw.image_url);
    if (!imageUrl && typeof raw.image === 'string') imageUrl = sanitizeMediaUrl(raw.image);
    if (!imageUrl && raw.image && typeof raw.image === 'object') {
      imageUrl = sanitizeMediaUrl(raw.image.src);
    }
    if (!imageUrl && Array.isArray(raw.images) && raw.images.length > 0) {
      const first = raw.images[0];
      imageUrl = sanitizeMediaUrl(typeof first === 'string' ? first : first?.src);
    }

    const externalId = String(raw.external_id || raw.id || title).slice(0, 100);
    const caption = stripHtml(String(raw.caption || raw.description || raw.body_html || '')).slice(
      0,
      600,
    );
    const subtitle = String(raw.subtitle || source.name).trim().slice(0, 100);
    const sourceUrl = sanitizeLinkUrl(raw.source_url || raw.url || raw.permalink);

    let sizesArr = ['US 7', 'US 8', 'US 9', 'US 10', 'US 11', 'US 12'];
    if (Array.isArray(raw.sizes) && raw.sizes.length) {
      sizesArr = raw.sizes.map((s) => String(s).trim()).filter(Boolean).slice(0, 12);
    } else if (typeof raw.sizes === 'string' && raw.sizes.trim()) {
      sizesArr = raw.sizes
        .split(/[|;]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);
    }

    const existing = db
      .prepare('SELECT id, status FROM products WHERE source_id = ? AND external_id = ?')
      .get(source.id, externalId) as { id: string; status: string } | undefined;

    if (existing) {
      if (existing.status === 'discarded') {
        skippedDiscarded++;
        continue;
      }
      db.prepare(
        `UPDATE products SET
          title = ?, subtitle = ?, caption = ?, image_url = ?, source_url = ?,
          regular_price_cents = ?, offer_price_cents = ?, offer_tag = ?, sizes = ?,
          seller_share_pct = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        title,
        subtitle,
        caption,
        imageUrl,
        sourceUrl,
        regularCents,
        offerCents,
        String(raw.offer_tag || '').slice(0, 40),
        JSON.stringify(sizesArr),
        source.split_pct,
        now,
        existing.id,
      );
      updated++;
    } else {
      db.prepare(
        `INSERT INTO products (
          id, title, subtitle, caption, image_url, gallery_urls, source_url,
          source_id, external_id, regular_price_cents, offer_price_cents, offer_tag,
          sizes, hue, sole_spec, seller_id, seller_share_pct, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      ).run(
        crypto.randomUUID(),
        title,
        subtitle,
        caption,
        imageUrl,
        '[]',
        sourceUrl,
        source.id,
        externalId,
        regularCents,
        offerCents,
        String(raw.offer_tag || '').slice(0, 40),
        JSON.stringify(sizesArr),
        /^#[0-9a-fA-F]{6}$/.test(String(raw.hue || '')) ? String(raw.hue) : '#2F3440',
        String(raw.sole_spec || 'Multi-density performance chassis').slice(0, 120),
        source.id,
        source.split_pct,
        now,
        now,
      );
      imported++;
    }
  }

  db.prepare('UPDATE seller_sources SET last_synced_at = ? WHERE id = ?').run(now, source.id);

  return { imported, updated, skippedDiscarded };
}
