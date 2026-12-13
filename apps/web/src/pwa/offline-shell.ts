/** Prefix for every client-side offline cache and queue key so sign-out wipes them all at once. */
export const OFFLINE_PREFIX = 'nucleate:offline:';
export const OFFLINE_EVENT = 'nucleate-offline-change';

let wipeGen = 0;

/** Monotonic generation incremented on every wipe so an in-flight lazy save cannot race sign-out. */
export const offlineGeneration = () => wipeGen;

/** Whether the browser currently reports no network connection. */
export const isDeviceOffline = () => typeof navigator !== 'undefined' && !navigator.onLine;

/** Announces local offline storage or queue changes within the current window. */
export const notifyOfflineChange = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OFFLINE_EVENT));
};

/** Wipes every offline cache and queued action entry immediately (sign-out, account switch, 401/403/412). */
export function clearOfflineData(): void {
  wipeGen += 1;
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(OFFLINE_PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Storage may be unavailable.
  }
  notifyOfflineChange();
}
