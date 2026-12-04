export type TopicId = 'all' | 'it' | 'talim' | 'hayot' | 'musiqa';

export interface TelegramUserProfile {
  chatId: string;
  topic: TopicId;
  status: 'idle' | 'searching' | 'chatting';
  partnerId: string | null;
  blockedIds: string[];
  chatsCount: number;
  messagesCount: number;
  joinedAt: number;
  lastActiveAt: number;
}

export interface QueueEntry {
  id: string;
  topic: TopicId;
  enqueuedAt: number;
}

export interface WebChatMessage {
  id: string;
  roomId: string;
  senderSessionId: string;
  text: string;
  createdAt: number;
  type: 'text' | 'system';
}

export interface WebSession {
  sessionId: string;
  telegramUserId?: string;
  topic: TopicId;
  status: 'idle' | 'searching' | 'chatting';
  roomId: string | null;
  partnerSessionId: string | null;
  lastSeenAt: number;
}

export interface BotMetricsSnapshot {
  telegramUsersCount: number;
  telegramMessagesCount: number;
  telegramQueueCount: number;
  telegramActivePairsCount: number;
  webQueueCount: number;
  webActivePairsCount: number;
  storageMode: 'vercel-kv' | 'memory';
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

export interface TelegramMessage {
  message_id: number;
  from?: {
    id: number;
    is_bot?: boolean;
    first_name?: string;
    username?: string;
    language_code?: string;
  };
  chat: {
    id: number;
    type: 'private' | 'group' | 'supergroup' | 'channel';
  };
  date: number;
  text?: string;
  photo?: unknown[];
  voice?: unknown;
  audio?: unknown;
  video?: unknown;
  video_note?: unknown;
  sticker?: unknown;
  animation?: unknown;
  document?: unknown;
  caption?: string;
}

export interface TelegramCallbackQuery {
  id: string;
  from: {
    id: number;
    first_name?: string;
    username?: string;
  };
  message?: TelegramMessage;
  data?: string;
}
