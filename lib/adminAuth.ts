import crypto from 'node:crypto';
import { isKvEnabled } from './storage.js';

const globalForAuth = globalThis as unknown as {
  __anonimSessionSecret?: string;
  __anonimClaimedHash?: string;
};

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET || process.env.TELEGRAM_WEBHOOK_SECRET || '';
  if (envSecret.trim()) return envSecret.trim();
  if (!globalForAuth.__anonimSessionSecret) {
    globalForAuth.__anonimSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForAuth.__anonimSessionSecret;
}

async function kvGetString(key: string): Promise<string | null> {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!url || !token) return null;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(['GET', key]),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { result?: string | null };
  return data.result ?? null;
}

async function kvSetNxString(key: string, value: string): Promise<boolean> {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!url || !token) return false;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(['SET', key, value, 'NX']),
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { result?: string | null };
  return data.result === 'OK';
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export async function getAdminAuthStatus(): Promise<{
  envConfigured: boolean;
  claimed: boolean;
}> {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    return { envConfigured: true, claimed: true };
  }
  if (isKvEnabled()) {
    const hash = await kvGetString('admin:passcode_hash');
    return { envConfigured: false, claimed: Boolean(hash) };
  }
  return { envConfigured: false, claimed: Boolean(globalForAuth.__anonimClaimedHash) };
}

export async function claimFirstAdminPasscode(passcode: string): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const trimmed = passcode.trim();
  if (trimmed.length < 6) {
    return { ok: false, error: "Parol kamida 6 ta belgidan iborat bo'lishi kerak." };
  }
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    return { ok: false, error: 'Admin paroli allaqachon muhit o‘zgaruvchisi orqali sozlangan.' };
  }

  const newHash = hashPassword(trimmed);
  if (isKvEnabled()) {
    const setOk = await kvSetNxString('admin:passcode_hash', newHash);
    if (!setOk) {
      return { ok: false, error: 'Admin paroli allaqachon o‘rnatilgan. Tizimga kiring.' };
    }
  } else {
    if (globalForAuth.__anonimClaimedHash) {
      return { ok: false, error: 'Admin paroli allaqachon o‘rnatilgan. Tizimga kiring.' };
    }
    globalForAuth.__anonimClaimedHash = newHash;
  }

  return { ok: true, token: issueAdminToken() };
}

export async function verifyAdminPasscode(passcode: string): Promise<boolean> {
  const trimmed = passcode.trim();
  if (!trimmed) return false;

  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    const a = Buffer.from(envPass, 'utf8');
    const b = Buffer.from(trimmed, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  const storedHash = isKvEnabled()
    ? await kvGetString('admin:passcode_hash')
    : globalForAuth.__anonimClaimedHash ?? null;

  if (!storedHash) return false;
  return verifyPasswordHash(trimmed, storedHash);
}

export function issueAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', exp: Date.now() + 1000 * 60 * 60 * 12 }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminBearerHeader(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}
