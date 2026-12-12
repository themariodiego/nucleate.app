/**
 * Lazy-loaded install prompt subscription and trigger used by `InstallCard` on `/<chapter>/profile`
 * (story 12.1). Kept separate from `boot.ts` so UI state plumbing stays out of the shell bundle.
 */
import {
  initPwa,
  isStandalone,
  PWA_EVENT,
  pwaState,
  registerServiceWorker,
  resetPwaBootForTest,
  type BeforeInstallPromptEvent,
} from './boot';

export { initPwa, isStandalone, registerServiceWorker, type BeforeInstallPromptEvent };

export interface InstallSnapshot {
  canPrompt: boolean;
  installed: boolean;
}

let snap: InstallSnapshot = { canPrompt: false, installed: false };

export function getInstallSnapshot(): InstallSnapshot {
  const canPrompt = pwaState.prompt !== null;
  const installed = pwaState.installed || isStandalone();
  if (snap.canPrompt !== canPrompt || snap.installed !== installed) {
    snap = { canPrompt, installed };
  }
  return snap;
}

export function subscribeInstallState(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(PWA_EVENT, listener);
  return () => {
    window.removeEventListener(PWA_EVENT, listener);
  };
}

/** Triggers the deferred browser install prompt if one was captured. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const ev = pwaState.prompt;
  if (!ev) return 'unavailable';
  pwaState.prompt = null;
  window.dispatchEvent(new Event(PWA_EVENT));
  try {
    await ev.prompt();
    const { outcome } = await ev.userChoice;
    if (outcome === 'accepted') pwaState.installed = true;
    window.dispatchEvent(new Event(PWA_EVENT));
    return outcome;
  } catch {
    window.dispatchEvent(new Event(PWA_EVENT));
    return 'dismissed';
  }
}

/** Resets module state between unit tests. */
export function resetPwaForTest(): void {
  resetPwaBootForTest();
  snap = { canPrompt: false, installed: false };
}
