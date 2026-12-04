import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, Lock, RefreshCw, Unlink } from 'lucide-react';
import type { BotStatusResponse } from '../types/chat';

export function WebhookConsoleView() {
  const [status, setStatus] = useState<BotStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [adminState, setAdminState] = useState<{
    envConfigured: boolean;
    claimed: boolean;
    authenticated: boolean;
  }>({ envConfigured: false, claimed: false, authenticated: false });
  const [adminToken, setAdminToken] = useState<string>('');
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [baseUrl, setBaseUrl] = useState(() => {
    if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
      return window.location.origin;
    }
    return '';
  });
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fetchAll = useCallback(async (tokenOverride?: string) => {
    setLoading(true);
    try {
      const headers: Record<string, string> = {};
      const activeToken = tokenOverride ?? adminToken;
      if (activeToken) {
        headers.Authorization = `Bearer ${activeToken}`;
      }

      const [botRes, admRes] = await Promise.all([
        fetch('/api/bot-status'),
        fetch('/api/admin', { headers }),
      ]);

      const botJson = (await botRes.json()) as BotStatusResponse;
      setStatus(botJson);

      const admJson = (await admRes.json()) as {
        ok: boolean;
        envConfigured: boolean;
        claimed: boolean;
        authenticated: boolean;
      };
      if (admJson.ok) {
        setAdminState({
          envConfigured: admJson.envConfigured,
          claimed: admJson.claimed,
          authenticated: admJson.authenticated,
        });
      }
    } catch {
      setActionMsg({ type: 'err', text: "Server bilan aloqa o'rnatilmadi." });
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const action = adminState.claimed ? 'login' : 'claim';
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, passcode }),
      });
      const json = (await res.json()) as { ok: boolean; token?: string; error?: string };
      if (!json.ok || !json.token) {
        setAuthError(json.error || "Tasdiqlashda xatolik yuz berdi.");
        return;
      }
      setAdminToken(json.token);
      setPasscode('');
      await fetchAll(json.token);
    } catch {
      setAuthError('Serverga ulanishda xatolik.');
    }
  };

  const handleConnectWebhook = async (e: FormEvent) => {
    e.preventDefault();
    setActionMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/set-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ action: 'set', baseUrl }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        webhookUrl?: string;
        description?: string;
        error?: string;
      };
      if (!json.ok) {
        setActionMsg({ type: 'err', text: json.error || 'Webhook ulanmadi.' });
      } else {
        setActionMsg({
          type: 'ok',
          text: `Webhook ulandi: ${json.webhookUrl}`,
        });
        await fetchAll();
      }
    } catch {
      setActionMsg({ type: 'err', text: 'So‘rov yuborishda xatolik.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteWebhook = async () => {
    setActionMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/set-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ action: 'delete' }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!json.ok) {
        setActionMsg({ type: 'err', text: json.error || 'Webhookni uzib bo‘lmadi.' });
      } else {
        setActionMsg({ type: 'ok', text: 'Webhook uzildi.' });
        await fetchAll();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const copyText = (key: string, val: string) => {
    void navigator.clipboard.writeText(val);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const envVars = [
    {
      name: 'TELEGRAM_BOT_TOKEN',
      required: 'Majburiy',
      desc: '@BotFather dan olingan bot API tokeni',
    },
    {
      name: 'TELEGRAM_WEBHOOK_SECRET',
      required: 'Tavsiya etiladi',
      desc: 'Webhook so‘rovlarini tekshiruvchi maxfiy kalit',
    },
    {
      name: 'KV_REST_API_URL',
      required: 'Vercel uchun',
      desc: 'Upstash / Vercel KV REST URL (navbat va juftliklar saqlanishi uchun)',
    },
    {
      name: 'KV_REST_API_TOKEN',
      required: 'Vercel uchun',
      desc: 'Upstash / Vercel KV REST Token',
    },
    {
      name: 'ADMIN_PASSCODE',
      required: 'Tavsiya etiladi',
      desc: 'Webhook paneliga kirish uchun server paroli',
    },
  ];

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold tracking-tight text-slate-50 text-balance sm:text-3xl">
            Vercel Webhook va Bot Boshqaruvi
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Bot tokeni faqat server muhit o‘zgaruvchisida saqlanadi. Quyida joriy holatni tekshiring va Vercel manziliga webhook ulang.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchAll()}
          disabled={loading}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Yangilash</span>
        </button>
      </div>

      {/* KPI Metrics Row */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-xs text-slate-400">Telegram Bot</div>
          <div className="mt-1.5 text-lg font-semibold text-slate-100 truncate">
            {status?.bot?.username ? `@${status.bot.username}` : status?.tokenConfigured ? 'Tekshirilmoqda' : 'Token kiritilmagan'}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {status?.tokenConfigured ? 'Server tokeni faol' : 'TELEGRAM_BOT_TOKEN kuting'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-xs text-slate-400">Webhook Holati</div>
          <div className="mt-1.5 text-lg font-semibold text-slate-100">
            {status?.webhook?.url ? 'Ulangan' : 'Ulanmagan'}
          </div>
          <div className="mt-1 text-xs text-slate-400 truncate">
            {status?.webhook?.url || 'Manzil ko‘rsatilmagan'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-xs text-slate-400">Telegram Foydalanuvchilari</div>
          <div className="mt-1.5 text-lg font-semibold text-slate-100 tabular-nums">
            {status?.metrics.telegramUsersCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {status?.metrics.telegramActivePairsCount ?? 0} faol juftlik · {status?.metrics.telegramQueueCount ?? 0} navbatda
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-xs text-slate-400">Maʼlumotlar Bazasi</div>
          <div className="mt-1.5 text-lg font-semibold text-slate-100">
            {status?.metrics.storageMode === 'vercel-kv' ? 'Vercel KV / Redis' : 'Operativ xotira'}
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {status?.webhook?.pending_update_count ?? 0} kutilayotgan update
          </div>
        </div>
      </div>

      {/* Main Split: Webhook Setup Form + Vercel Env Guide */}
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Admin Auth + Webhook Registration */}
        <div className="lg:col-span-6">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
            <h2 className="text-base font-semibold text-slate-100">
              Telegram Webhookni Ulash
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              Vercel deploy manzilini kiriting. Tizim avtomatik ravishda <span className="font-mono text-slate-200">/api/webhook</span> manzilini ulaydi va bot menyu tugmasini sozlaydi.
            </p>

            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500">Webhook Endpoint Manzili</div>
                <div className="mt-0.5 truncate font-mono text-xs text-sky-400">
                  {`${(baseUrl || 'https://anonimchatbot.vercel.app').replace(/\/$/, '')}/api/webhook`}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    'webhook_url',
                    `${(baseUrl || 'https://anonimchatbot.vercel.app').replace(/\/$/, '')}/api/webhook`,
                  )
                }
                aria-label="Webhook manzilini nusxalash"
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 shrink-0"
              >
                {copiedKey === 'webhook_url' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {!adminState.authenticated ? (
              <form onSubmit={handleAuth} className="mt-5 space-y-4 border-t border-slate-800 pt-5">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                  <Lock className="h-4 w-4 text-sky-400 shrink-0" />
                  <span>
                    {adminState.claimed
                      ? 'Webhook sozlamalarini ochish uchun admin parolini kiriting'
                      : 'Birinchi marta sozlash: boshqaruv paneli uchun admin paroli yarating'}
                  </span>
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Kamida 6 ta belgi"
                  className="min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
                {authError && <p className="text-xs text-rose-400">{authError}</p>}
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
                >
                  {adminState.claimed ? 'Kirish' : 'Parolni saqlash va kirish'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleConnectWebhook} className="mt-5 space-y-4 border-t border-slate-800 pt-5">
                <div>
                  <label htmlFor="vercel-url" className="block text-xs font-medium text-slate-300">
                    Vercel yoki HTTPS domen manzili
                  </label>
                  <input
                    id="vercel-url"
                    type="url"
                    required
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="https://sirlichat.vercel.app"
                    className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-4 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                {status?.webhook?.last_error_message && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                    Oxirgi Telegram webhook ogohlantirishi: {status.webhook.last_error_message}
                  </div>
                )}

                {actionMsg && (
                  <div
                    className={`rounded-xl border p-3 text-xs ${
                      actionMsg.type === 'ok'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                    }`}
                  >
                    {actionMsg.text}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={submitting || !status?.tokenConfigured}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Link2 className="h-4 w-4" />
                    <span>Webhookni ulash</span>
                  </button>

                  {status?.webhook?.url && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleDeleteWebhook}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
                    >
                      <Unlink className="h-4 w-4" />
                      <span>Uzish</span>
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Right: Vercel Environment Variables Checklist */}
        <div className="lg:col-span-6">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
            <h2 className="text-base font-semibold text-slate-100">
              Vercel Environment Variables
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              Vercel loyihangizdagi <span className="text-slate-200">Settings → Environment Variables</span> bo‘limiga quyidagi o‘zgaruvchilarni qo‘shing.
            </p>

            <div className="mt-5 divide-y divide-slate-800">
              {envVars.map((env) => (
                <div key={env.name} className="flex items-start justify-between gap-4 py-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-sky-400">
                        {env.name}
                      </span>
                      <span className="text-xs text-slate-500">· {env.required}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{env.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(env.name, env.name)}
                    aria-label={`${env.name} nusxalash`}
                    className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-300 transition-colors hover:bg-slate-800 shrink-0"
                  >
                    {copiedKey === env.name ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-4 border-t border-slate-800 pt-4 text-xs leading-relaxed text-slate-400">
              Vercel avtomatik ravishda <span className="font-mono text-slate-200">/api/webhook</span>,{' '}
              <span className="font-mono text-slate-200">/api/bot-status</span>,{' '}
              <span className="font-mono text-slate-200">/api/set-webhook</span> va{' '}
              <span className="font-mono text-slate-200">/api/web-chat</span> fayllarini Serverless Function sifatida ishga tushiradi.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
