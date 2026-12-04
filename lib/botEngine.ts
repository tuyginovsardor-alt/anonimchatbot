import {
  findMatchOrEnqueueTg,
  getMetricsSnapshot,
  getOrCreateTgUser,
  getTgUser,
  incrementTgMessageCount,
  removeFromTgQueue,
  saveTgUser,
} from './storage.js';
import { callTelegramApi } from './telegramApi.js';
import type { TelegramMessage, TelegramUpdate, TopicId } from './types.js';

export const TOPIC_LABELS: Record<TopicId, string> = {
  all: '🎲 Istalgan mavzu',
  it: '💻 IT va Texnologiya',
  talim: '📚 Taʼlim va Fan',
  hayot: '☕ Hayotiy suhbat',
  musiqa: '🎧 Musiqa va Kino',
};

function getWebAppUrl(): string {
  const raw =
    process.env.APP_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.VERCEL_URL ||
    '';
  if (!raw || raw === 'MY_APP_URL') return '';
  if (raw.startsWith('https://')) return raw.replace(/\/$/, '');
  if (raw.startsWith('http://')) return '';
  return `https://${raw.replace(/\/$/, '')}`;
}

function buildIdleKeyboard() {
  const webAppUrl = getWebAppUrl();
  const row1 = [{ text: '🔍 Suhbatdosh izlash' }];
  const row2 = webAppUrl
    ? [{ text: '🌐 Web App Chat', web_app: { url: webAppUrl } }, { text: '🎯 Mavzu tanlash' }]
    : [{ text: '🎯 Mavzu tanlash' }, { text: '📊 Statistika' }];
  const row3 = webAppUrl ? [{ text: '📊 Statistika' }, { text: 'ℹ️ Yordam' }] : [{ text: 'ℹ️ Yordam' }];

  return {
    keyboard: [row1, row2, row3],
    resize_keyboard: true,
  };
}

function buildSearchingKeyboard() {
  return {
    keyboard: [[{ text: '❌ Qidiruvni to‘xtatish' }]],
    resize_keyboard: true,
  };
}

function buildChattingKeyboard() {
  return {
    keyboard: [
      [{ text: '⏭️ Keyingi suhbatdosh' }, { text: '⏹️ Suhbatni tugatish' }],
      [{ text: '⚠️ Shikoyat qilish' }],
    ],
    resize_keyboard: true,
  };
}

function buildTopicInlineKeyboard(current: TopicId) {
  const topics: TopicId[] = ['all', 'it', 'talim', 'hayot', 'musiqa'];
  return {
    inline_keyboard: topics.map((t) => [
      {
        text: `${current === t ? '✅ ' : ''}${TOPIC_LABELS[t]}`,
        callback_data: `topic:${t}`,
      },
    ]),
  };
}

