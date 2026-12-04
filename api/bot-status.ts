import { getMetricsSnapshot } from '../lib/storage.js';
import { callTelegramApi, getBotToken, getWebhookSecret } from '../lib/telegramApi.js';

interface VercelReq {
  method?: string;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (data: unknown) => void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const token = getBotToken();
  const metrics = await getMetricsSnapshot();

  if (!token) {
    return res.status(200).json({
      ok: true,
      tokenConfigured: false,
      webhookSecretConfigured: Boolean(getWebhookSecret()),
      bot: null,
      webhook: null,
      metrics,
    });
  }

  const [meRes, whRes] = await Promise.all([
    callTelegramApi<{ id: number; first_name: string; username?: string }>('getMe'),
    callTelegramApi<{
      url: string;
      pending_update_count: number;
      last_error_message?: string;
      last_error_date?: number;
    }>('getWebhookInfo'),
  ]);

  return res.status(200).json({
    ok: true,
    tokenConfigured: true,
    webhookSecretConfigured: Boolean(getWebhookSecret()),
    bot: meRes.ok ? meRes.result : null,
    botError: meRes.ok ? null : meRes.description,
    webhook: whRes.ok ? whRes.result : null,
    metrics,
  });
}
