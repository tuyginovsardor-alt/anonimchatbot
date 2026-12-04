import { useCallback, useEffect, useState } from 'react';

interface TelegramWebAppApi {
  initData: string;
  initDataUnsafe?: {
    user?: {
      id: number;
      first_name?: string;
      username?: string;
    };
  };
  colorScheme?: 'light' | 'dark';
  ready: () => void;
  expand: () => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy') => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppApi;
    };
  }
}

export function useTelegramWebApp() {
  const [initData, setInitData] = useState('');
  const [isInsideTelegram, setIsInsideTelegram] = useState(false);

  useEffect(() => {
    const wa = window.Telegram?.WebApp;
    if (wa && wa.initData) {
      wa.ready();
      wa.expand();
      setInitData(wa.initData);
      setIsInsideTelegram(true);
    }
  }, []);

  const hapticImpact = useCallback((style: 'light' | 'medium' | 'heavy' = 'light') => {
    window.Telegram?.WebApp?.HapticFeedback?.impactOccurred(style);
  }, []);

  return {
    initData,
    isInsideTelegram,
    hapticImpact,
  };
}
