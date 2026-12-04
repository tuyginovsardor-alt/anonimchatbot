export function BotCommandsView() {
  const commands = [
    {
      command: '/start',
      button: 'Asosiy menyu',
      description: 'Foydalanuvchini anonim ro‘yxatga oladi, asosiy tugmalar va Web App tugmasini chiqaradi.',
    },
    {
      command: '/search',
      button: '🔍 Suhbatdosh izlash',
      description: 'Tanlangan mavzu bo‘yicha navbatdagi bo‘sh suhbatdosh bilan darhol bog‘laydi.',
    },
    {
      command: '/next',
      button: '⏭️ Keyingi suhbatdosh',
      description: 'Joriy suhbatni yakunlab, avtomatik tarzda boshqa suhbatdosh izlashga o‘tadi.',
    },
    {
      command: '/stop',
      button: '⏹️ Suhbatni tugatish',
      description: 'Faol suhbatni yoki qidiruv navbatini to‘xtatadi va ikkinchi tomonga xabar beradi.',
    },
    {
      command: '/topic',
      button: '🎯 Mavzu tanlash',
      description: 'IT, Taʼlim, Hayotiy suhbat, Musiqa yoki Istalgan mavzu filtrini o‘rnatadi.',
    },
    {
      command: '/report',
      button: '⚠️ Shikoyat qilish',
      description: 'Suhbatni to‘xtatadi va joriy suhbatdosh bilan qayta tushishni bloklaydi.',
    },
    {
      command: '/stats',
      button: '📊 Statistika',
      description: 'Jami foydalanuvchilar, faol juftliklar va navbatdagi kutuvchilar sonini ko‘rsatadi.',
    },
  ];

  const capabilities = [
    {
      title: 'To‘liq anonim media uzatish',
      detail:
        'Matnli xabarlar sendMessage orqali, rasm, ovozli xabar, video xabar, stiker va GIF fayllar esa Telegram copyMessage API orqali jo‘natiladi. Forward yorlig‘i va profil havolasi butunlay o‘chiriladi.',
    },
    {
      title: 'Telegram Web App tugmasi',
      detail:
        'Bot menyu tugmasi (ChatMenuButton) va /start xabaridagi inline tugma foydalanuvchini to‘g‘ridan-to‘g‘ri ushbu Web App ichiga olib kiradi. Telegram initData HMAC-SHA256 orqali tekshiriladi.',
    },
    {
      title: 'Bloklangan foydalanuvchi nazorati',
      detail:
        'Agar suhbatdosh botni bloklagan bo‘lsa (Telegram 403 xatosi), tizim suhbatni xavfsiz yopadi va ikkinchi tomonni ogohlantiradi.',
    },
  ];

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="max-w-2xl">
        <h1 className="text-2xl font-bold tracking-tight text-slate-50 text-balance sm:text-3xl">
          Telegram Chat Bot Buyruqlari va Mexanikasi
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Bot to‘g‘ridan-to‘g‘ri Telegram chat oynasida Reply Keyboard va buyruqlar orqali ishlaydi.
        </p>
      </div>

      {/* Capabilities strip */}
      <div className="mt-8 grid grid-cols-1 gap-6 border-y border-slate-800 py-6 md:grid-cols-3">
        {capabilities.map((cap) => (
          <div key={cap.title} className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-100">{cap.title}</h2>
            <p className="text-sm leading-relaxed text-slate-400">{cap.detail}</p>
          </div>
        ))}
      </div>

      {/* Commands table */}
      <div className="mt-8 overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
              <th className="px-5 py-3.5">Buyruq</th>
              <th className="px-5 py-3.5">Telegram tugmasi</th>
              <th className="px-5 py-3.5">Vazifasi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {commands.map((row) => (
              <tr key={row.command} className="transition-colors hover:bg-slate-800/40">
                <td className="px-5 py-3.5 font-mono text-xs font-semibold text-sky-400 whitespace-nowrap">
                  {row.command}
                </td>
                <td className="px-5 py-3.5 text-slate-200 whitespace-nowrap">{row.button}</td>
                <td className="px-5 py-3.5 text-slate-400">{row.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
