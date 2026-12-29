import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'mh_pwa_install_dismissed_at';
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
  const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return isIos && !isOtherBrowser;
}

function isDismissedRecently(): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    return Date.now() - Number(raw) < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

export function usePwa() {
  const [installed, setInstalled] = useState<boolean>(() => isRunningStandalone());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos] = useState<boolean>(() => isIosSafari());
  const [dismissed, setDismissed] = useState<boolean>(() => isDismissedRecently());
  const [updateWaiting, setUpdateWaiting] = useState<ServiceWorker | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)');
    const handleDisplay = () => setInstalled(isRunningStandalone());
    mq.addEventListener?.('change', handleDisplay);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setDismissed(true);
    };
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    // Track service worker updates so user gets a clean 1-tap refresh banner
    const onSwWaiting = (e: Event) => {
      const worker = (e as CustomEvent<ServiceWorker>).detail;
      if (worker) setUpdateWaiting(worker);
    };
    window.addEventListener('mh-sw-update', onSwWaiting);

    return () => {
      mq.removeEventListener?.('change', handleDisplay);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('mh-sw-update', onSwWaiting);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'ios' | 'unavailable'> => {
    if (installed) return 'accepted';
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === 'accepted') {
        setInstalled(true);
      } else {
        setDismissed(true);
      }
      return choice.outcome;
    }
    if (isIos) return 'ios';
    return 'unavailable';
  }, [deferredPrompt, installed, isIos]);

  const dismissPrompt = useCallback(() => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  }, []);

  const applyUpdate = useCallback(() => {
    if (!updateWaiting) {
      window.location.reload();
      return;
    }
    let reloaded = false;
    navigator.serviceWorker?.addEventListener('controllerchange', () => {
      if (!reloaded) {
        reloaded = true;
        window.location.reload();
      }
    });
    updateWaiting.postMessage({ type: 'SKIP_WAITING' });
    window.setTimeout(() => {
      if (!reloaded) {
        reloaded = true;
        window.location.reload();
      }
    }, 800);
  }, [updateWaiting]);

  const canInstall = !installed && (Boolean(deferredPrompt) || isIos);
  const shouldShowBanner = canInstall && !dismissed;

  return {
    installed,
    isIos,
    canInstall,
    shouldShowBanner,
    isOffline,
    hasUpdate: Boolean(updateWaiting),
    promptInstall,
    dismissPrompt,
    applyUpdate,
  };
}
