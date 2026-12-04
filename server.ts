import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import adminHandler from './api/admin.js';
import botStatusHandler from './api/bot-status.js';
import setWebhookHandler from './api/set-webhook.js';
import webChatHandler from './api/web-chat.js';
import webhookHandler from './api/webhook.js';
import { getMetricsSnapshot } from './lib/storage.js';
import {
  initWebChatSession,
  sendWebChatMessage,
  startWebSearch,
  stopWebSession,
} from './lib/webChatService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  // Mount Vercel-compatible API handlers directly in Express
  app.all('/api/webhook', (req, res) => void webhookHandler(req, res));
  app.get('/api/bot-status', (req, res) => void botStatusHandler(req, res));
  app.post('/api/set-webhook', (req, res) => void setWebhookHandler(req, res));
  app.all('/api/admin', (req, res) => void adminHandler(req, res));
  app.post('/api/web-chat', (req, res) => void webChatHandler(req, res));

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  const sessionSockets = new Map<string, Set<WebSocket>>();

  function sendWs(ws: WebSocket, event: string, data: unknown) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ event, data }));
    }
  }

  function broadcastToSession(sessionId: string, event: string, data: unknown) {
    const sockets = sessionSockets.get(sessionId);
    if (!sockets) return;
    for (const sock of sockets) {
      sendWs(sock, event, data);
    }
  }

  async function broadcastMetrics() {
    const metrics = await getMetricsSnapshot();
    const payload = JSON.stringify({ event: 'metrics:update', data: metrics });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let boundSessionId: string | null = null;

    ws.on('message', async (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as { event?: string; data?: Record<string, unknown> };
        const event = parsed.event || '';
        const data = parsed.data || {};

        if (event === 'chat:init') {
          const initRes = await initWebChatSession({
            sessionId: typeof data.sessionId === 'string' ? data.sessionId : undefined,
            initData: typeof data.initData === 'string' ? data.initData : undefined,
          });
          boundSessionId = initRes.session.sessionId;
          let set = sessionSockets.get(boundSessionId);
          if (!set) {
            set = new Set();
            sessionSockets.set(boundSessionId, set);
          }
          set.add(ws);
          sendWs(ws, 'chat:ready', initRes);
          void broadcastMetrics();
          return;
        }

        if (!boundSessionId) {
          sendWs(ws, 'chat:error', { error: 'Sessiya hali boshlanmagan.' });
          return;
        }

        if (event === 'chat:search' || event === 'chat:next') {
          if (event === 'chat:next') {
            const stopped = await stopWebSession(boundSessionId);
            if (stopped.previousPartnerId) {
              broadcastToSession(stopped.previousPartnerId, 'chat:partner_left', {
                systemMessage: stopped.systemMessage,
              });
            }
          }

          const res = await startWebSearch(boundSessionId, data.topic);
          sendWs(ws, 'chat:state', { session: res.session });
          if (res.matched && res.partnerSessionId) {
            sendWs(ws, 'chat:matched', {
              session: res.session,
              systemMessages: res.systemMessages,
            });
            broadcastToSession(res.partnerSessionId, 'chat:matched', {
              roomId: res.session.roomId,
              systemMessages: res.systemMessages,
            });
          }
          void broadcastMetrics();
          return;
        }

        if (event === 'chat:stop') {
          const stopped = await stopWebSession(boundSessionId);
          sendWs(ws, 'chat:state', { session: stopped.session });
          if (stopped.previousPartnerId) {
            broadcastToSession(stopped.previousPartnerId, 'chat:partner_left', {
              systemMessage: stopped.systemMessage,
            });
          }
          void broadcastMetrics();
          return;
        }

        if (event === 'chat:send') {
          const text = typeof data.text === 'string' ? data.text : '';
          const sent = await sendWebChatMessage(boundSessionId, text);
          if (!sent.ok) {
            sendWs(ws, 'chat:error', { error: sent.error });
            return;
          }
          broadcastToSession(boundSessionId, 'chat:message', sent.message);
          broadcastToSession(sent.partnerSessionId, 'chat:message', sent.message);
          return;
        }

        if (event === 'chat:typing') {
          const partnerId = typeof data.partnerSessionId === 'string' ? data.partnerSessionId : '';
          if (partnerId) {
            broadcastToSession(partnerId, 'chat:partner_typing', { isTyping: Boolean(data.isTyping) });
          }
        }
      } catch (err) {
        console.error('WS message error:', err);
      }
    });

    ws.on('close', () => {
      if (boundSessionId) {
        const set = sessionSockets.get(boundSessionId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            sessionSockets.delete(boundSessionId);
            void stopWebSession(boundSessionId).then((stopped) => {
              if (stopped.previousPartnerId) {
                broadcastToSession(stopped.previousPartnerId, 'chat:partner_left', {
                  systemMessage: stopped.systemMessage,
                });
              }
              void broadcastMetrics();
            });
          }
        }
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SirliChat server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
