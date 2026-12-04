import { useState } from 'react';
import { Bot, MessageSquare, Webhook } from 'lucide-react';
import { BotCommandsView } from './components/BotCommandsView';
import { ChatWorkspace } from './components/ChatWorkspace';
import { WebhookConsoleView } from './components/WebhookConsoleView';
import { useAnonChat } from './hooks/useAnonChat';
import { useTelegramWebApp } from './hooks/useTelegramWebApp';

type ActiveTab = 'chat' | 'commands' | 'webhook';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('chat');
  const { initData, isInsideTelegram, hapticImpact } = useTelegramWebApp();
  const chat = useAnonChat(initData);

  const handlePrimaryCta = () => {
    hapticImpact('medium');
    if (activeTab !== 'chat') {
      setActiveTab('chat');
      return;
    }
    if (chat.session?.status === 'idle' || !chat.session) {
      void chat.startSearch();
    } else if (chat.session.status === 'chatting') {
      void chat.nextPartner();
    } else {
      void chat.stopChat();
    }
  };

  const primaryCtaLabel =
    activeTab !== 'chat'
      ? 'Chatga o‘tish'
      : chat.session?.status === 'chatting'
        ? 'Keyingi suhbat'
        : chat.session?.status === 'searching'
          ? 'Qidiruvni to‘xtatish'
          : 'Yangi suhbat';

  return (
    <div className="min-h-dvh flex flex-col bg-slate-950 text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className="font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500"
          >
            SirliChat
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400" aria-label="Asosiy menyu">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'chat' ? 'text-slate-50 underline underline-offset-8 decoration-sky-500' : 'hover:text-slate-200'
              }`}
            >
              Anonim Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('commands')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'commands' ? 'text-slate-50 underline underline-offset-8 decoration-sky-500' : 'hover:text-slate-200'
              }`}
            >
              Bot Buyruqlari
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('webhook')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'webhook' ? 'text-slate-50 underline underline-offset-8 decoration-sky-500' : 'hover:text-slate-200'
              }`}
            >
              Vercel Webhook
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handlePrimaryCta}
              className="inline-flex min-h-[38px] items-center justify-center rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
            >
              {primaryCtaLabel}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-20 md:pb-6">
        {activeTab === 'chat' && (
          <ChatWorkspace
            sessionId={chat.sessionId}
            session={chat.session}
            messages={chat.messages}
            topic={chat.topic}
            onSelectTopic={chat.setTopic}
            telegramVerified={chat.telegramVerified}
            partnerTyping={chat.partnerTyping}
            metrics={chat.metrics}
            error={chat.error}
            busy={chat.busy}
            onStartSearch={chat.startSearch}
            onNextPartner={chat.nextPartner}
            onStopChat={chat.stopChat}
            onSendMessage={chat.sendMessage}
            onTyping={chat.notifyTyping}
            hapticImpact={hapticImpact}
          />
        )}
        {activeTab === 'commands' && <BotCommandsView />}
        {activeTab === 'webhook' && <WebhookConsoleView />}
      </main>

      {/* Mobile Bottom Tab Bar (Thumb-zone ergonomic nav on mobile / Telegram Mini App) */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-3 items-center border-t border-slate-800 bg-slate-950/95 backdrop-blur-md pb-safe md:hidden"
        aria-label="Mobil menyu"
      >
        <button
          type="button"
          onClick={() => {
            hapticImpact('light');
            setActiveTab('chat');
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center ${
            activeTab === 'chat' ? 'text-sky-400' : 'text-slate-400'
          }`}
        >
          <MessageSquare className="h-5 w-5" />
          <span className="mt-1 text-[11px] font-medium tracking-tight">Chat</span>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact('light');
            setActiveTab('commands');
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center ${
            activeTab === 'commands' ? 'text-sky-400' : 'text-slate-400'
          }`}
        >
          <Bot className="h-5 w-5" />
          <span className="mt-1 text-[11px] font-medium tracking-tight">Bot</span>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact('light');
            setActiveTab('webhook');
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center ${
            activeTab === 'webhook' ? 'text-sky-400' : 'text-slate-400'
          }`}
        >
          <Webhook className="h-5 w-5" />
          <span className="mt-1 text-[11px] font-medium tracking-tight">Webhook</span>
        </button>
      </nav>

      {/* Quiet Desktop Footer */}
      {!isInsideTelegram && (
        <footer className="hidden md:block border-t border-slate-900 py-5 text-center text-xs text-slate-500">
          SirliChat · Telegram Webhook va Web App Anonim Suhbat Platformasi
        </footer>
      )}
    </div>
  );
}
