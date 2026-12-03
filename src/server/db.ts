import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'kinetic_sole.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
`);

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const stored = Buffer.from(keyHex, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

const DEFAULT_PRIVACY_POLICY = `KINETIC SOLE — Privacy, Engineering & Settlement Policy (Effective 2026)

1. Zero-Template Engineering & Direct Craftsmanship
Every KINETIC SOLE silhouette is patterned, lasted, and assembled from original tooling across our Austin and Kochi laboratories. We do not re-label generic blanks.

2. Data We Collect & Why
When you browse KINETIC SOLE, sign in with Google or email, save silhouettes to your bag or favorites, or complete a checkout, we store only the information required to fulfill your order, synchronize your bag, verify authenticity, and measure anonymous storefront visits and referral sources.

3. Payments, Cash on Delivery & Split Settlement
Prepaid card and digital/UPI transactions are processed through encrypted payment gateways. Cash on Delivery (COD) orders are verified at dispatch and settled upon confirmed delivery.

4. Your Rights & Contact
To request data export, order updates, or account deletion, contact our studio desk at kinetixsole.store@gmail.com or visit 1104 East Sixth Street, Austin, TX 78702.`;

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      auth_provider TEXT NOT NULL,
      picture TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_lockouts (
      key TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS seller_sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      feed_url TEXT NOT NULL,
      feed_type TEXT NOT NULL DEFAULT 'json',
      seller_payout_account TEXT NOT NULL DEFAULT '',
      split_pct INTEGER NOT NULL DEFAULT 70,
      last_synced_at TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      caption TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL,
      gallery_urls TEXT NOT NULL DEFAULT '[]',
      source_url TEXT NOT NULL DEFAULT '',
      source_id TEXT,
      external_id TEXT,
      regular_price_cents INTEGER NOT NULL,
      offer_price_cents INTEGER,
      offer_tag TEXT NOT NULL DEFAULT '',
      sizes TEXT NOT NULL DEFAULT '["US 7","US 8","US 9","US 10","US 11","US 12"]',
      hue TEXT NOT NULL DEFAULT '#2F3440',
      sole_spec TEXT NOT NULL DEFAULT 'Dual-density elastomer & carbon torsion shank',
      seller_id TEXT,
      seller_share_pct INTEGER NOT NULL DEFAULT 70,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bag_items (
      id TEXT PRIMARY KEY,
      session_key TEXT NOT NULL,
      user_email TEXT,
      product_id TEXT NOT NULL,
      size TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS favorites (
      id TEXT PRIMARY KEY,
      session_key TEXT NOT NULL,
      user_email TEXT,
      product_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_email TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT UNIQUE NOT NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      shipping_address TEXT NOT NULL,
      postal_code TEXT NOT NULL,
      items_json TEXT NOT NULL,
      total_cents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      order_status TEXT NOT NULL DEFAULT 'new',
      gateway_provider TEXT NOT NULL DEFAULT 'none',
      gateway_reference TEXT NOT NULL DEFAULT '',
      utm_source TEXT NOT NULL DEFAULT 'direct',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS split_ledger (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      order_number TEXT NOT NULL,
      seller_id TEXT NOT NULL,
      seller_account TEXT NOT NULL,
      admin_account TEXT NOT NULL,
      gross_cents INTEGER NOT NULL,
      admin_cents INTEGER NOT NULL,
      seller_cents INTEGER NOT NULL,
      settlement_method TEXT NOT NULL,
      transfer_id TEXT NOT NULL,
      status TEXT NOT NULL,
      webhook_event TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS webhook_logs (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      event_type TEXT NOT NULL,
      reference_id TEXT NOT NULL,
      signature_valid INTEGER NOT NULL DEFAULT 0,
      payload_summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS analytics_events (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      path TEXT NOT NULL DEFAULT '/',
      product_id TEXT,
      utm_source TEXT NOT NULL DEFAULT 'direct',
      utm_medium TEXT NOT NULL DEFAULT '',
      utm_campaign TEXT NOT NULL DEFAULT '',
      referrer TEXT NOT NULL DEFAULT '',
      device_type TEXT NOT NULL DEFAULT 'desktop',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ad_campaigns (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      title TEXT NOT NULL,
      target_product_id TEXT,
      utm_source TEXT NOT NULL,
      utm_medium TEXT NOT NULL,
      utm_campaign TEXT NOT NULL,
      target_url TEXT NOT NULL,
      clicks INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(order_status);
    CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
    CREATE INDEX IF NOT EXISTS idx_analytics_created ON analytics_events(created_at);
    CREATE INDEX IF NOT EXISTS idx_analytics_session ON analytics_events(session_id);
  `);

  const now = new Date().toISOString();
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
  );

  const initialPasscode = process.env.ADMIN_PASSCODE?.trim() || '1234';
  insertSetting.run('passcode_hash', hashPasscode(initialPasscode), now);
  insertSetting.run('accent_color', 'pale-blue', now);
  insertSetting.run('hero_scroll_vh', '135', now);
  insertSetting.run('hero_media_url', '', now);
  insertSetting.run('privacy_policy_text', DEFAULT_PRIVACY_POLICY, now);
  insertSetting.run('admin_payout_account', '', now);
  insertSetting.run('default_seller_split_pct', '70', now);
  insertSetting.run('currency', 'USD', now);
}

export function getSetting(key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(key, value, now);
}
