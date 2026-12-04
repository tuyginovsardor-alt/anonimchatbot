import crypto from 'node:crypto';
import {
  appendWebMessage,
  findMatchOrEnqueueWeb,
  getOrCreateWebSession,
  getWebRoomMessages,
  getWebSession,
  removeFromWebQueue,
  saveWebSession,
} from './storage.js';
import { getBotToken, verifyTelegramWebAppInitData } from './telegramApi.js';
import type { TopicId, WebChatMessage, WebSession } from './types.js';

const VALID_TOPICS: TopicId[] = ['all', 'it', 'talim', 'hayot', 'musiqa'];

export function sanitizeTopic(topic: unknown): TopicId {
  if (typeof topic === 'string' && VALID_TOPICS.includes(topic as TopicId)) {
    return topic as TopicId;
  }
  return 'all';
}

export async function initWebChatSession(params: {
  sessionId?: string;
  initData?: string;
}): Promise<{
  session: WebSession;
  telegramVerified: boolean;
  telegramFirstName?: string;
}> {
  const token = getBotToken();
  const verified = params.initData && token ? verifyTelegramWebAppInitData(params.initData, token) : null;

  const cleanSessionId =
    params.sessionId && /^[a-zA-Z0-9_-]{12,64}$/.test(params.sessionId)
      ? params.sessionId
      : crypto.randomUUID();

  const session = await getOrCreateWebSession(cleanSessionId, verified?.userId);
  return {
    session,
    telegramVerified: Boolean(verified),
    telegramFirstName: verified?.firstName,
  };
}

export async function startWebSearch(
  sessionId: string,
  topicInput?: unknown,
): Promise<{
  session: WebSession;
  matched: boolean;
  partnerSessionId: string | null;
  systemMessages: WebChatMessage[];
}> {
  const session = await getOrCreateWebSession(sessionId);
  if (topicInput !== undefined) {
    session.topic = sanitizeTopic(topicInput);
  }

  if (session.status === 'chatting' && session.roomId) {
    return {
      session,
      matched: true,
      partnerSessionId: session.partnerSessionId,
      systemMessages: [],
    };
  }

  session.status = 'searching';
  session.roomId = null;
  session.partnerSessionId = null;
  await saveWebSession(session);

  const { matchedPartnerId } = await findMatchOrEnqueueWeb(session.sessionId, session.topic);
  if (!matchedPartnerId) {
    return {
      session,
      matched: false,
      partnerSessionId: null,
      systemMessages: [],
    };
  }

  const partner = await getWebSession(matchedPartnerId);
  if (!partner || partner.status !== 'searching') {
    return startWebSearch(sessionId, session.topic);
  }

  const roomId = `room_${crypto.randomUUID()}`;
  const now = Date.now();

  session.status = 'chatting';
  session.roomId = roomId;
  session.partnerSessionId = partner.sessionId;
  await saveWebSession(session);

  partner.status = 'chatting';
  partner.roomId = roomId;
  partner.partnerSessionId = session.sessionId;
  await saveWebSession(partner);

  const sysMsg: WebChatMessage = {
    id: crypto.randomUUID(),
    roomId,
    senderSessionId: 'system',
    text: 'Anonim suhbatdosh topildi. Xavfsiz va hurmat bilan muloqot qiling.',
    createdAt: now,
    type: 'system',
  };
  await appendWebMessage(sysMsg);

  return {
    session,
    matched: true,
    partnerSessionId: partner.sessionId,
    systemMessages: [sysMsg],
  };
}

export async function stopWebSession(sessionId: string): Promise<{
  session: WebSession;
  previousPartnerId: string | null;
  previousRoomId: string | null;
  systemMessage: WebChatMessage | null;
}> {
  const session = await getOrCreateWebSession(sessionId);
  const previousPartnerId = session.partnerSessionId;
  const previousRoomId = session.roomId;

  if (session.status === 'searching') {
    await removeFromWebQueue(session.sessionId);
    session.status = 'idle';
    session.roomId = null;
    session.partnerSessionId = null;
    await saveWebSession(session);
    return { session, previousPartnerId: null, previousRoomId: null, systemMessage: null };
  }

  let sysMsg: WebChatMessage | null = null;
  if (session.status === 'chatting' && previousPartnerId && previousRoomId) {
    const partner = await getWebSession(previousPartnerId);
    if (partner && partner.partnerSessionId === session.sessionId) {
      partner.status = 'idle';
      partner.roomId = null;
      partner.partnerSessionId = null;
      await saveWebSession(partner);
    }

    sysMsg = {
      id: crypto.randomUUID(),
      roomId: previousRoomId,
      senderSessionId: 'system',
      text: 'Suhbat yakunlandi.',
      createdAt: Date.now(),
      type: 'system',
    };
    await appendWebMessage(sysMsg);
  }

  session.status = 'idle';
  session.roomId = null;
  session.partnerSessionId = null;
  await saveWebSession(session);

  return { session, previousPartnerId, previousRoomId, systemMessage: sysMsg };
}

export async function sendWebChatMessage(
  sessionId: string,
  rawText: string,
): Promise<{ ok: true; message: WebChatMessage; partnerSessionId: string } | { ok: false; error: string }> {
  const text = rawText.trim();
  if (!text) {
    return { ok: false, error: "Xabar bo'sh bo'lishi mumkin emas." };
  }
  if (text.length > 2000) {
    return { ok: false, error: 'Xabar uzunligi 2000 belgidan oshmasligi kerak.' };
  }

  const session = await getWebSession(sessionId);
  if (!session || session.status !== 'chatting' || !session.roomId || !session.partnerSessionId) {
    return { ok: false, error: 'Faol suhbat topilmadi.' };
  }

  const message: WebChatMessage = {
    id: crypto.randomUUID(),
    roomId: session.roomId,
    senderSessionId: session.sessionId,
    text,
    createdAt: Date.now(),
    type: 'text',
  };
  await appendWebMessage(message);

  return { ok: true, message, partnerSessionId: session.partnerSessionId };
}

export async function pollWebChatState(
  sessionId: string,
  sinceTimestamp = 0,
): Promise<{
  session: WebSession;
  messages: WebChatMessage[];
}> {
  const session = await getOrCreateWebSession(sessionId);
  const messages = session.roomId ? await getWebRoomMessages(session.roomId, sinceTimestamp) : [];
  return { session, messages };
}
