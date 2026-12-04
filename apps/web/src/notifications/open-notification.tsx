import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api, memberChanged, useAnswer } from '../api';
import { TitleTakesKeyboard, useMe } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { titleLink } from '../ui/title-link';
import { openedNotification, readNotificationOnce } from './notification-entry';
import { notificationRead } from './recipient-check';

const words = text.notifications;
export default function OpenNotification({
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
    if (!opened) window.dispatchEvent(new Event(notificationRead));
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
