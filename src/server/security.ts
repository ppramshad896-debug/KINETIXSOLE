import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { db, getSetting, verifyPasscodeHash } from './db.ts';

export const AUTHORIZED_OPERATOR_EMAILS = new Set([
  'ppramshad896@gmail.com',
  'kinetixsole.store@gmail.com',
]);

export function isAuthorizedOperatorEmail(email: string): boolean {
  return AUTHORIZED_OPERATOR_EMAILS.has(email.trim().toLowerCase());
}

const RUNTIME_SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export interface SessionPayload {
  email: string;
  name: string;
  role: 'customer' | 'operator';
  viewMode: 'customer' | 'workspace';
  provider: 'google' | 'email';
  picture?: string;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64').toString('utf8');
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const encoded = base64UrlEncode(JSON.stringify(full));
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', RUNTIME_SESSION_SECRET).update(encoded).digest(),
  );
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', RUNTIME_SESSION_SECRET).update(encoded).digest(),
  );
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(base64UrlDecode(encoded)) as SessionPayload;
    if (!decoded.email || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    if (decoded.role === 'operator' && !isAuthorizedOperatorEmail(decoded.email)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = cookieHeader.split(';').map((c) => c.trim());
    for (const cookie of cookies) {
      if (cookie.startsWith('ks_session=')) {
        return decodeURIComponent(cookie.slice('ks_session='.length));
      }
    }
  }
  return null;
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie('ks_session', token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 1000 * 60 * 60 * 24 * 7,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie('ks_session', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

export function verifyOperatorPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const storedHash = getSetting('passcode_hash', '');
  return verifyPasscodeHash(passcode, storedHash);
}

const MAX_PASSCODE_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

export function checkLockout(key: string): { locked: boolean; retryAfterSec: number } {
  const row = db
    .prepare('SELECT attempts, locked_until FROM auth_lockouts WHERE key = ?')
    .get(key) as { attempts: number; locked_until: number } | undefined;
  if (!row) return { locked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (row.locked_until > now) {
    return { locked: true, retryAfterSec: Math.ceil((row.locked_until - now) / 1000) };
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordFailedAttempt(key: string): { locked: boolean; attemptsRemaining: number } {
  const now = Date.now();
  const row = db
    .prepare('SELECT attempts, locked_until FROM auth_lockouts WHERE key = ?')
    .get(key) as { attempts: number; locked_until: number } | undefined;

  const prevAttempts = row && row.locked_until <= now ? row.attempts : row ? row.attempts : 0;
  const nextAttempts = prevAttempts + 1;
  const lockedUntil = nextAttempts >= MAX_PASSCODE_ATTEMPTS ? now + LOCKOUT_MS : 0;

  db.prepare(
    `INSERT INTO auth_lockouts (key, attempts, locked_until, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET attempts = excluded.attempts, locked_until = excluded.locked_until, updated_at = excluded.updated_at`,
  ).run(key, nextAttempts, lockedUntil, now);

  return {
    locked: lockedUntil > now,
    attemptsRemaining: Math.max(0, MAX_PASSCODE_ATTEMPTS - nextAttempts),
  };
}

export function clearLockout(key: string): void {
  db.prepare('DELETE FROM auth_lockouts WHERE key = ?').run(key);
}

export interface AuthenticatedRequest extends Request {
  session?: SessionPayload | null;
}

export function attachSession(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  req.session = verifySessionToken(token);
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.session) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  next();
}

export function requireOperator(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (
    !req.session ||
    req.session.role !== 'operator' ||
    !isAuthorizedOperatorEmail(req.session.email)
  ) {
    res.status(403).json({ error: 'Authorized studio operator access required' });
    return;
  }
  next();
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

export async function validateSafeExternalUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP and HTTPS endpoints are supported');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Private or local network hostnames are blocked');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Private IP addresses are blocked');
    }
    return parsed;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records.length) {
    throw new Error('Unable to resolve endpoint host');
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('Endpoint resolves to a restricted network address');
    }
  }
  return parsed;
}

export function sanitizeMediaUrl(url: string | undefined | null): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export function sanitizeLinkUrl(url: string | undefined | null): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}
