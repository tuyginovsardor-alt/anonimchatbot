export type TopicId = 'all' | 'it' | 'talim' | 'hayot' | 'musiqa';

export interface ChatMessage {
  id: string;
  roomId: string;
  senderSessionId: string;
  text: string;
  createdAt: number;
  type: 'text' | 'system';
}

export interface ChatSession {
  sessionId: string;
  telegramUserId?: string;
  topic: TopicId;
  status: 'idle' | 'searching' | 'chatting';
  roomId: string | null;
  partnerSessionId: string | null;
  lastSeenAt: number;
}

export interface BotMetrics {
  telegramUsersCount: number;
  telegramMessagesCount: number;
  telegramQueueCount: number;
  telegramActivePairsCount: number;
  webQueueCount: number;
  webActivePairsCount: number;
  storageMode: 'vercel-kv' | 'memory';
}

export interface BotStatusResponse {
  ok: boolean;
  tokenConfigured: boolean;
  webhookSecretConfigured: boolean;
  bot: {
    id: number;
    first_name: string;
    username?: string;
  } | null;
  botError?: string | null;
  webhook: {
    url: string;
    pending_update_count: number;
    last_error_message?: string;
    last_error_date?: number;
  } | null;
  metrics: BotMetrics;
}

export const TOPICS: { id: TopicId; label: string; description: string }[] = [
  { id: 'all', label: 'Istalgan mavzu', description: 'Barcha foydalanuvchilar bilan tezkor ulanish' },
  { id: 'it', label: 'IT va Texnologiya', description: 'Dasturlash, AI va texnik suhbatlar' },
  { id: 'talim', label: 'Taʼlim va Fan', description: 'O‘qish, tillar va tajriba almashish' },
  { id: 'hayot', label: 'Hayotiy suhbat', description: 'Erkin va samimiy kundalik muloqot' },
  { id: 'musiqa', label: 'Musiqa va Kino', description: 'Sevimli treklar, filmlar va sanʼat' },
];
