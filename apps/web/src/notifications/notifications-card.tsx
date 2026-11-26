import { dayOf, timeOfDay, timeZoneOrDevice, type Notification } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { api, useAnswer } from '../api';
import { Bar, NotLoaded } from '../home-screen';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { titleLink } from '../ui/title-link';

const words = text.notifications;

/** One thing the member was told: a sentence with the task's title in it as a link, and when, on the member's own clock. */
function Told({ told, zone }: { told: Notification; zone: string }) {
  const { chapter } = useMe();
  const at = new Date(told.at);
  return (
    <li className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0">
      <p className="wrap-anywhere">
        {words.told[told.kind](told.by)} “
        <Link
          to="/$chapter/task/$id"
          params={{ chapter: chapter.slug, id: told.task.id }}
          state={{ pressed: true }}
          className={titleLink}
        >
          {told.task.title}
        </Link>
        ”.{words.after[told.kind]}
      </p>
      <p className="text-body-sm text-ink-soft">
        <time dateTime={told.at}>{text.settings.when(dayOf(at, zone), timeOfDay(at, zone))}</time>
      </p>
    </li>
  );
}

/** One row in grey while the notifications are on their way: a sentence and the line under it. */
const waiting = (
  <div aria-hidden className="grid grid-cols-1 gap-4">
    <p>
      <Bar>{`${words.told.assigned(text.settings.someone)} “…”.`}</Bar>
    </p>
    <p className="text-body-sm">
      <Bar>{text.settings.when('Mon 1 Dec', '09:00')}</Bar>
    </p>
  </div>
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
  return (
    <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-16">
      <h2 className="text-title-sm">{words.title}</h2>
      {loaded.state === 'loading' && waiting}
      {loaded.state === 'refused' && <NotLoaded says={words.notLoaded} retry={loaded.retry} />}
      {loaded.state === 'ready' &&
        (loaded.data.length === 0 ? (
          <EmptyState>{words.none}</EmptyState>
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
