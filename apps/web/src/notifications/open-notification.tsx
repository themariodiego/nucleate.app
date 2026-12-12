import { ChapterNotice, PrivateRecord } from '../shell/chapter-route';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api, memberChanged, responseStatus } from '../api';
import { MemberChanged } from '../ui/member-changed';
import { useMe } from '../shell/chapter';
import { noticeEntryWords, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { keyboardIsOnPage } from '../ui/keyboard';
import { titleLink } from '../ui/title-link';
import { openedNotification, readNotificationOnce, type RecordTarget } from './notification-entry';
import { denyRecipient, notificationRead, RecordWriteRefusal } from './recipient-check';
import { useRecipient } from './use-recipient';
import { ReadingLayout } from '../ui/reading-card';
import { RecordDestination } from './record-destination';

class MissingNotification extends Error {}

const words = text.notifications;
export default function OpenNotification({
  id,
  forMember,
  recordKind,
  recordId,
  children,
}: {
  id: string;
  forMember?: string | undefined;
  recordKind?: RecordTarget['kind'];
  recordId?: string;
  children?: ReactNode;
}) {
  const { chapter, member } = useMe();
  const router = useRouter();
  // The bell replaces its entry with the record once read. Keep the entry that started the
  // request even while the router publishes that replacement and the opener is still mounted.
  const [entry] = useState(() => {
    const state = router.history.location.state;
    const key = typeof state.more === 'string' ? state.more : (state.__TSR_key ?? state.key);
    // Replacing the inbox address gives the record a fresh router key. Both share one read.
    return {
      key,
      readKey: state.notificationEntry ?? key,
      resolved: Boolean(recordKind && state.notificationEntry && state.notification === id),
      target: state.notificationTarget,
    };
  });
  const [recipient] = useState(() => {
    const original = router.history.location.state.notificationMember;
    return original && forMember && original !== forMember ? undefined : (forMember ?? original);
  });
  const sameMember = member.id === recipient;
  const receipt = ['notification-read', chapter.slug, recipient, entry.readKey, id].join(':');
  const [opened] = useState(
    () => sameMember && (entry.resolved || Boolean(openedNotification(receipt))),
  );
  const verifyingWrite = useRef<{ visit: () => boolean; target: RecordTarget } | null>(null);
  const open = useCallback(
    async (slug: string, expected: string, current: () => boolean) => {
      if (!current() || !recipient || recipient !== expected)
        return { memberId: expected, data: null };
      // Preferences are a small recipient-bound read independent of the shell's count request.
      const verify = () => api.mailPreferences(slug, expected);
      if (entry.resolved && recordKind && recordId) {
        await verify();
        // Earlier bell entries kept just the key. Their matched record route can still
        // perform the same authorized read without acknowledging the notice again.
        const target = entry.target ??
          openedNotification(receipt) ?? { kind: recordKind, id: recordId };
        return { memberId: expected, data: target };
      }
      const record = verifyingWrite.current;
      if (record?.visit()) {
        await verify();
        return { memberId: expected, data: record.target };
      }
      const read = async () => {
        // Sharing a previous receipt may have waited through verification and native Back.
        if (!current()) throw new Error('This notification entry has been left');
        try {
          return await api.openNotification(slug, id, expected);
        } catch (error) {
          if (responseStatus(error) !== 404) throw error;
          // A missing notice is not a membership denial. Only a bound chapter read can tell.
          await verify();
          throw new MissingNotification('The notification no longer exists', { cause: error });
        }
      };
      return {
        memberId: expected,
        data: await readNotificationOnce(receipt, read, { current, verify }),
      };
    },
    [entry, id, receipt, recipient, recordKind, recordId],
  );
  const beforeCover = useRef<(() => boolean) | null>(null);
  const recoveryFocus = useRef(false);
  const layout = useContext(ReadingLayout);
  const { state, guard } = useRecipient(chapter.slug, member.id, open, () => {
    layout?.measure();
    if (beforeCover.current) recoveryFocus.current = beforeCover.current();
  });
  const changed = Boolean(recipient && (!sameMember || state.kind === 'changed'));
  const refused = state.kind === 'refused';
  const lostAccess = refused && [401, 404].includes(responseStatus(state.error) ?? 0);
  const expired = refused && state.error instanceof MissingNotification;
  const target = state.kind === 'ready' ? state.data : null;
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
            : target?.kind === 'partner'
              ? '/$chapter/partners/$id'
              : target?.kind === 'member'
                ? '/$chapter/people/$id'
                : '/$chapter/publications/$id';
  const sameRecord =
    children !== undefined &&
    target !== null &&
    (target.kind === 'feedback'
      ? router.buildLocation({
          to: '/$chapter/feedback',
          params: { chapter: chapter.slug },
          search: { from: undefined },
        }).pathname === openedAt
      : router.buildLocation({ to, params: { chapter: chapter.slug, id: target.id } }).pathname ===
        openedAt);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus();
  }, []);
  useLayoutEffect(() => {
    if ((changed || refused) && recoveryFocus.current && keyboardIsOnPage())
      heading.current?.focus();
  }, [changed, refused]);
  useEffect(() => {
    if (
      !target ||
      covered ||
      window.location.pathname !== openedAt ||
      (router.history.location.state.__TSR_key ?? router.history.location.state.key) !== entry.key
    )
      return;
    if (!opened) window.dispatchEvent(new Event(notificationRead));
    // Replacing an already-correct record URL can overwrite the Home entry during native Back.
    if (sameRecord || !recipient || target.kind === 'publication') return;
    const navState = {
      notification: id,
      notificationMember: recipient,
      notificationTarget: { kind: target.kind, id: target.id },
      ...(entry.readKey && { notificationEntry: entry.readKey }),
      ...(document.activeElement === heading.current && { pressed: 'ifUnclaimed' as const }),
    };
    if (target.kind === 'feedback') {
      void router.navigate({
        to: '/$chapter/feedback',
        params: { chapter: chapter.slug },
        search: { from: undefined },
        replace: true,
        state: navState,
      });
      return;
    }
    void router.navigate({
      to,
      params: { chapter: chapter.slug, id: target.id },
      replace: true,
      state: navState,
    });
  }, [
    target,
    router,
    to,
    chapter.slug,
    sameRecord,
    openedAt,
    opened,
    covered,
    entry,
    id,
    recipient,
  ]);
  const visit = guard.currentVisit();
  const ticket = guard.ticket();
  const refusedWrite = async (error: unknown) => {
    const status = responseStatus(error);
    if (memberChanged(error) || status === 401) {
      if (visit()) denyRecipient(chapter.slug, member.id, error);
      return true;
    }
    if (status !== 403 && status !== 404) return false;
    if (!visit() || !ticket || !target) return true;
    // An earlier chapter answer may already be on its way when a second write is refused.
    const record = { visit, target };
    verifyingWrite.current = record;
    guard.recheck();
    const verified = await ticket.resume(() => undefined);
    if (verifyingWrite.current === record) verifyingWrite.current = null;
    return !verified || !visit();
  };
  const waitingHeight = recipient && !changed && !refused ? layout?.height : undefined;
  const fallback = (
    <ChapterNotice>
      <Card style={{ minHeight: waitingHeight }} className="grid justify-items-start gap-16">
        <h1
          data-chapter-recovery-focus={changed || refused || undefined}
          ref={heading}
          tabIndex={-1}
          aria-live="polite"
          className={
            waitingHeight === undefined ? 'text-title-sm' : 'sticky top-16 self-start text-title-sm'
          }
        >
          {!recipient || changed || refused ? words.openFailed : words.opening}
        </h1>
        {(!recipient || expired) && (
          <>
            <p>{expired ? noticeEntryWords.expired : noticeEntryWords.unbound}</p>
            <Link
              to="/$chapter/notifications"
              params={{ chapter: chapter.slug }}
              state={{ pressed: true }}
              className={titleLink}
            >
              {noticeEntryWords.openInbox}
            </Link>
          </>
        )}
        {changed && recipient && <p>{noticeEntryWords.changedMember}</p>}
        {lostAccess && <MemberChanged error={state.error} />}
        {recipient && !lostAccess && !expired && (changed || refused) && (
          <Button
            variant="secondary"
            onClick={() => {
              heading.current?.focus();
              if (changed) window.location.reload();
              else if (verifyingWrite.current?.visit()) guard.recheck();
              else guard.check();
            }}
          >
            {changed ? words.reload : text.load.retry}
          </Button>
        )}
      </Card>
    </ChapterNotice>
  );
  if (
    children !== undefined &&
    sameMember &&
    !changed &&
    !lostAccess &&
    !expired &&
    (!target || sameRecord)
  )
    return (
      <RecordDestination
        key={receipt + openedAt}
        kind={sameRecord ? target.kind : undefined}
        currentVisit={sameRecord ? visit : undefined}
        beforeCover={beforeCover}
        fallback={fallback}
      >
        <PrivateRecord>
          <RecordWriteRefusal value={refusedWrite}>{children}</RecordWriteRefusal>
        </PrivateRecord>
      </RecordDestination>
    );
  return fallback;
}
