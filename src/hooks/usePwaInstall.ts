import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __deferredPwaPrompt?: BeforeInstallPromptEvent | null;
  }
}

export type InstallPlatform = 'ios' | 'android' | 'desktop';
export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

const DISMISS_KEY = 'pwa_install_dismissed_at';

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function detectPlatform(): InstallPlatform {
  if (typeof window === 'undefined') return 'desktop';
  const ua = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  if (isIos) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

// Module-level store so late-mounting pages (like Settings) never miss an early `beforeinstallprompt` event.
let sharedPrompt: BeforeInstallPromptEvent | null =
  typeof window !== 'undefined' ? (window.__deferredPwaPrompt ?? null) : null;
let sharedInstalled = isStandaloneMode();
let listenersInitialized = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  for (const fn of subscribers) fn();
}

function ensureGlobalListeners() {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;

  if (window.__deferredPwaPrompt && !sharedPrompt) {
    sharedPrompt = window.__deferredPwaPrompt;
  }

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    sharedPrompt = e as BeforeInstallPromptEvent;
    window.__deferredPwaPrompt = sharedPrompt;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    sharedInstalled = true;
    sharedPrompt = null;
    window.__deferredPwaPrompt = null;
    notifySubscribers();
  });
}

// Start listening immediately when module is loaded.
ensureGlobalListeners();

export function usePwaInstall() {
  const [, setTick] = useState(0);
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(localStorage.getItem(DISMISS_KEY));
  });

  useEffect(() => {
    ensureGlobalListeners();
    const onChange = () => setTick((t) => t + 1);
    subscribers.add(onChange);
    return () => {
      subscribers.delete(onChange);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<InstallOutcome> => {
    const promptEvent = sharedPrompt ?? (typeof window !== 'undefined' ? window.__deferredPwaPrompt : null);
    if (!promptEvent) return 'unavailable';
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    sharedPrompt = null;
    if (typeof window !== 'undefined') {
      window.__deferredPwaPrompt = null;
    }
    if (outcome === 'accepted') {
      sharedInstalled = true;
      notifySubscribers();
      return 'accepted';
    }
    notifySubscribers();
    return 'dismissed';
  }, []);

  const dismissPrompt = useCallback(() => {
    localStorage.setItem(DISMISS_KEY, new Date().toISOString());
    setDismissed(true);
  }, []);

  const platform = detectPlatform();
  const isInstalled = sharedInstalled;
  const canInstall = !isInstalled && Boolean(sharedPrompt);
  const showIosTip = !isInstalled && !sharedPrompt && platform === 'ios';

  return {
    canInstall,
    showIosTip,
    isInstalled,
    platform,
    dismissed,
    promptInstall,
    dismissPrompt,
  };
}
