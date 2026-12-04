import { handleTelegramUpdate } from '../lib/botEngine.js';
import { verifyWebhookSecretHeader } from '../lib/telegramApi.js';
import type { TelegramUpdate } from '../lib/types.js';

interface VercelReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (data: unknown) => void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, service: 'SirliChat Telegram Webhook' });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const secretHeader = req.headers['x-telegram-bot-api-secret-token'];
  const tokenStr = Array.isArray(secretHeader) ? secretHeader[0] : secretHeader;
  if (!verifyWebhookSecretHeader(tokenStr)) {
    return res.status(401).json({ ok: false, error: 'Unauthorized webhook secret' });
  }

  try {
    const update = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as TelegramUpdate;
    if (!update || typeof update.update_id !== 'number') {
      return res.status(400).json({ ok: false, error: 'Invalid Telegram Update payload' });
    }
    await handleTelegramUpdate(update);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    return res.status(200).json({ ok: true });
  }
}
