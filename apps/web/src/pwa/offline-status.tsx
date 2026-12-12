import { WifiOff } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { sessionChannel } from '../session-change';
import { offlineWords as words } from '../text/offline';
import { Button } from '../ui/button';
import { useToast } from '../ui/toast';
import { readOfflineQueue, replayOfflineQueue, type OfflineReplayFailure } from './offline-queue';
import { clearOfflineData, isDeviceOffline, OFFLINE_EVENT, OFFLINE_PREFIX } from './offline-shell';

export {
  readOfflineMe,
  readOfflineSession,
  saveOfflineMe,
  saveOfflineSession,
} from './offline-boot';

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
 * Lazy-loaded offline status banner and FIFO reconnect replay runner (story 12.2).
 * Mounted inside `ChapterShell` only when offline, when actions wait in the queue, or while
 * a replay refusal notice remains visible, keeping the eager shell bundle small.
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
    if (offline || pendingCount === 0) return;
    let active = true;
    setSyncing(true);
    void replayOfflineQueue(chapter, memberId).then((result) => {
      if (!active) return;
      setSyncing(false);
      if (result.accessLost) {
        setFailures([]);
        onAccessLost();
        return;
      }
      if (result.failures.length > 0) {
        setFailures((prev) => [...prev, ...result.failures]);
        showToast({ message: words.refusedToast });
        return;
      }
      if (result.succeeded > 0) {
        showToast({ message: words.syncedToast });
      }
    });
    return () => {
      active = false;
    };
  }, [offline, pendingCount, chapter, memberId, onAccessLost, showToast]);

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
          <WifiOff
            aria-hidden
            className="mt-4 size-16 shrink-0 text-accent-ink"
            strokeWidth={1.5}
          />
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-4">
            <p className="w-fit text-body">{offline ? words.title : words.syncing}</p>
            {offline && (
              <p className="text-body-sm text-accent-ink">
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
          <div className="-ml-16">
            <Button
              variant="quiet"
              dense
              onClick={() => {
                setFailures([]);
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
