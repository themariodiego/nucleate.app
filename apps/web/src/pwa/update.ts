/**
 * Lazy-loaded update controller used by `UpdateBanner` (story 12.3).
 * Saves unsaved form drafts strictly scoped to `(chapter, memberId, pathname)` before asking a
 * waiting service worker to take over and reloading the page.
 */
import { pwaState } from './boot';
import { captureDrafts } from './draft-preserve';

const RELOAD_FALLBACK_MS = 600;

/**
 * Preserves unsaved text fields on the active page, asks any waiting service worker to skip
 * waiting (`SKIP_WAITING`), and reloads once the new worker takes control (or after a short
 * fallback timeout when triggered without a waiting worker).
 */
export function triggerAppUpdate(
  chapter: string,
  memberId: string,
  pathname: string,
  waiting: ServiceWorker | null = null,
  reload: () => void = () => {
    window.location.reload();
  },
): void {
  pwaState.updating = true;
  captureDrafts(chapter, memberId, pathname);

  if (!waiting || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    reload();
    return;
  }

  let reloaded = false;
  const finish = () => {
    if (reloaded) return;
    reloaded = true;
    clearTimeout(timer);
    navigator.serviceWorker.removeEventListener('controllerchange', finish);
    reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', finish, { once: true });
  const timer = setTimeout(finish, RELOAD_FALLBACK_MS);

  try {
    waiting.postMessage({ type: 'SKIP_WAITING' });
  } catch {
    finish();
  }
}
