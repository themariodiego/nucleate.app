import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { whatsNewWords as words } from '../text/whats-new';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { triggerAppUpdate } from './update';

const copy = words.banner;

/**
 * Calm, high-contrast update notice shown only when a new version is ready (story 12.3).
 * Lazy-loaded from `ChapterShell` so zero update UI or copy enters the initial shell bundle.
 */
export default function UpdateBanner({
  pathname,
  waitingWorker,
  onDismiss,
}: {
  pathname: string;
  waitingWorker: ServiceWorker | null;
  onDismiss: () => void;
}) {
  const { chapter, member } = useMe();
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);
  const bannerRef = useRef<HTMLDivElement>(null);

  const onRefresh = () => {
    if (busy.current) return;
    busy.current = true;
    setRefreshing(true);
    triggerAppUpdate(chapter.slug, member.id, pathname, waitingWorker);
  };

  const onLater = () => {
    if (busy.current) return;
    const active = document.activeElement;
    const focusInside = Boolean(active && bannerRef.current?.contains(active));
    onDismiss();
    if (focusInside) {
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('main')?.focus();
      });
    }
  };

  return (
    <div ref={bannerRef} className="w-full max-w-form">
      <Card
        role="status"
        aria-live="polite"
        data-update-banner
        className="grid grid-cols-1 gap-16 border border-line-strong"
      >
        <div className="grid grid-cols-1 gap-4">
          <p className="text-body text-ink">{copy.heading}</p>
          <p className="text-body-sm text-ink-soft">{copy.hint}</p>
          {refreshing && <span className="sr-only">{text.load.waiting}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-12">
          <Button variant="primary" dense loading={refreshing} onClick={onRefresh}>
            {copy.refresh}
          </Button>
          <Button variant="secondary" dense disabled={refreshing} onClick={onLater}>
            {copy.later}
          </Button>
          <Link
            to="/$chapter/whats-new"
            params={{ chapter: chapter.slug }}
            state={{ pressed: true }}
            className="inline-flex min-h-control-dense items-center text-body-sm text-ink underline underline-offset-4 hover:no-underline"
          >
            {copy.whatsNew}
          </Link>
        </div>
      </Card>
    </div>
  );
}
