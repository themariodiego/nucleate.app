import { liveEvents } from '@nucleate/shared';
import { Link, useLocation } from '@tanstack/react-router';
import { Bell } from 'lucide-react';
import { lazy, Suspense, useEffect, type ComponentProps, type ReactNode } from 'react';
import { api, useLive } from '../api';
import { text } from '../text';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import { keyboardIsOnPage } from '../ui/keyboard';
import type { RecordTarget } from './notification-entry';
import { useRecipient } from './use-recipient';
import { notificationRead } from './recipient-check';
import type { ReadMember } from '../tab-member';

const words = text.notifications;

// A successful bound read has verified this recipient inside the chapter transaction.
const countFor = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.unreadCount(chapter, memberId),
});
export function useUnread<T>(
  chapter: string,
  member: string,
  question: ReadMember<T>,
  beforeCover?: () => void,
) {
  const view = useRecipient(chapter, member, question, beforeCover);
  const { refresh } = view;
  useLive(
    chapter,
    {
      onEvent: (event) => {
        if (event === liveEvents.notifications) refresh();
      },
      onFirstOpen: refresh,
      onReopen: refresh,
    },
    true,
  );
  return view;
}

export function NotificationBell({ chapter, member }: { chapter: string; member: string }) {
  const { state: count, refresh } = useUnread(chapter, member, countFor);
  useEffect(() => {
    window.addEventListener(notificationRead, refresh);
    return () => {
      window.removeEventListener(notificationRead, refresh);
    };
  }, [refresh]);
  return <BellLink chapter={chapter} count={count.kind === 'ready' ? count.data : undefined} />;
}

function focusBell(node: HTMLAnchorElement | null) {
  if (keyboardIsOnPage()) node?.focus();
}

export function BellLink({
  chapter,
  count,
  restoreFocus,
}: {
  chapter: string;
  count?: number | undefined;
  restoreFocus?: boolean;
}) {
  return (
    <Link
      to="/$chapter/notifications"
      params={{ chapter }}
      state={{ pressed: true }}
      ref={restoreFocus ? focusBell : undefined}
      data-chapter-bell
      aria-label={count === undefined ? words.title : words.count(count)}
      className="inline-flex min-h-control-dense min-w-control-dense flex-col items-center justify-center self-end rounded-control bg-surface hover:bg-line sm:min-h-control sm:min-w-control sm:flex-row sm:gap-4 sm:px-8"
    >
      <Bell className="size-24" strokeWidth={1.5} aria-hidden />
      {count !== undefined && count > 0 && (
        <span className="text-body-sm">{count > 99 ? '99+' : count}</span>
      )}
    </Link>
  );
}

/** Home links and resolved inbox entries verify their recipient before revealing the record. */
export function NotificationDestination({
  kind,
  id,
  children,
}: {
  kind: RecordTarget['kind'];
  id: string;
  children: ReactNode;
}) {
  const stateNotice = useLocation({ select: ({ state }) => state.notification });
  const hash = useLocation({ select: (location) => location.hash });
  const binding = new URLSearchParams(hash);
  const notice = stateNotice ?? binding.get('notice');
  const recipient = binding.get('recipient') ?? undefined;
  return notice ? (
    <OpenNotification
      key={notice + ':' + (recipient ?? '')}
      id={notice}
      forMember={recipient}
      recordKind={kind}
      recordId={id}
    >
      {children}
    </OpenNotification>
  ) : (
    children
  );
}

const NoticeEntry = lazy(() =>
  import('./open-notification').catch(() => ({ default: FailedOpening })),
);

function openingKeyboard(heading: HTMLHeadingElement | null) {
  if (document.activeElement === document.body) heading?.focus();
}

function Opening({ failed = false }: { failed?: boolean }) {
  return (
    <Card className="grid justify-items-start gap-16">
      <h1 ref={openingKeyboard} tabIndex={-1} aria-live="polite" className="text-title-sm">
        {failed ? words.openFailed : words.opening}
      </h1>
      {failed && (
        <Button
          variant="secondary"
          onClick={() => {
            location.reload();
          }}
        >
          {words.reload}
        </Button>
      )}
    </Card>
  );
}

function FailedOpening() {
  return <Opening failed />;
}

/** Opening a single recipient-bound entry is the only navigation that needs its receipt logic. */
export function OpenNotification(
  props: ComponentProps<typeof import('./open-notification').default>,
) {
  return (
    <Suspense fallback={<Opening />}>
      <NoticeEntry {...props} />
    </Suspense>
  );
}
