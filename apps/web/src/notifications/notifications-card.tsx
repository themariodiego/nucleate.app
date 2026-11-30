import {
  dayOf,
  timeOfDay,
  timeZoneOrDevice,
  type Notification,
  type Notifications,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { api, useAnswer } from '../api';
import { NotLoaded } from '../ui/not-loaded';
import { Bar } from '../ui/skeleton';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { inSentence } from '../ui/title-link';

const words = text.notifications;
type Notice = Notifications['notifications'][number];
type FeedNotice = Extract<Notice, { kind: 'feed' }>;

/** The notification sentence and local time form one link on Home. The gallery shows the same row without a destination. */
export function ToldRow({
  told,
  title,
  zone,
  link,
}: {
  told: Omit<Notification, 'id' | 'task'> | FeedNotice;
  title: ReactNode;
  zone: string;
  link?: (contents: ReactNode) => ReactNode;
}) {
  const at = new Date(told.at);
  const contents = (
    <div className="grid min-h-control-dense grid-cols-1 gap-4 py-16 group-first/notice:pt-0 group-last/notice:pb-0">
      <p className="justify-self-start leading-reading wrap-anywhere">
        {told.kind === 'feed'
          ? text.feed.activityOn(told.cheers, told.comments)
          : words.told[told.kind](told.by)}{' '}
        “{title}”{told.kind === 'feed' ? '.' : words.after(told.kind, told.to)}
      </p>
      <p className="text-body-sm text-ink-soft">
        <time dateTime={told.at}>{text.when(dayOf(at, zone), timeOfDay(at, zone))}</time>
        {told.kind !== 'feed' && told.over && ` · ${words.over}`}
      </p>
    </div>
  );
  return <li className="group/notice">{link ? link(contents) : contents}</li>;
}

/** One thing the member was told, with the task's title leading to the task. */
function Told({ told, zone }: { told: Notice; zone: string }) {
  const { chapter } = useMe();
  const subject = told.kind === 'feed' ? told.subject : { ...told.task, kind: 'task' };
  const to =
    subject.kind === 'task'
      ? '/$chapter/task/$id'
      : subject.kind === 'member'
        ? '/$chapter/people/$id'
        : '/$chapter/publications/$id';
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
          to={to}
          params={{ chapter: chapter.slug, id: subject.id }}
          state={{ pressed: true }}
          className="group block active:text-ink-soft"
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
export const notificationsWaiting = (
  <Card aria-busy className="grid grid-cols-1 gap-16">
    <p aria-hidden className="text-title-sm">
      <Bar>{words.title}</Bar>
    </p>
    <p aria-hidden className="text-body-sm">
      <Bar>{words.none}</Bar>
    </p>
    <p className="sr-only">{text.load.waiting}</p>
  </Card>
);

/**
 * What the member has been told, on Home (story 3.3, answer A4): a plain list, newest first, of
 * the tasks assigned to them and the suggestions of theirs that were published, each leading to
 * the task. The bell, emails, the digest and the settings are story 4.4's.
 */
export function NotificationsCard() {
  const { chapter, member } = useMe();
  const loaded = useAnswer(() => api.notifications(chapter.slug));
  const zone = timeZoneOrDevice(member.timeZone);
  if (loaded.state === 'loading') return notificationsWaiting;
  return (
    <Card className="grid grid-cols-1 gap-16">
      <h2 className="text-title-sm">{words.title}</h2>
      {loaded.state === 'refused' && <NotLoaded says={words.notLoaded} retry={loaded.retry} />}
      {loaded.state === 'ready' &&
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
