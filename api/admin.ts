import {
  claimFirstAdminPasscode,
  getAdminAuthStatus,
  issueAdminToken,
  verifyAdminBearerHeader,
  verifyAdminPasscode,
} from '../lib/adminAuth.js';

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
  const authHeader = req.headers.authorization;
  const authStr = Array.isArray(authHeader) ? authHeader[0] : authHeader;

  if (req.method === 'GET') {
    const status = await getAdminAuthStatus();
    return res.status(200).json({
      ok: true,
      ...status,
      authenticated: verifyAdminBearerHeader(authStr),
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as {
    action?: 'claim' | 'login';
    passcode?: string;
  };

  if (body.action === 'claim') {
    const result = await claimFirstAdminPasscode(body.passcode || '');
    return res.status(result.ok ? 200 : 400).json(result);
  }

  if (body.action === 'login') {
    const valid = await verifyAdminPasscode(body.passcode || '');
    if (!valid) {
      return res.status(401).json({ ok: false, error: "Admin paroli noto'g'ri." });
    }
    return res.status(200).json({ ok: true, token: issueAdminToken() });
  }

  return res.status(400).json({ ok: false, error: "Noto'g'ri amal." });
}
