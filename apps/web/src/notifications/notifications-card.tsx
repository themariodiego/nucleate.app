import {
  dayOf,
  timeOfDay,
  timeZoneOrDevice,
  type Notification,
  type Notifications,
  liveEvents,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, type ReactNode } from 'react';
import { MemberChanged } from '../ui/member-changed';
import { useMemberFocus } from '../ui/member-focus';
import { api, useLive } from '../api';
import { useRecipient } from './use-recipient';
import { recipientFocus, RecipientRefused } from './recipient-refused';
import { Bar } from '../ui/skeleton';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { inSentence } from '../ui/title-link';

const words = text.notifications;
type Notice = Notifications['notifications'][number];

interface RowDetails {
  told: Omit<Notification, 'id' | 'task'> | Extract<Notice, { subject: unknown }>;
  title: ReactNode;
  zone: string;
}

/** The notification's sentence and time, shared by the Home history and the bell's full-row link. */
function ToldDetails({ told, title, zone }: RowDetails) {
  const at = new Date(told.at);
  return (
    <>
      <p className="w-fit leading-reading wrap-anywhere">
        {told.kind === 'event-reminder'
          ? text.events.reminder
          : told.kind === 'feed'
            ? text.feed.activityOn(told.cheers, told.comments)
            : told.kind === 'suggestion'
              ? text.playbooks.suggestedBy(told.by)
              : words.told[told.kind](told.by)}{' '}
        “{title}”{'subject' in told ? '.' : words.after(told.kind, told.to)}
      </p>
      <p className="text-body-sm text-ink-soft">
        <time dateTime={told.at}>{text.when(dayOf(at, zone), timeOfDay(at, zone))}</time>
        {'over' in told && told.over && ` · ${words.over}`}
      </p>
    </>
  );
}

export function ToldRow({
  link,
  ...details
}: RowDetails & { link?: (contents: ReactNode) => ReactNode }) {
  return (
    <li className="group/notice">
      {link ? (
        link(<ToldDetails {...details} />)
      ) : (
        <div className="grid grid-cols-1 gap-4 py-16 group-first/notice:pt-0 group-last/notice:pb-0">
          <ToldDetails {...details} />
        </div>
      )}
    </li>
  );
}

/** One thing the member was told, with the task's title leading to the task. */
export function Told({
  told,
  zone,
  fromBell = false,
}: {
  told: Notice;
  zone: string;
  fromBell?: boolean;
}) {
  const { chapter, member } = useMe();
  const subject = 'subject' in told ? told.subject : { ...told.task, kind: 'task' };
  const to =
    subject.kind === 'wrap-up'
      ? '/$chapter/events/$id/crew'
      : subject.kind === 'scheduled-event'
        ? '/$chapter/events/$id'
        : subject.kind === 'task'
          ? '/$chapter/task/$id'
          : subject.kind === 'playbook'
            ? '/$chapter/playbooks/$id'
            : subject.kind === 'member'
              ? '/$chapter/people/$id'
              : '/$chapter/publications/$id';
  if (fromBell)
    return (
      <li>
        <Link
          data-member-focus={'unread-' + told.id}
          to="/$chapter/notifications/$id"
          params={{ chapter: chapter.slug, id: told.id }}
          search={{ recipient: member.id }}
          state={{ pressed: true, notificationMember: member.id }}
          className="group grid min-h-control-dense grid-cols-1 gap-4 py-8"
        >
          <ToldDetails
            told={told}
            zone={zone}
            title={
              <span className="underline underline-offset-4 group-hover:no-underline">
                {subject.title}
              </span>
            }
          />
        </Link>
      </li>
    );
  return (
    <ToldRow
      told={told}
      zone={zone}
      title={
        <span className={`${inSentence} group-hover:no-underline group-active:text-ink-soft`}>
          {subject.title}
        </span>
      }
      link={(contents) => (
        <Link
          data-member-focus={told.id}
          to={to}
          params={{ chapter: chapter.slug, id: subject.id }}
          state={{ pressed: true, notification: told.id, notificationMember: member.id }}
          className="group grid min-h-control-dense grid-cols-1 gap-4 py-16 group-first/notice:pt-0 group-last/notice:pb-0 active:text-ink-soft"
        >
          {contents}
        </Link>
      )}
    />
  );
}

/** What a member who has been told nothing finds: one line, since Home's own card has the spheres. */
const nothingYet = <p className="text-body-sm text-ink-soft">{words.none}</p>;

/**
 * The card while the notifications are on their way: its title in grey over the room of the empty
 * state, which is what most members find there, so that a member who has been told nothing sees
 * nothing move when the answer comes. The chapter's shell draws the same shape, unseen, while it
 * asks who the member is (`chapter-shell.tsx`), so that Home stands where its skeleton stood.
 */
export function WaitingForNotifications({ busy }: { busy?: boolean }) {
  return (
    <Card aria-busy={busy} className="grid grid-cols-1 gap-16">
      <p aria-hidden className="text-title-sm">
        <Bar>{words.title}</Bar>
      </p>
      <p aria-hidden className="text-body-sm">
        <Bar>{words.none}</Bar>
      </p>
      {busy && <p className="sr-only">{text.load.waiting}</p>}
    </Card>
  );
}

const readHistory = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.notifications(chapter, false, memberId),
});

/**
 * What the member has been told, on Home (story 3.3, answer A4): a plain list, newest first, of
 * the tasks assigned to them and the suggestions of theirs that were published, each leading to
 * the task. The bell, emails, the digest and the settings are story 4.4's.
 */
export function NotificationsCard({
  refreshSteps,
  refreshFeed,
}: {
  refreshSteps: () => void;
  refreshFeed: () => void;
}) {
  const { chapter, member } = useMe();
  const { remember, restore } = useMemberFocus();
  const {
    state: loaded,
    guard,
    refresh,
  } = useRecipient(chapter.slug, member.id, readHistory, remember);
  useLayoutEffect(() => {
    restore(recipientFocus(loaded));
  }, [loaded, restore]);
  const refreshHome = () => {
    refresh();
    refreshSteps();
    refreshFeed();
  };
  useLive(
    chapter.slug,
    {
      onEvent: (event) => {
        if (event === liveEvents.eventProgress) refreshFeed();
        if (event === liveEvents.notifications) refresh();
        if (event === liveEvents.onboarding || event === liveEvents.tasks) refreshSteps();
      },
      onFirstOpen: refreshHome,
      onReopen: refreshHome,
    },
    true,
  );
  const zone = timeZoneOrDevice(member.timeZone);
  if (loaded.kind === 'checking') return <WaitingForNotifications busy />;
  return (
    <Card className="grid grid-cols-1 gap-16">
      <h2 className="text-title-sm">{words.title}</h2>
      {loaded.kind === 'changed' && <MemberChanged />}
      {loaded.kind === 'refused' && <RecipientRefused error={loaded.error} retry={guard.check} />}
      {loaded.kind === 'ready' &&
        (loaded.data.length === 0 ? (
          nothingYet
        ) : (
          <ul aria-label={words.title} className="grid grid-cols-1 divide-y divide-line">
            {loaded.data.map((told) => (
              <Told key={told.id} told={told} zone={zone} />
            ))}
          </ul>
        ))}
    </Card>
  );
}
