import { WifiOff } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { sessionChannel } from '../session-change';
import { offlineWords as words } from '../text/offline';
import { Button } from '../ui/button';
import { giveKeyboardTo } from '../ui/keyboard';
import { useToast } from '../ui/toast';
import { readOfflineQueue, replayOfflineQueue, type OfflineReplayFailure } from './offline-queue';
import { clearOfflineData, isDeviceOffline, OFFLINE_EVENT, OFFLINE_PREFIX } from './offline-shell';

export { finishOfflineMe, finishOfflineSession } from './offline-boot';

function subscribeOffline(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(OFFLINE_PREFIX)) listener();
  };
  for (const name of ['online', 'offline', OFFLINE_EVENT]) window.addEventListener(name, listener);
  window.addEventListener('storage', onStorage);
  return () => {
    for (const name of ['online', 'offline', OFFLINE_EVENT])
      window.removeEventListener(name, listener);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Lazy-loaded offline status banner and FIFO reconnect replay controller (story 12.2).
 * Mounted inside `ChapterShell` once the shell identity is ready (while `ChapterShell` renders a
 * matching-height synchronous banner if offline at boot to keep CLS at zero), keeping the eager
 * shell bundle small.
 */
export default function OfflineStatus({
  chapter,
  memberId,
  widthClass,
  onAccessLost,
}: {
  chapter: string;
  memberId: string;
  widthClass: string;
  onAccessLost: () => void;
}) {
  const showToast = useToast();
  const offline = useSyncExternalStore(subscribeOffline, isDeviceOffline, () => false);
  const pendingCount = useSyncExternalStore(
    subscribeOffline,
    () => readOfflineQueue(chapter, memberId).length,
    () => 0,
  );
  const [syncing, setSyncing] = useState(false);
  const [failures, setFailures] = useState<OfflineReplayFailure[]>([]);

  const onAccessLostRef = useRef(onAccessLost);
  onAccessLostRef.current = onAccessLost;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const mountTokenRef = useRef(0);
  const inFlightRef = useRef(false);

  useEffect(() => {
    mountTokenRef.current += 1;
    inFlightRef.current = false;
    setSyncing(false);
    setFailures([]);
    return () => {
      mountTokenRef.current += 1;
    };
  }, [chapter, memberId]);

  useEffect(() => {
    const channel = sessionChannel();
    const onChanged = () => {
      clearOfflineData();
      setFailures([]);
    };
    channel?.addEventListener('message', onChanged);
    return () => {
      channel?.close();
    };
  }, []);

  useEffect(() => {
    if (offline || pendingCount === 0 || inFlightRef.current) return;
    const token = mountTokenRef.current;
    inFlightRef.current = true;
    setSyncing(true);
    void replayOfflineQueue(chapter, memberId).then((result) => {
      if (mountTokenRef.current !== token) return;
      inFlightRef.current = false;
      setSyncing(false);
      if (result.accessLost) {
        setFailures([]);
        onAccessLostRef.current();
        return;
      }
      if (result.failures.length > 0) {
        setFailures((prev) => {
          const seen = new Set(prev.map((item) => item.action.id));
          const fresh = result.failures.filter((item) => !seen.has(item.action.id));
          return fresh.length > 0 ? [...prev, ...fresh] : prev;
        });
        showToastRef.current({ message: words.refusedToast });
        return;
      }
      if (result.succeeded > 0) {
        showToastRef.current({ message: words.syncedToast });
      }
    });
  }, [offline, pendingCount, chapter, memberId]);

  if (!offline && !syncing && failures.length === 0) return null;

  return (
    <div className={`grid w-full ${widthClass} grid-cols-1 gap-8`}>
      {(offline || syncing) && (
        <div
          role="status"
          aria-live="polite"
          data-offline-banner
          className="flex items-start gap-12 rounded-field border border-line bg-accent-tint px-16 py-12 text-ink"
        >
          {offline && (
            <WifiOff
              aria-hidden
              className="mt-4 size-16 shrink-0 text-accent-ink"
              strokeWidth={1.5}
            />
          )}
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-4">
            <p className="w-fit text-body">{offline ? words.title : words.syncing}</p>
            {offline && (
              <p className="w-fit text-body-sm text-accent-ink">
                {pendingCount > 0 ? words.waiting(pendingCount) : words.detail}
              </p>
            )}
          </div>
        </div>
      )}
      {failures.length > 0 && (
        <div
          role="alert"
          data-offline-refused
          className="grid grid-cols-1 gap-8 rounded-field border border-red-ink bg-red-tint px-16 py-12 text-ink"
        >
          <p className="w-fit text-body text-red-ink">{words.failedTitle(failures.length)}</p>
          <ul className="grid grid-cols-1 gap-4 text-body-sm">
            {failures.map(({ action, reason }) => (
              <li key={action.id} className="wrap-anywhere">
                <span>“{action.taskTitle}”: </span>
                <span>{reason}</span>
              </li>
            ))}
          </ul>
          <div>
            <Button
              variant="secondary"
              dense
              onClick={() => {
                setFailures([]);
                giveKeyboardTo(null);
              }}
            >
              {words.dismiss}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
