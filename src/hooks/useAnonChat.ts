import { useCallback, useEffect, useRef, useState } from 'react';
import type { BotMetrics, ChatMessage, ChatSession, TopicId } from '../types/chat';

function generateClientSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess_${Math.random().toString(36).slice(2)}_${Date.now()}`;
}

export function useAnonChat(initData: string) {
  const [sessionId] = useState<string>(() => generateClientSessionId());
  const [session, setSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [topic, setTopic] = useState<TopicId>('all');
  const [telegramVerified, setTelegramVerified] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [transport, setTransport] = useState<'websocket' | 'polling'>('polling');
  const [metrics, setMetrics] = useState<BotMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectedRef = useRef(false);
  const lastMsgTimestampRef = useRef(0);
  const typingTimeoutRef = useRef<number | null>(null);

  const appendMessagesIdempotent = useCallback((incoming: ChatMessage[]) => {
    if (!incoming || incoming.length === 0) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const added: ChatMessage[] = [];
      for (const msg of incoming) {
        if (!seen.has(msg.id)) {
          seen.add(msg.id);
          added.push(msg);
          if (msg.createdAt > lastMsgTimestampRef.current) {
            lastMsgTimestampRef.current = msg.createdAt;
          }
        }
      }
      return added.length > 0 ? [...prev, ...added] : prev;
    });
  }, []);

  const restPost = useCallback(async (payload: Record<string, unknown>) => {
    const res = await fetch('/api/web-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.json();
  }, []);

  // Initialize session & try WebSocket first, falling back to REST polling cleanly
  useEffect(() => {
    let closed = false;
    let pollTimer: number | null = null;

    const startPolling = async () => {
      if (closed) return;
      setTransport('polling');
      try {
        const initRes = await restPost({ action: 'init', sessionId, initData });
        if (!closed && initRes.ok) {
          setSession(initRes.session);
          setTelegramVerified(Boolean(initRes.telegramVerified));
        }
      } catch {
        // Ignore transient init error
      }
    };

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const fallbackTimeout = window.setTimeout(() => {
        if (!wsConnectedRef.current && !closed) {
          ws.close();
          void startPolling();
        }
      }, 2500);

      ws.onopen = () => {
        window.clearTimeout(fallbackTimeout);
        wsConnectedRef.current = true;
        setTransport('websocket');
        ws.send(JSON.stringify({ event: 'chat:init', data: { sessionId, initData } }));
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as { event: string; data: Record<string, unknown> };
          if (parsed.event === 'chat:ready') {
            setSession(parsed.data.session as ChatSession);
            setTelegramVerified(Boolean(parsed.data.telegramVerified));
          } else if (parsed.event === 'chat:state') {
            setSession(parsed.data.session as ChatSession);
            setPartnerTyping(false);
          } else if (parsed.event === 'chat:matched') {
            if (parsed.data.session) {
              setSession(parsed.data.session as ChatSession);
            } else {
              setSession((prev) =>
                prev
                  ? {
                      ...prev,
                      status: 'chatting',
                      roomId: (parsed.data.roomId as string) || prev.roomId,
                    }
                  : prev,
              );
            }
            setMessages([]);
            lastMsgTimestampRef.current = 0;
            setPartnerTyping(false);
            if (Array.isArray(parsed.data.systemMessages)) {
              appendMessagesIdempotent(parsed.data.systemMessages as ChatMessage[]);
            }
          } else if (parsed.event === 'chat:message') {
            setPartnerTyping(false);
            appendMessagesIdempotent([parsed.data as unknown as ChatMessage]);
          } else if (parsed.event === 'chat:partner_left') {
            setPartnerTyping(false);
            setSession((prev) =>
              prev ? { ...prev, status: 'idle', roomId: null, partnerSessionId: null } : prev,
            );
            if (parsed.data.systemMessage) {
              appendMessagesIdempotent([parsed.data.systemMessage as ChatMessage]);
            }
          } else if (parsed.event === 'chat:partner_typing') {
            setPartnerTyping(Boolean(parsed.data.isTyping));
          } else if (parsed.event === 'chat:error') {
            setError(String(parsed.data.error || 'Xatolik yuz berdi'));
          } else if (parsed.event === 'metrics:update') {
            setMetrics(parsed.data as unknown as BotMetrics);
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onerror = () => {
        if (!wsConnectedRef.current) {
          window.clearTimeout(fallbackTimeout);
          void startPolling();
        }
      };

      ws.onclose = () => {
        wsConnectedRef.current = false;
        if (!closed) {
          setTransport('polling');
        }
      };
    } catch {
      void startPolling();
    }

    return () => {
      closed = true;
      if (pollTimer) window.clearInterval(pollTimer);
      wsRef.current?.close();
    };
  }, [appendMessagesIdempotent, initData, restPost, sessionId]);

  // Polling loop when in polling mode during searching or chatting
  useEffect(() => {
    if (transport === 'websocket' && wsConnectedRef.current) return;
    if (!session || session.status === 'idle') return;

    const timer = window.setInterval(async () => {
      try {
        const res = await restPost({
          action: 'poll',
          sessionId,
          since: lastMsgTimestampRef.current,
        });
        if (res.ok) {
          const nextSess = res.session as ChatSession;
          setSession((prev) => {
            if (prev?.status === 'chatting' && nextSess.status === 'idle') {
              appendMessagesIdempotent([
                {
                  id: `sys_end_${Date.now()}`,
                  roomId: prev.roomId || '',
                  senderSessionId: 'system',
                  text: 'Suhbatdosh suhbatni yakunladi.',
                  createdAt: Date.now(),
                  type: 'system',
                },
              ]);
            }
            return nextSess;
          });
          if (Array.isArray(res.messages) && res.messages.length > 0) {
            appendMessagesIdempotent(res.messages as ChatMessage[]);
          }
        }
      } catch {
        // Ignore transient poll error
      }
    }, 1600);

    return () => window.clearInterval(timer);
  }, [appendMessagesIdempotent, restPost, session, sessionId, transport]);

  const startSearch = useCallback(
    async (selectedTopic?: TopicId) => {
      const targetTopic = selectedTopic ?? topic;
      setError(null);
      setMessages([]);
      lastMsgTimestampRef.current = 0;
      setPartnerTyping(false);

      if (wsConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ event: 'chat:search', data: { topic: targetTopic } }),
        );
        return;
      }

      setBusy(true);
      try {
        const res = await restPost({ action: 'search', sessionId, topic: targetTopic });
        if (res.ok) {
          setSession(res.session);
          if (Array.isArray(res.systemMessages)) {
            appendMessagesIdempotent(res.systemMessages);
          }
        } else {
          setError(res.error || "Qidiruvni boshlab bo'lmadi.");
        }
      } finally {
        setBusy(false);
      }
    },
    [appendMessagesIdempotent, restPost, sessionId, topic],
  );

  const nextPartner = useCallback(async () => {
    setError(null);
    setMessages([]);
    lastMsgTimestampRef.current = 0;
    setPartnerTyping(false);

    if (wsConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ event: 'chat:next', data: { topic } }));
      return;
    }

    setBusy(true);
    try {
      const res = await restPost({ action: 'next', sessionId, topic });
      if (res.ok) {
        setSession(res.session);
        if (Array.isArray(res.systemMessages)) {
          appendMessagesIdempotent(res.systemMessages);
        }
      }
    } finally {
      setBusy(false);
    }
  }, [appendMessagesIdempotent, restPost, sessionId, topic]);

  const stopChat = useCallback(async () => {
    setError(null);
    setPartnerTyping(false);

    if (wsConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ event: 'chat:stop', data: {} }));
      return;
    }

    setBusy(true);
    try {
      const res = await restPost({ action: 'stop', sessionId });
      if (res.ok) {
        setSession(res.session);
        if (res.systemMessage) {
          appendMessagesIdempotent([res.systemMessage]);
        }
      }
    } finally {
      setBusy(false);
    }
  }, [appendMessagesIdempotent, restPost, sessionId]);

  const sendMessage = useCallback(
    async (text: string): Promise<boolean> => {
      const trimmed = text.trim();
      if (!trimmed) return false;
      setError(null);

      if (wsConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ event: 'chat:send', data: { text: trimmed } }));
        if (session?.partnerSessionId) {
          wsRef.current.send(
            JSON.stringify({
              event: 'chat:typing',
              data: { partnerSessionId: session.partnerSessionId, isTyping: false },
            }),
          );
        }
        return true;
      }

      const res = await restPost({ action: 'send', sessionId, text: trimmed });
      if (res.ok && res.message) {
        appendMessagesIdempotent([res.message]);
        return true;
      }
      setError(res.error || 'Xabar yuborilmadi.');
      return false;
    },
    [appendMessagesIdempotent, restPost, session?.partnerSessionId, sessionId],
  );

  const notifyTyping = useCallback(() => {
    if (
      !wsConnectedRef.current ||
      wsRef.current?.readyState !== WebSocket.OPEN ||
      !session?.partnerSessionId
    ) {
      return;
    }
    wsRef.current.send(
      JSON.stringify({
        event: 'chat:typing',
        data: { partnerSessionId: session.partnerSessionId, isTyping: true },
      }),
    );
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN && session?.partnerSessionId) {
        wsRef.current.send(
          JSON.stringify({
            event: 'chat:typing',
            data: { partnerSessionId: session.partnerSessionId, isTyping: false },
          }),
        );
      }
    }, 1500);
  }, [session?.partnerSessionId]);

  return {
    sessionId,
    session,
    messages,
    topic,
    setTopic,
    telegramVerified,
    partnerTyping,
    transport,
    metrics,
    error,
    busy,
    startSearch,
    nextPartner,
    stopChat,
    sendMessage,
    notifyTyping,
  };
}
