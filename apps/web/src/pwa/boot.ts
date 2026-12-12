/**
 * Startup PWA hooks: captures `beforeinstallprompt` / `appinstalled` without nagging banners,
 * detects standalone display mode, and registers `/sw.js` after load (story 12.1).
 */

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: readonly string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export const PWA_EVENT = 'nucleate-pwa';

export const pwaState: { prompt: BeforeInstallPromptEvent | null; installed: boolean } = {
  prompt: null,
  installed: false,
};

let started = false;
let stopListeners: (() => void) | undefined;

/** Whether the app is currently running as an installed standalone app (no browser chrome). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches)
  );
}

/** Registers `/sw.js` cleanly after load; safely no-ops where service workers are unsupported. */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const run = () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  };
  if (document.readyState === 'complete') run();
  else window.addEventListener('load', run, { once: true });
}

/** Starts PWA listeners and service worker registration once per window. */
export function initPwa(): void {
  if (typeof window === 'undefined' || started) return;
  started = true;
  const onBeforeInstallPrompt = (event: Event) => {
    event.preventDefault();
    pwaState.prompt = event as BeforeInstallPromptEvent;
    window.dispatchEvent(new Event(PWA_EVENT));
  };
  const onAppInstalled = () => {
    pwaState.prompt = null;
    pwaState.installed = true;
    window.dispatchEvent(new Event(PWA_EVENT));
  };
  const target = window;
  target.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  target.addEventListener('appinstalled', onAppInstalled);
  stopListeners = () => {
    target.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    target.removeEventListener('appinstalled', onAppInstalled);
  };
  registerServiceWorker();
}

/** Resets startup state and detaches window listeners between unit tests. */
export function resetPwaBootForTest(): void {
  stopListeners?.();
  stopListeners = undefined;
  pwaState.prompt = null;
  pwaState.installed = false;
  started = false;
}
