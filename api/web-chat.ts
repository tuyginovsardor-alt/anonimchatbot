import {
  initWebChatSession,
  pollWebChatState,
  sendWebChatMessage,
  startWebSearch,
  stopWebSession,
} from '../lib/webChatService.js';

interface VercelReq {
  method?: string;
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

  const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as {
    action?: string;
    sessionId?: string;
    initData?: string;
    topic?: string;
    text?: string;
    since?: number;
  };

  try {
    if (body.action === 'init') {
      const result = await initWebChatSession({
        sessionId: body.sessionId,
        initData: body.initData,
      });
      return res.status(200).json({ ok: true, ...result });
    }

    if (!body.sessionId) {
      return res.status(400).json({ ok: false, error: 'sessionId talab qilinadi.' });
    }

    if (body.action === 'search') {
      const result = await startWebSearch(body.sessionId, body.topic);
      return res.status(200).json({ ok: true, ...result });
    }

    if (body.action === 'stop') {
      const result = await stopWebSession(body.sessionId);
      return res.status(200).json({ ok: true, ...result });
    }

    if (body.action === 'next') {
      await stopWebSession(body.sessionId);
      const result = await startWebSearch(body.sessionId, body.topic);
      return res.status(200).json({ ok: true, ...result });
    }

    if (body.action === 'send') {
      const result = await sendWebChatMessage(body.sessionId, body.text || '');
      return res.status(result.ok ? 200 : 400).json(result);
    }

    if (body.action === 'poll') {
      const result = await pollWebChatState(body.sessionId, Number(body.since || 0));
      return res.status(200).json({ ok: true, ...result });
    }

    return res.status(400).json({ ok: false, error: "Noto'g'ri web-chat amali." });
  } catch (err) {
    console.error('Web chat API error:', err);
    return res.status(500).json({ ok: false, error: 'Server xatosi yuz berdi.' });
  }
}
