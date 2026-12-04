import { FormEvent, useEffect, useRef, useState } from 'react';
import { ArrowRight, RefreshCw, Search, Send, ShieldCheck, Square } from 'lucide-react';
import { TOPICS, type BotMetrics, type ChatMessage, type ChatSession, type TopicId } from '../types/chat';

interface ChatWorkspaceProps {
  sessionId: string;
  session: ChatSession | null;
  messages: ChatMessage[];
  topic: TopicId;
  onSelectTopic: (topic: TopicId) => void;
  telegramVerified: boolean;
  partnerTyping: boolean;
  metrics: BotMetrics | null;
  error: string | null;
  busy: boolean;
  onStartSearch: (topic?: TopicId) => void;
  onNextPartner: () => void;
  onStopChat: () => void;
  onSendMessage: (text: string) => Promise<boolean>;
  onTyping: () => void;
  hapticImpact: (style?: 'light' | 'medium' | 'heavy') => void;
}

export function ChatWorkspace({
  sessionId,
  session,
  messages,
  topic,
  onSelectTopic,
  telegramVerified,
  partnerTyping,
  metrics,
  error,
  busy,
  onStartSearch,
  onNextPartner,
  onStopChat,
  onSendMessage,
  onTyping,
  hapticImpact,
}: ChatWorkspaceProps) {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  const status = session?.status ?? 'idle';

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, partnerTyping]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    hapticImpact('light');
    await onSendMessage(text);
  };

  const activeTopicObj = TOPICS.find((t) => t.id === topic) || TOPICS[0];

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left Sidebar: Topic Selection & Anonymity Rules */}
        <aside className="space-y-6 lg:col-span-4">
          <div className="border-b border-slate-800 pb-5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-50 text-balance sm:text-3xl">
              Anonim Suhbat Xonasi
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Ismingiz va Telegram profilingiz yashiriladi. Tasodifiy suhbatdosh bilan bir zumda bog‘laning.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>{telegramVerified ? 'Telegram WebApp tasdiqlangan' : 'Brauzer Web rejimi'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {metrics ? `${(metrics.telegramActivePairsCount + metrics.webActivePairsCount) * 2} faol suhbatdosh` : 'Jonli ulanish'}
              </span>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-200">Qidiruv mavzusi</h2>
            <div className="mt-3 flex flex-col gap-1.5" role="radiogroup" aria-label="Suhbat mavzusi">
              {TOPICS.map((item) => {
                const selected = item.id === topic;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={status !== 'idle'}
                    onClick={() => {
                      hapticImpact('light');
                      onSelectTopic(item.id);
                    }}
                    className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-sky-500 disabled:cursor-not-allowed disabled:opacity-60 ${
                      selected
                        ? 'bg-slate-800/90 text-slate-50 ring-1 ring-sky-500/50'
                        : 'bg-slate-900/60 text-slate-300 hover:bg-slate-900 hover:text-slate-100'
                    }`}
                  >
                    <div className="min-w-0 pr-3">
                      <div className="text-sm font-medium whitespace-nowrap truncate">{item.label}</div>
                      <div className="text-xs text-slate-400 truncate">{item.description}</div>
                    </div>
                    {selected && (
                      <span className="text-xs font-medium text-sky-400 whitespace-nowrap shrink-0">
                        Tanlangan
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-800 pt-5 space-y-2.5 text-xs leading-relaxed text-slate-400">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
              <ShieldCheck className="h-4 w-4 text-sky-400 shrink-0" />
              <span>Maxfiylik kafolati</span>
            </div>
            <p>Xabarlar uchinchi shaxslarga ko‘rinmaydi va profilingiz suhbatdoshga uzatilmaydi.</p>
            <p>Suhbat yakunlangach xona tarixi sessiya bilan birga yopiladi.</p>
          </div>
        </aside>

        {/* Right Main Stage: Interactive Chat Viewport */}
        <div className="lg:col-span-8">
          <div className="flex h-[calc(100dvh-11rem)] min-h-[480px] max-h-[720px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
            {/* Chat Viewport Header */}
            <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-5 py-3.5">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-100 truncate">
                  {status === 'chatting'
                    ? 'Anonim suhbatdosh ulangan'
                    : status === 'searching'
                      ? 'Suhbatdosh qidirilmoqda'
                      : activeTopicObj.label}
                </div>
                <div className="text-xs text-slate-400 truncate">
                  {status === 'chatting'
                    ? partnerTyping
                      ? 'Suhbatdosh yozmoqda...'
                      : 'Xabarlaringiz anonim tarzda yetkaziladi'
                    : status === 'searching'
                      ? 'Navbatda kutilmoqda'
                      : 'Boshlash uchun qidiruvni bosing'}
                </div>
              </div>

              {status === 'chatting' && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      hapticImpact('medium');
                      onNextPartner();
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Keyingi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      hapticImpact('medium');
                      onStopChat();
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/20 whitespace-nowrap shrink-0"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Tugatish</span>
                  </button>
                </div>
              )}
            </div>

            {/* Chat Feed Body */}
            <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
              {status === 'idle' && messages.length === 0 && (
                <div className="flex h-full flex-col items-center justify-center text-center max-w-md mx-auto">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-800 bg-slate-950 text-sky-400">
                    <Search className="h-6 w-6" />
                  </div>
                  <h3 className="mt-5 text-lg font-semibold text-slate-100 text-balance">
                    Yangi anonim suhbatni boshlang
                  </h3>
                  <p className="mt-2 text-sm text-slate-400">
                    Tanlangan mavzu: <span className="text-slate-200 font-medium">{activeTopicObj.label}</span>.
                    Suhbatdosh topilishi bilan yozishishni boshlaysiz.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      hapticImpact('medium');
                      onStartSearch(topic);
                    }}
                    className="mt-6 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-sky-500 px-6 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <span>Suhbatdosh izlash</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}

              {status === 'searching' && (
                <div className="flex h-full flex-col items-center justify-center text-center max-w-md mx-auto">
                  <div className="h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-sky-400" />
                  <h3 className="mt-5 text-lg font-semibold text-slate-100">
                    Suhbatdosh qidirilmoqda...
                  </h3>
                  <p className="mt-2 text-sm text-slate-400">
                    Hozir boshqa foydalanuvchi ulanganda avtomatik bog‘lanasiz. Tekshirish uchun ikkinchi brauzer oynasidan ham kirishingiz mumkin.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      hapticImpact('light');
                      onStopChat();
                    }}
                    className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-5 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <span>Qidiruvni to‘xtatish</span>
                  </button>
                </div>
              )}

              {(status === 'chatting' || messages.length > 0) && (
                <div className="space-y-3">
                  {messages.map((msg) => {
                    if (msg.type === 'system') {
                      return (
                        <div key={msg.id} className="py-2 text-center text-xs text-slate-400">
                          {msg.text}
                        </div>
                      );
                    }
                    const isMine = msg.senderSessionId === sessionId;
                    const timeStr = new Date(msg.createdAt).toLocaleTimeString('uz-UZ', {
                      hour: '2-digit',
                      minute: '2-digit',
                    });

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words ${
                            isMine
                              ? 'bg-sky-500 text-slate-950 font-medium rounded-br-sm'
                              : 'bg-slate-800 text-slate-100 rounded-bl-sm'
                          }`}
                        >
                          {msg.text}
                        </div>
                        <span className="mt-1 px-1 text-[11px] text-slate-500 tabular-nums">
                          {timeStr}
                        </span>
                      </div>
                    );
                  })}

                  {status === 'idle' && messages.length > 0 && (
                    <div className="pt-4 flex justify-center">
                      <button
                        type="button"
                        onClick={() => {
                          hapticImpact('medium');
                          onStartSearch(topic);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
                      >
                        <Search className="h-4 w-4" />
                        <span>Yangi suhbatdosh izlash</span>
                      </button>
                    </div>
                  )}
                  <div ref={endRef} />
                </div>
              )}
            </div>

            {/* Error Notice */}
            {error && (
              <div className="border-t border-rose-500/30 bg-rose-500/10 px-5 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            {/* Message Input Composer */}
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2.5 border-t border-slate-800 bg-slate-950/60 p-3 sm:px-4"
            >
              <input
                type="text"
                value={draft}
                disabled={status !== 'chatting'}
                onChange={(e) => {
                  setDraft(e.target.value);
                  onTyping();
                }}
                placeholder={
                  status === 'chatting'
                    ? 'Anonim xabar yozing...'
                    : 'Yozish uchun avval suhbatdosh toping'
                }
                maxLength={2000}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-800 bg-slate-900 px-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={status !== 'chatting' || !draft.trim()}
                aria-label="Xabar yuborish"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-sky-500 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 shrink-0"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
