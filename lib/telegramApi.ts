import crypto from 'node:crypto';
import net from 'node:net';

export function getBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

export function getWebhookSecret(): string {
  return (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
}

export function verifyWebhookSecretHeader(headerValue: string | undefined): boolean {
  const configuredSecret = getWebhookSecret();
  if (!configuredSecret) return true;
  if (!headerValue) return false;
  const a = Buffer.from(configuredSecret, 'utf8');
  const b = Buffer.from(headerValue, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function validatePublicHttpsUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "URL formati noto'g'ri. Masalan: https://my-bot.vercel.app" };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Telegram Webhook faqat HTTPS manzillarini qabul qiladi.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return { ok: false, error: 'Mahalliy (localhost) manzil webhook sifatida ruxsat etilmaydi.' };
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const parts = host.split('.').map(Number);
    const [a, b] = parts;
    if (
      a === 127 ||
      a === 10 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return { ok: false, error: 'Ichki tarmoq IP manzili ruxsat etilmaydi.' };
    }
  } else if (ipVersion === 6) {
    if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
      return { ok: false, error: 'Ichki IPv6 manzil ruxsat etilmaydi.' };
    }
  }

  return { ok: true, url: parsed };
}

export interface VerifiedTelegramInitData {
  userId: string;
  firstName?: string;
  languageCode?: string;
  authDate: number;
}

export function verifyTelegramWebAppInitData(
  initData: string,
  botToken: string,
): VerifiedTelegramInitData | null {
  if (!initData || !botToken) return null;
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;

    const pairs: string[] = [];
    for (const [key, value] of params.entries()) {
      if (key !== 'hash') {
        pairs.push(`${key}=${value}`);
      }
    }
    pairs.sort();
    const dataCheckString = pairs.join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

    const hashBuf = Buffer.from(hash, 'hex');
    const computedBuf = Buffer.from(computedHash, 'hex');
    if (hashBuf.length !== computedBuf.length || !crypto.timingSafeEqual(hashBuf, computedBuf)) {
      return null;
    }

    const authDate = Number(params.get('auth_date') || '0');
    if (!authDate || Date.now() / 1000 - authDate > 86400) {
      return null;
    }

    const userRaw = params.get('user');
    if (!userRaw) return null;
    const userObj = JSON.parse(userRaw) as {
      id?: number;
      first_name?: string;
      language_code?: string;
    };
    if (!userObj.id) return null;

    return {
      userId: String(userObj.id),
      firstName: userObj.first_name,
      languageCode: userObj.language_code,
      authDate,
    };
  } catch {
    return null;
  }
}

export interface TelegramApiResponse<T = unknown> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

export async function callTelegramApi<T = unknown>(
  method: string,
  payload?: Record<string, unknown>,
  tokenOverride?: string,
): Promise<TelegramApiResponse<T>> {
  const token = (tokenOverride || getBotToken()).trim();
  if (!token) {
    return { ok: false, description: 'TELEGRAM_BOT_TOKEN serverda sozlanmagan.' };
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
  });

  const data = (await response.json()) as TelegramApiResponse<T>;
  return data;
}
