import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { whatsNewWords as words } from '../text/whats-new';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { giveKeyboardTo, oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { triggerAppUpdate } from './update';

const copy = words.banner;

/**
 * Calm, high-contrast update notice shown only when a new version is ready (story 12.3).
 * Lazy-loaded from `ChapterShell` so zero update UI or copy enters the initial shell bundle.
 */
export default function UpdateBanner({
  pathname,
  width,
  waitingWorker,
  onDismiss,
}: {
  pathname: string;
  width: string;
  waitingWorker: ServiceWorker | null;
  onDismiss: () => void;
}) {
  const { chapter, member } = useMe();
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);
  const bannerRef = useRef<HTMLDivElement>(null);
  const onWhatsNew =
    pathname === `/${chapter.slug}/whats-new` || pathname === `/${chapter.slug}/whats-new/`;

  const onRefresh = () => {
    if (busy.current) return;
    busy.current = true;
    setRefreshing(true);
    triggerAppUpdate(chapter.slug, member.id, pathname, waitingWorker);
  };

  const onLater = () => {
    if (busy.current) return;
    restOfGestureGoesNowhere();
    const active = document.activeElement;
    const focusInside = Boolean(active && bannerRef.current?.contains(active));
    onDismiss();
    if (focusInside) {
      requestAnimationFrame(() => {
        giveKeyboardTo(null);
      });
    }
  };

  return (
    <div
      ref={bannerRef}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onLater();
        }
      }}
      className={`w-full ${width}`}
    >
      <Card data-update-banner className="grid grid-cols-1 gap-16">
        <div role="status" aria-live="polite" className="grid grid-cols-1 gap-4">
          <p className="text-body text-ink">{copy.heading}</p>
          <p className="text-body-sm leading-reading text-ink-soft">{copy.hint}</p>
          {refreshing && <span className="sr-only">{text.load.waiting}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-12">
          <Button variant="secondary" dense loading={refreshing} {...oncePerGesture(onRefresh)}>
            {copy.refresh}
          </Button>
          <Button
            variant="quiet"
            dense
            aria-disabled={refreshing || undefined}
            {...oncePerGesture(onLater)}
          >
            {copy.later}
          </Button>
          {!onWhatsNew && (
            <Link
              to="/$chapter/whats-new"
              params={{ chapter: chapter.slug }}
              state={{ pressed: true }}
              className="inline-flex min-h-control-dense items-center text-body-sm text-ink underline underline-offset-4 hover:no-underline"
            >
              {copy.whatsNew}
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}
