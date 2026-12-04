import type {
  BotMetricsSnapshot,
  QueueEntry,
  TelegramUserProfile,
  TopicId,
  WebChatMessage,
  WebSession,
} from './types.js';

interface MemoryDatabase {
  tgUsers: Map<string, TelegramUserProfile>;
  tgQueue: QueueEntry[];
  tgTotalMessages: number;
  webSessions: Map<string, WebSession>;
  webQueue: QueueEntry[];
  webRooms: Map<string, WebChatMessage[]>;
}

const globalForStore = globalThis as unknown as {
  __anonimChatDb?: MemoryDatabase;
};

function getMemoryDb(): MemoryDatabase {
  if (!globalForStore.__anonimChatDb) {
    globalForStore.__anonimChatDb = {
      tgUsers: new Map(),
      tgQueue: [],
      tgTotalMessages: 0,
      webSessions: new Map(),
      webQueue: [],
      webRooms: new Map(),
    };
  }
  return globalForStore.__anonimChatDb;
}

function getKvConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (url && token) {
    return { url: url.replace(/\/$/, ''), token };
  }
  return null;
}

async function kvCommand<T = unknown>(args: (string | number)[]): Promise<T | null> {
  const cfg = getKvConfig();
  if (!cfg) return null;
  const response = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  if (!response.ok) {
    throw new Error(`KV request failed with status ${response.status}`);
  }
  const data = (await response.json()) as { result?: T; error?: string };
  if (data.error) {
    throw new Error(`KV error: ${data.error}`);
  }
  return (data.result ?? null) as T | null;
}

