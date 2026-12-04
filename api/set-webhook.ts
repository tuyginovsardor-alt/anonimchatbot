import { verifyAdminBearerHeader } from '../lib/adminAuth.js';
import {
  callTelegramApi,
  getBotToken,
  getWebhookSecret,
  validatePublicHttpsUrl,
} from '../lib/telegramApi.js';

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
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const authHeader = req.headers.authorization;
  const authStr = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!verifyAdminBearerHeader(authStr)) {
    return res.status(401).json({ ok: false, error: 'Admin avtorizatsiyasi talab qilinadi.' });
  }

  if (!getBotToken()) {
    return res.status(400).json({
      ok: false,
      error: 'TELEGRAM_BOT_TOKEN server muhitida sozlanmagan.',
    });
  }

  const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as {
    action?: 'set' | 'delete';
    baseUrl?: string;
  };

  if (body.action === 'delete') {
    const delRes = await callTelegramApi('deleteWebhook', { drop_pending_updates: false });
    return res.status(delRes.ok ? 200 : 400).json(delRes);
  }

  const validated = validatePublicHttpsUrl(body.baseUrl || '');
  if (!validated.ok) {
    return res.status(400).json({ ok: false, error: validated.error });
  }

  const origin = validated.url.origin;
  const webhookUrl = `${origin}/api/webhook`;
  const secretToken = getWebhookSecret();

  const whRes = await callTelegramApi('setWebhook', {
    url: webhookUrl,
    allowed_updates: ['message', 'callback_query'],
    ...(secretToken ? { secret_token: secretToken } : {}),
  });

  if (!whRes.ok) {
    return res.status(400).json({ ok: false, error: whRes.description || 'Webhook ulanmadi.' });
  }

  await callTelegramApi('setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text: 'Anonim Chat',
      web_app: { url: origin },
    },
  });

  return res.status(200).json({
    ok: true,
    webhookUrl,
    webAppUrl: origin,
    description: whRes.description || 'Webhook muvaffaqiyatli ulandi.',
  });
}
