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
export const UPDATE_EVENT = 'nucleate-app-update';
export const UPDATE_READY_TRIGGER = 'nucleate-app-update-ready';
export const DRAFT_STORAGE_KEY = 'nucleate:update-drafts';

export const pwaState: {
  prompt: BeforeInstallPromptEvent | null;
  installed: boolean;
  updateReady: boolean;
  waitingWorker: ServiceWorker | null;
  updating: boolean;
} = {
  prompt: null,
  installed: false,
  updateReady: false,
  waitingWorker: null,
  updating: false,
};

let started = false;
let stopListeners: (() => void) | undefined;

/** Whether an update-refresh draft snapshot is waiting in sessionStorage. */
export function hasSavedDrafts(): boolean {
  try {
    return sessionStorage.getItem(DRAFT_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/** Clears any saved refresh drafts immediately (called on sign-out, switch, or after restore). */
export function clearSavedDrafts(): void {
  try {
    sessionStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Storage may be unavailable.
  }
}

/** Marks a new app version ready and notifies any mounted update prompt. */
export function markUpdateReady(worker: ServiceWorker | null = null): void {
  if (worker) pwaState.waitingWorker = worker;
  if (!pwaState.updateReady) {
    pwaState.updateReady = true;
    window.dispatchEvent(new Event(UPDATE_EVENT));
  }
}

/** Whether the app is currently running as an installed standalone app (no browser chrome). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches)
  );
}

/** Registers `/sw.js` cleanly after load and watches for waiting updates; safely no-ops if unsupported. */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const watch = (reg: ServiceWorkerRegistration | undefined) => {
    if (!reg || typeof reg !== 'object') return;
    if (reg.waiting && navigator.serviceWorker.controller) markUpdateReady(reg.waiting);
    if (typeof reg.addEventListener !== 'function') return;
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          markUpdateReady(installing);
        }
      });
    });
  };
  const warmInitialAssets = () => {
    const controller = navigator.serviceWorker.controller;
    if (
      !controller ||
      typeof controller.postMessage !== 'function' ||
      typeof performance === 'undefined' ||
      typeof performance.getEntriesByType !== 'function'
    ) {
      return;
    }
    const origin = (window as { location?: Location }).location?.origin ?? '';
    if (!origin) return;
    const isWarmablePath = (pathname: string) => {
      if (
        pathname.startsWith('/assets/') ||
        pathname.startsWith('/icons/') ||
        pathname === '/manifest.webmanifest' ||
        pathname === '/favicon.ico'
      ) {
        return true;
      }
      return (
        import.meta.env.DEV &&
        (pathname.startsWith('/src/') ||
          pathname.startsWith('/@vite/') ||
          pathname.startsWith('/@fs/') ||
          pathname.startsWith('/@id/') ||
          pathname.startsWith('/node_modules/') ||
          pathname === '/@react-refresh')
      );
    };
    const seen = new Set<string>();
    const urls: string[] = [];
    for (const entry of performance.getEntriesByType('resource')) {
      try {
        const url = new URL(entry.name);
        if (url.origin === origin && isWarmablePath(url.pathname) && !seen.has(url.href)) {
          seen.add(url.href);
          urls.push(url.href);
        }
      } catch {
        // Ignore malformed resource timing URLs.
      }
    }
    if (urls.length > 0) controller.postMessage({ type: 'WARM_ASSETS', urls });
  };
  const run = () => {
    let warmed = false;
    const warmOnce = () => {
      if (warmed) return;
      warmed = true;
      warmInitialAssets();
    };
    const hadController = Boolean(navigator.serviceWorker.controller);
    if (!hadController && typeof navigator.serviceWorker.addEventListener === 'function') {
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          const timer = setTimeout(warmOnce, 1200);
          window.addEventListener(
            'pagehide',
            () => {
              clearTimeout(timer);
              warmOnce();
            },
            { once: true },
          );
        },
        { once: true },
      );
    }
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(watch)
      .catch(() => undefined);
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
  const onUpdateTrigger = () => {
    markUpdateReady();
  };
  const target = window;
  target.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  target.addEventListener('appinstalled', onAppInstalled);
  target.addEventListener(UPDATE_READY_TRIGGER, onUpdateTrigger);
  stopListeners = () => {
    target.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    target.removeEventListener('appinstalled', onAppInstalled);
    target.removeEventListener(UPDATE_READY_TRIGGER, onUpdateTrigger);
  };
  registerServiceWorker();
}

/** Resets startup state and detaches window listeners between unit tests. */
export function resetPwaBootForTest(): void {
  stopListeners?.();
  stopListeners = undefined;
  pwaState.prompt = null;
  pwaState.installed = false;
  pwaState.updateReady = false;
  pwaState.waitingWorker = null;
  pwaState.updating = false;
  started = false;
}