async function kvGetJson<T>(key: string): Promise<T | null> {
  const raw = await kvCommand<string>(['GET', key]);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function kvSetJson(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  const payload = JSON.stringify(value);
  if (ttlSeconds && ttlSeconds > 0) {
    await kvCommand(['SET', key, payload, 'EX', ttlSeconds]);
  } else {
    await kvCommand(['SET', key, payload]);
  }
}

export function isKvEnabled(): boolean {
  return getKvConfig() !== null;
}

// --- Telegram User Operations ---

export async function getOrCreateTgUser(chatId: string): Promise<TelegramUserProfile> {
  const now = Date.now();
  if (isKvEnabled()) {
    const existing = await kvGetJson<TelegramUserProfile>(`tg:user:${chatId}`);
    if (existing) {
      existing.lastActiveAt = now;
      await kvSetJson(`tg:user:${chatId}`, existing);
      return existing;
    }
    const created: TelegramUserProfile = {
      chatId,
      topic: 'all',
      status: 'idle',
      partnerId: null,
      blockedIds: [],
      chatsCount: 0,
      messagesCount: 0,
      joinedAt: now,
      lastActiveAt: now,
    };
    await kvSetJson(`tg:user:${chatId}`, created);
    await kvCommand(['SADD', 'tg:users:index', chatId]);
    return created;
  }

  const db = getMemoryDb();
  const existing = db.tgUsers.get(chatId);
  if (existing) {
    existing.lastActiveAt = now;
    return existing;
  }
  const created: TelegramUserProfile = {
    chatId,
    topic: 'all',
    status: 'idle',
    partnerId: null,
    blockedIds: [],
    chatsCount: 0,
    messagesCount: 0,
    joinedAt: now,
    lastActiveAt: now,
  };
  db.tgUsers.set(chatId, created);
  return created;
}

export async function getTgUser(chatId: string): Promise<TelegramUserProfile | null> {
  if (isKvEnabled()) {
    return kvGetJson<TelegramUserProfile>(`tg:user:${chatId}`);
  }
  return getMemoryDb().tgUsers.get(chatId) ?? null;
}

export async function saveTgUser(user: TelegramUserProfile): Promise<void> {
  if (isKvEnabled()) {
    await kvSetJson(`tg:user:${user.chatId}`, user);
    await kvCommand(['SADD', 'tg:users:index', user.chatId]);
    if (user.status === 'chatting' && user.partnerId) {
      await kvCommand(['SADD', 'tg:active_users', user.chatId]);
    } else {
      await kvCommand(['SREM', 'tg:active_users', user.chatId]);
    }
    return;
  }
  getMemoryDb().tgUsers.set(user.chatId, user);
}

export async function incrementTgMessageCount(chatId: string): Promise<void> {
  if (isKvEnabled()) {
    await kvCommand(['INCR', 'tg:total_messages']);
    const user = await getTgUser(chatId);
    if (user) {
      user.messagesCount += 1;
      user.lastActiveAt = Date.now();
      await saveTgUser(user);
    }
    return;
  }
  const db = getMemoryDb();
  db.tgTotalMessages += 1;
  const user = db.tgUsers.get(chatId);
  if (user) {
    user.messagesCount += 1;
    user.lastActiveAt = Date.now();
  }
}

function topicsCompatible(a: TopicId, b: TopicId): boolean {
  return a === 'all' || b === 'all' || a === b;
}

export async function getTgQueue(): Promise<QueueEntry[]> {
  if (isKvEnabled()) {
    return (await kvGetJson<QueueEntry[]>('tg:queue')) ?? [];
  }
  return getMemoryDb().tgQueue;
}

async function saveTgQueue(queue: QueueEntry[]): Promise<void> {
  if (isKvEnabled()) {
    await kvSetJson('tg:queue', queue);
    return;
  }
  getMemoryDb().tgQueue = queue;
}

export async function removeFromTgQueue(chatId: string): Promise<void> {
  const queue = await getTgQueue();
  const filtered = queue.filter((q) => q.id !== chatId);
  if (filtered.length !== queue.length) {
    await saveTgQueue(filtered);
  }
}

export async function findMatchOrEnqueueTg(
  chatId: string,
  topic: TopicId,
  blockedIds: string[],
): Promise<{ matchedPartnerId: string | null }> {
  const queue = (await getTgQueue()).filter((q) => q.id !== chatId);

  let matchedIndex = -1;
  for (let i = 0; i < queue.length; i++) {
    const candidate = queue[i];
    if (!topicsCompatible(topic, candidate.topic)) continue;
    if (blockedIds.includes(candidate.id)) continue;
    const candidateProfile = await getTgUser(candidate.id);
    if (!candidateProfile || candidateProfile.status !== 'searching') continue;
    if (candidateProfile.blockedIds.includes(chatId)) continue;
    matchedIndex = i;
    break;
  }

  if (matchedIndex !== -1) {
    const [partnerEntry] = queue.splice(matchedIndex, 1);
    await saveTgQueue(queue);
    return { matchedPartnerId: partnerEntry.id };
  }

  queue.push({ id: chatId, topic, enqueuedAt: Date.now() });
  await saveTgQueue(queue);
  return { matchedPartnerId: null };
}

// --- Web App Session & Room Operations ---

export async function getOrCreateWebSession(
  sessionId: string,
  telegramUserId?: string,
): Promise<WebSession> {
  const now = Date.now();
  if (isKvEnabled()) {
    const existing = await kvGetJson<WebSession>(`web:session:${sessionId}`);
    if (existing) {
      existing.lastSeenAt = now;
      if (telegramUserId) existing.telegramUserId = telegramUserId;
      await kvSetJson(`web:session:${sessionId}`, existing, 86400);
      return existing;
    }
    const created: WebSession = {
      sessionId,
      telegramUserId,
      topic: 'all',
      status: 'idle',
      roomId: null,
      partnerSessionId: null,
      lastSeenAt: now,
    };
    await kvSetJson(`web:session:${sessionId}`, created, 86400);
    return created;
  }

  const db = getMemoryDb();
  const existing = db.webSessions.get(sessionId);
  if (existing) {
    existing.lastSeenAt = now;
    if (telegramUserId) existing.telegramUserId = telegramUserId;
    return existing;
  }
  const created: WebSession = {
    sessionId,
    telegramUserId,
    topic: 'all',
    status: 'idle',
    roomId: null,
    partnerSessionId: null,
    lastSeenAt: now,
  };
  db.webSessions.set(sessionId, created);
  return created;
}

export async function getWebSession(sessionId: string): Promise<WebSession | null> {
  if (isKvEnabled()) {
    return kvGetJson<WebSession>(`web:session:${sessionId}`);
  }
  return getMemoryDb().webSessions.get(sessionId) ?? null;
}

export async function saveWebSession(session: WebSession): Promise<void> {
  if (isKvEnabled()) {
    await kvSetJson(`web:session:${session.sessionId}`, session, 86400);
    if (session.status === 'chatting' && session.partnerSessionId) {
      await kvCommand(['SADD', 'web:active_sessions', session.sessionId]);
    } else {
      await kvCommand(['SREM', 'web:active_sessions', session.sessionId]);
    }
    return;
  }
  getMemoryDb().webSessions.set(session.sessionId, session);
}

export async function getWebQueue(): Promise<QueueEntry[]> {
  if (isKvEnabled()) {
    return (await kvGetJson<QueueEntry[]>('web:queue')) ?? [];
  }
  return getMemoryDb().webQueue;
}

async function saveWebQueue(queue: QueueEntry[]): Promise<void> {
  if (isKvEnabled()) {
    await kvSetJson('web:queue', queue, 3600);
    return;
  }
  getMemoryDb().webQueue = queue;
}

export async function removeFromWebQueue(sessionId: string): Promise<void> {
  const queue = await getWebQueue();
  const filtered = queue.filter((q) => q.id !== sessionId);
  if (filtered.length !== queue.length) {
    await saveWebQueue(filtered);
  }
}

export async function findMatchOrEnqueueWeb(
  sessionId: string,
  topic: TopicId,
): Promise<{ matchedPartnerId: string | null }> {
  const now = Date.now();
  // Prune stale queue entries older than 10 minutes
  const queue = (await getWebQueue()).filter(
    (q) => q.id !== sessionId && now - q.enqueuedAt < 600_000,
  );

  let matchedIndex = -1;
  for (let i = 0; i < queue.length; i++) {
    const candidate = queue[i];
    if (!topicsCompatible(topic, candidate.topic)) continue;
    const candidateSession = await getWebSession(candidate.id);
    if (!candidateSession || candidateSession.status !== 'searching') continue;
    matchedIndex = i;
    break;
  }

  if (matchedIndex !== -1) {
    const [partnerEntry] = queue.splice(matchedIndex, 1);
    await saveWebQueue(queue);
    return { matchedPartnerId: partnerEntry.id };
  }

  queue.push({ id: sessionId, topic, enqueuedAt: now });
  await saveWebQueue(queue);
  return { matchedPartnerId: null };
}

export async function appendWebMessage(message: WebChatMessage): Promise<void> {
  if (isKvEnabled()) {
    const existing = (await kvGetJson<WebChatMessage[]>(`web:room:${message.roomId}`)) ?? [];
    existing.push(message);
    const trimmed = existing.slice(-100);
    await kvSetJson(`web:room:${message.roomId}`, trimmed, 86400);
    return;
  }
  const db = getMemoryDb();
  const list = db.webRooms.get(message.roomId) ?? [];
  list.push(message);
  if (list.length > 100) {
    list.splice(0, list.length - 100);
  }
  db.webRooms.set(message.roomId, list);
}

export async function getWebRoomMessages(
  roomId: string,
  sinceTimestamp = 0,
): Promise<WebChatMessage[]> {
  let list: WebChatMessage[] = [];
  if (isKvEnabled()) {
    list = (await kvGetJson<WebChatMessage[]>(`web:room:${roomId}`)) ?? [];
  } else {
    list = getMemoryDb().webRooms.get(roomId) ?? [];
  }
  if (sinceTimestamp <= 0) return list;
  return list.filter((m) => m.createdAt > sinceTimestamp);
}

export async function getMetricsSnapshot(): Promise<BotMetricsSnapshot> {
  if (isKvEnabled()) {
    const [usersCount, totalMessages, activeTg, tgQueue, activeWeb, webQueue] = await Promise.all([
      kvCommand<number>(['SCARD', 'tg:users:index']),
      kvCommand<string>(['GET', 'tg:total_messages']),
      kvCommand<number>(['SCARD', 'tg:active_users']),
      getTgQueue(),
      kvCommand<number>(['SCARD', 'web:active_sessions']),
      getWebQueue(),
    ]);
    return {
      telegramUsersCount: Number(usersCount ?? 0),
      telegramMessagesCount: Number(totalMessages ?? 0),
      telegramQueueCount: tgQueue.length,
      telegramActivePairsCount: Math.floor(Number(activeTg ?? 0) / 2),
      webQueueCount: webQueue.length,
      webActivePairsCount: Math.floor(Number(activeWeb ?? 0) / 2),
      storageMode: 'vercel-kv',
    };
  }

  const db = getMemoryDb();
  let activeTgUsers = 0;
  for (const user of db.tgUsers.values()) {
    if (user.status === 'chatting' && user.partnerId) {
      activeTgUsers += 1;
    }
  }
  let activeWebSessions = 0;
  for (const sess of db.webSessions.values()) {
    if (sess.status === 'chatting' && sess.partnerSessionId) {
      activeWebSessions += 1;
    }
  }
  return {
    telegramUsersCount: db.tgUsers.size,
    telegramMessagesCount: db.tgTotalMessages,
    telegramQueueCount: db.tgQueue.length,
    telegramActivePairsCount: Math.floor(activeTgUsers / 2),
    webQueueCount: db.webQueue.length,
    webActivePairsCount: Math.floor(activeWebSessions / 2),
    storageMode: 'memory',
  };
}