async function sendText(
  chatId: string,
  text: string,
  replyMarkup?: unknown,
): Promise<{ blocked?: boolean }> {
  const res = await callTelegramApi('sendMessage', {
    chat_id: chatId,
    text,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
  if (!res.ok && res.error_code === 403) {
    return { blocked: true };
  }
  return {};
}

async function startSearch(chatId: string): Promise<void> {
  const user = await getOrCreateTgUser(chatId);

  if (user.status === 'chatting' && user.partnerId) {
    await sendText(
      chatId,
      'Siz hozir suhbatdasiz. Yangi suhbatdosh izlash uchun avval /stop yoki "⏭️ Keyingi suhbatdosh" tugmasini bosing.',
      buildChattingKeyboard(),
    );
    return;
  }

  user.status = 'searching';
  user.partnerId = null;
  await saveTgUser(user);

  const { matchedPartnerId } = await findMatchOrEnqueueTg(chatId, user.topic, user.blockedIds);

  if (!matchedPartnerId) {
    await sendText(
      chatId,
      `🔍 Suhbatdosh qidirilmoqda...\nMavzu: ${TOPIC_LABELS[user.topic]}\n\nIltimos kuting yoki Web App orqali tezkor ulaning.`,
      buildSearchingKeyboard(),
    );
    return;
  }

  const partner = await getTgUser(matchedPartnerId);
  if (!partner || partner.status !== 'searching') {
    await startSearch(chatId);
    return;
  }

  user.status = 'chatting';
  user.partnerId = partner.chatId;
  user.chatsCount += 1;
  await saveTgUser(user);

  partner.status = 'chatting';
  partner.partnerId = user.chatId;
  partner.chatsCount += 1;
  await saveTgUser(partner);

  const matchMsg =
    '🟢 Suhbatdosh topildi! Endi anonim tarzda yozishingiz mumkin.\n\n' +
    '⏭️ Boshqa suhbatdosh — /next\n' +
    '⏹️ Suhbatni tugatish — /stop';

  await Promise.all([
    sendText(user.chatId, matchMsg, buildChattingKeyboard()),
    sendText(partner.chatId, matchMsg, buildChattingKeyboard()),
  ]);
}

async function stopActiveChatOrSearch(
  chatId: string,
  options: { silentIfIdle?: boolean; blockPartner?: boolean } = {},
): Promise<void> {
  const user = await getOrCreateTgUser(chatId);

  if (user.status === 'searching') {
    await removeFromTgQueue(chatId);
    user.status = 'idle';
    user.partnerId = null;
    await saveTgUser(user);
    await sendText(chatId, '❌ Qidiruv bekor qilindi.', buildIdleKeyboard());
    return;
  }

  if (user.status === 'chatting' && user.partnerId) {
    const partnerId = user.partnerId;
    if (options.blockPartner && !user.blockedIds.includes(partnerId)) {
      user.blockedIds.push(partnerId);
    }
    user.status = 'idle';
    user.partnerId = null;
    await saveTgUser(user);

    const partner = await getTgUser(partnerId);
    if (partner && partner.partnerId === chatId) {
      partner.status = 'idle';
      partner.partnerId = null;
      await saveTgUser(partner);
      await sendText(
        partnerId,
        '🔴 Suhbatdosh suhbatni yakunladi. Yangi suhbatdosh topish uchun "🔍 Suhbatdosh izlash" tugmasini bosing.',
        buildIdleKeyboard(),
      );
    }

    await sendText(
      chatId,
      options.blockPartner
        ? '⚠️ Shikoyatingiz qabul qilindi va bu foydalanuvchi sizga qayta tushmaydi. Suhbat yakunlandi.'
        : '⏹️ Suhbat yakunlandi.',
      buildIdleKeyboard(),
    );
    return;
  }

  if (!options.silentIfIdle) {
    await sendText(
      chatId,
      'Siz hozir faol suhbatda emassiz. Suhbat boshlash uchun "🔍 Suhbatdosh izlash" tugmasini bosing.',
      buildIdleKeyboard(),
    );
  }
}

async function relayMessageToPartner(
  senderChatId: string,
  partnerId: string,
  message: TelegramMessage,
): Promise<void> {
  const isMedia = Boolean(
    message.photo ||
      message.voice ||
      message.audio ||
      message.video ||
      message.video_note ||
      message.sticker ||
      message.animation ||
      message.document,
  );

  let ok = false;
  let errorCode: number | undefined;

  if (message.text && !isMedia) {
    const res = await callTelegramApi('sendMessage', {
      chat_id: partnerId,
      text: message.text,
    });
    ok = res.ok;
    errorCode = res.error_code;
  } else if (isMedia) {
    const res = await callTelegramApi('copyMessage', {
      chat_id: partnerId,
      from_chat_id: senderChatId,
      message_id: message.message_id,
    });
    ok = res.ok;
    errorCode = res.error_code;
  } else {
    await sendText(senderChatId, 'Ushbu xabar turi anonim chatda qo‘llab-quvvatlanmaydi.');
    return;
  }

  if (!ok && errorCode === 403) {
    await stopActiveChatOrSearch(senderChatId, { silentIfIdle: true });
    await sendText(
      senderChatId,
      'Suhbatdosh botni bloklagani sababli suhbat avtomatik yakunlandi.',
      buildIdleKeyboard(),
    );
    return;
  }

  if (ok) {
    await incrementTgMessageCount(senderChatId);
  }
}

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<void> {
  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = String(cq.message?.chat.id || cq.from.id);
    const data = cq.data || '';

    if (data.startsWith('topic:')) {
      const selectedTopic = data.replace('topic:', '') as TopicId;
      if (selectedTopic in TOPIC_LABELS) {
        const user = await getOrCreateTgUser(chatId);
        user.topic = selectedTopic;
        await saveTgUser(user);
        await callTelegramApi('answerCallbackQuery', {
          callback_query_id: cq.id,
          text: `Mavzu tanlandi: ${TOPIC_LABELS[selectedTopic]}`,
        });
        await sendText(
          chatId,
          `🎯 Qidiruv mavzusi yangilandi: ${TOPIC_LABELS[selectedTopic]}`,
          user.status === 'idle' ? buildIdleKeyboard() : undefined,
        );
        return;
      }
    }

    await callTelegramApi('answerCallbackQuery', { callback_query_id: cq.id });
    return;
  }

  const message = update.message;
  if (!message || message.chat.type !== 'private') return;
  if (message.from?.is_bot) return;

  const chatId = String(message.chat.id);
  const text = (message.text || '').trim();
  const user = await getOrCreateTgUser(chatId);

  if (text === '/start' || text.startsWith('/start ')) {
    if (user.status !== 'idle') {
      await stopActiveChatOrSearch(chatId, { silentIfIdle: true });
    }
    const webAppUrl = getWebAppUrl();
    await sendText(
      chatId,
      '🎭 SirliChat — Anonim Suhbat Botiga xush kelibsiz!\n\n' +
        'Bu yerda ismingiz va Telegram profilingiz mutlaqo sir saqlanadi.\n' +
        'Boshlash uchun "🔍 Suhbatdosh izlash" tugmasini bosing.',
      buildIdleKeyboard(),
    );
    if (webAppUrl) {
      await callTelegramApi('sendMessage', {
        chat_id: chatId,
        text: 'Yoki ilova ichidagi tezkor Web App oynasini oching:',
        reply_markup: {
          inline_keyboard: [[{ text: '🌐 Anonim Web App Chatni ochish', web_app: { url: webAppUrl } }]],
        },
      });
    }
    return;
  }

  if (text === '/search' || text === '🔍 Suhbatdosh izlash') {
    await startSearch(chatId);
    return;
  }

  if (text === '/stop' || text === '⏹️ Suhbatni tugatish' || text === '❌ Qidiruvni to‘xtatish') {
    await stopActiveChatOrSearch(chatId);
    return;
  }

  if (text === '/next' || text === '⏭️ Keyingi suhbatdosh') {
    await stopActiveChatOrSearch(chatId, { silentIfIdle: true });
    await startSearch(chatId);
    return;
  }

  if (text === '⚠️ Shikoyat qilish' || text === '/report') {
    await stopActiveChatOrSearch(chatId, { blockPartner: true });
    return;
  }

  if (text === '🎯 Mavzu tanlash' || text === '/topic') {
    await sendText(chatId, 'Qaysi mavzuda suhbatlashishni xohlaysiz?', buildTopicInlineKeyboard(user.topic));
    return;
  }

  if (text === '📊 Statistika' || text === '/stats') {
    const metrics = await getMetricsSnapshot();
    await sendText(
      chatId,
      `📊 Anonim Chat Statistikasi\n\n` +
        `• Jami foydalanuvchilar: ${metrics.telegramUsersCount}\n` +
        `• Hozir suhbatda: ${metrics.telegramActivePairsCount * 2} kishi\n` +
        `• Navbatda kutayotganlar: ${metrics.telegramQueueCount} kishi\n` +
        `• Sizning suhbatlaringiz: ${user.chatsCount} ta`,
    );
    return;
  }

  if (text === 'ℹ️ Yordam' || text === '/help') {
    await sendText(
      chatId,
      'Buyruqlar ro‘yxati:\n' +
        '/search — Yangi suhbatdosh topish\n' +
        '/next — Keyingi suhbatdoshga o‘tish\n' +
        '/stop — Suhbatni yakunlash\n' +
        '/topic — Suhbat mavzusini tanlash\n' +
        '/stats — Jonli statistika\n\n' +
        'Eslatma: Xabarlaringiz, rasmlar va ovozli xabarlar anonim tarzda uzatiladi.',
    );
    return;
  }

  if (user.status === 'chatting' && user.partnerId) {
    await relayMessageToPartner(chatId, user.partnerId, message);
    return;
  }

  if (user.status === 'searching') {
    await sendText(
      chatId,
      'Hali suhbatdosh topilmadi. Iltimos kuting yoki "❌ Qidiruvni to‘xtatish" tugmasini bosing.',
      buildSearchingKeyboard(),
    );
    return;
  }

  await sendText(
    chatId,
    'Suhbat boshlash uchun "🔍 Suhbatdosh izlash" tugmasini bosing.',
    buildIdleKeyboard(),
  );
}
