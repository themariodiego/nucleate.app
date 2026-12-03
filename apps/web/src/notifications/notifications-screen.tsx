import { liveEvents, timeZoneOrDevice } from '@nucleate/shared';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { Bell } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api, memberChanged, useAnswer, useLive } from '../api';
import { TitleTakesKeyboard, useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { titleLink } from '../ui/title-link';
import { MailPreferencesCard } from './mail-preferences';
import { Button } from '../ui/button';
import { RecipientChanged, Told } from './notifications-card';
import { openedNotification, readNotificationOnce } from './notification-entry';
import { useTabMember } from '../use-tab-member';
import type { ReadMember } from '../tab-member';

const words = text.notifications;
const read = 'notification-read';
// A successful bound read has verified this recipient inside the chapter transaction.
const countFor = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.unreadCount(chapter, memberId),
});
const unreadFor = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.notifications(chapter, true, memberId),
});

function useUnread<T>(chapter: string, member: string, question: ReadMember<T>) {
  const view = useTabMember(chapter, member, question);
  const refresh = view.guard.check;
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
  const { state: count, guard } = useUnread(chapter, member, countFor);
  useEffect(() => {
    window.addEventListener(read, guard.check);
    return () => {
      window.removeEventListener(read, guard.check);
    };
  }, [guard]);
  return (
    <Link
      to="/$chapter/notifications"
      params={{ chapter }}
      state={{ pressed: true }}
      aria-label={count.kind === 'ready' ? words.count(count.data) : words.title}
      className="inline-flex min-h-control-dense min-w-control-dense flex-col items-center justify-center self-end rounded-control bg-surface hover:bg-line sm:min-h-control sm:min-w-control sm:flex-row sm:gap-4 sm:px-8"
    >
      <Bell className="size-24" strokeWidth={1.5} aria-hidden />
      {count.kind === 'ready' && count.data > 0 && (
        <span className="text-body-sm">{count.data > 99 ? '99+' : count.data}</span>
      )}
    </Link>
  );
}

export function NotificationsScreen() {
  const { chapter, member } = useMe();
  const { state: rows, guard } = useUnread(chapter.slug, member.id, unreadFor);
  const keyboard = useTitleTakesKeyboard();
  return (
    <>
      <Card className="grid gap-16">
        <h1 {...keyboard} className="text-title sm:text-title-lg">
          {words.title}
        </h1>
        <h2 className="text-title-sm">{words.unread}</h2>
        {rows.kind === 'changed' && <RecipientChanged />}
        {rows.kind === 'checking' && <p role="status">{text.load.waiting}</p>}
        {rows.kind === 'refused' && <NotLoaded says={words.notLoaded} retry={guard.check} />}
        {rows.kind === 'ready' &&
          (rows.data.length ? (
            <ul aria-label={words.unread} className="divide-y divide-line">
              {rows.data.map((told) => (
                <Told fromBell key={told.id} told={told} zone={timeZoneOrDevice(member.timeZone)} />
              ))}
            </ul>
          ) : (
            <p>{words.caughtUp}</p>
          ))}
      </Card>
      {rows.kind === 'ready' && <MailPreferencesCard />}
    </>
  );
}

/** Home links already point at the record. Mark the notice read before revealing that record. */
export function NotificationDestination({ children }: { children: ReactNode }) {
  const notice = useLocation({ select: ({ state }) => state.notification });
  return notice ? (
    <OpenNotification key={notice} id={notice}>
      {children}
    </OpenNotification>
  ) : (
    children
  );
}

export function OpenNotification({
  id,
  forMember,
  children,
}: {
  id: string;
  forMember?: string | undefined;
  children?: ReactNode;
}) {
  const { chapter, member } = useMe();
  const router = useRouter();
  // The bell replaces its entry with the record once read. Keep the entry that started the
  // request even while the router publishes that replacement and the opener is still mounted.
  const [entry] = useState(() => {
    const state = router.history.location.state;
    return typeof state.more === 'string' ? state.more : (state.__TSR_key ?? state.key);
  });
  const [recipient] = useState(() => {
    const original = router.history.location.state.notificationMember;
    return original && forMember && original !== forMember ? undefined : (forMember ?? original);
  });
  const sameMember = member.id === recipient;
  const receipt = ['notification-read', chapter.slug, recipient, entry, id].join(':');
  const [opened] = useState(() => (sameMember ? openedNotification(receipt) : undefined));
  const answer = useAnswer(async () => {
    // A reloaded history entry still belongs to the member who chose the notice.
    if (!recipient || !sameMember) return null;
    try {
      return await readNotificationOnce(receipt, () =>
        api.openNotification(chapter.slug, id, recipient),
      );
    } catch (error) {
      if (memberChanged(error)) return null;
      throw error;
    }
  });
  const changed = answer.state === 'ready' && answer.data === null;
  const target = opened ?? (answer.state === 'ready' ? (answer.data ?? undefined) : undefined);
  const [openedAt] = useState(() => window.location.pathname);
  const covered = useLocation({ select: ({ state }) => Boolean(state.more) });
  const to =
    target?.kind === 'wrap-up'
      ? '/$chapter/events/$id/crew'
      : target?.kind === 'scheduled-event'
        ? '/$chapter/events/$id'
        : target?.kind === 'task'
          ? '/$chapter/task/$id'
          : target?.kind === 'playbook'
            ? '/$chapter/playbooks/$id'
            : target?.kind === 'member'
              ? '/$chapter/people/$id'
              : '/$chapter/publications/$id';
  const sameRecord =
    children !== undefined &&
    target !== undefined &&
    router.buildLocation({ to, params: { chapter: chapter.slug, id: target.id } }).pathname ===
      openedAt;
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus();
  }, []);
  useEffect(() => {
    if (
      !target ||
      covered ||
      window.location.pathname !== openedAt ||
      (router.history.location.state.__TSR_key ?? router.history.location.state.key) !== entry
    )
      return;
    if (!opened) window.dispatchEvent(new Event(read));
    // Replacing an already-correct record URL can overwrite the Home entry during native Back.
    if (sameRecord) return;
    void router.navigate({
      to,
      params: { chapter: chapter.slug, id: target.id },
      replace: true,
      state: document.activeElement === heading.current ? { pressed: 'ifUnclaimed' } : {},
    });
  }, [target, router, to, chapter.slug, sameRecord, openedAt, opened, covered, entry]);
  if (sameRecord) return <TitleTakesKeyboard value="ifUnclaimed">{children}</TitleTakesKeyboard>;
  return (
    <Card className="grid justify-items-start gap-16">
      <h1 ref={heading} tabIndex={-1} aria-live="polite" className="text-title-sm">
        {!recipient || changed || answer.state === 'refused' ? words.openFailed : words.opening}
      </h1>
      {!recipient && (
        <>
          <p>{words.unbound}</p>
          <Link
            to="/$chapter/notifications"
            params={{ chapter: chapter.slug }}
            state={{ pressed: true }}
            className={titleLink}
          >
            {words.openInbox}
          </Link>
        </>
      )}
      {changed && recipient && <p>{words.changedMember}</p>}
      {recipient && (changed || answer.state === 'refused') && (
        <Button
          variant="secondary"
          onClick={() => {
            heading.current?.focus();
            if (changed) window.location.reload();
            else answer.retry();
          }}
        >
          {changed ? words.reload : text.load.retry}
        </Button>
      )}
    </Card>
  );
}
