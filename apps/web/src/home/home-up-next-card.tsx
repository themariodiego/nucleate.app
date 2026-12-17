import { dayOf, dayOfDate, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import type { HomeSnapshot } from '@nucleate/shared/home';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { photoAt } from '../api';
import { useMe } from '../shell/chapter';
import { upNextBodyWaiting } from '../shell/home-waiting';
import { homeWords, text } from '../text';
import { Avatar } from '../ui/avatar';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { VerifiedPanel } from '../ui/verified-panel';
import type { useMemberRows } from '../use-member-rows';

const words = homeWords.upNext;

type LoadedHome = ReturnType<typeof useMemberRows<HomeSnapshot>>;

const linkLook =
  'flex min-h-control-dense w-fit max-w-full items-center text-body text-ink underline underline-offset-4 wrap-anywhere hover:no-underline active:text-ink-soft';
const quietLinkLook =
  'flex min-h-control-dense w-fit items-center text-body-sm text-ink underline underline-offset-4 hover:no-underline active:text-ink-soft';

/**
 * Home's Up next card (Card 2, AC3): shows the member's next due task, the chapter's next
 * upcoming published event, and who else is working now (live-updated, never showing times).
 */
export function HomeUpNextCard({ loaded }: { loaded: LoadedHome }) {
  const { chapter, member } = useMe();
  const headingId = useId();
  const zone = timeZoneOrDevice(member.timeZone);
  const snapshot = loaded.state === 'ready' ? loaded.data : undefined;

  return (
    <Card
      role="region"
      aria-labelledby={headingId}
      aria-busy={loaded.state === 'loading' || undefined}
      className="grid grid-cols-1 gap-16"
    >
      <h2 id={headingId} className="text-title-sm">
        {words.title}
      </h2>
      {loaded.state === 'refused' ? (
        <NotLoaded says={homeWords.failed} retry={loaded.retry} />
      ) : (
        <VerifiedPanel
          key={member.id}
          data={snapshot}
          ticket={loaded.guard.ticket}
          fallback={
            <>
              {upNextBodyWaiting}
              <p className="sr-only">{text.load.waiting}</p>
            </>
          }
        >
          {({ nextDueTask, nextEvent, workingNow, chapterTimeZone }) => (
            <div className="grid grid-cols-1 divide-y divide-line">
              <div className="grid grid-cols-1 justify-items-start pb-16">
                <h3 className="text-body-sm text-ink-soft">{words.nextTask}</h3>
                {nextDueTask ? (
                  <>
                    <Link
                      to="/$chapter/task/$id"
                      params={{ chapter: chapter.slug, id: nextDueTask.id }}
                      state={{ pressed: true }}
                      className={linkLook}
                    >
                      {nextDueTask.title}
                    </Link>
                    <p className="text-body-sm text-ink-soft">
                      {nextDueTask.held
                        ? words.yourTask(dayOfDate(nextDueTask.due, chapterTimeZone))
                        : words.openTask(dayOfDate(nextDueTask.due, chapterTimeZone))}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="flex min-h-control-dense items-center text-body-sm text-ink-soft">
                      {words.noTasks}
                    </p>
                    <Link
                      to="/$chapter/$place"
                      params={{ chapter: chapter.slug, place: 'board' }}
                      state={{ pressed: true }}
                      className={quietLinkLook}
                    >
                      {words.openBoard}
                    </Link>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 justify-items-start py-16">
                <h3 className="text-body-sm text-ink-soft">{words.nextEvent}</h3>
                {nextEvent ? (
                  <>
                    <Link
                      to="/$chapter/events/$id"
                      params={{ chapter: chapter.slug, id: nextEvent.id }}
                      state={{ pressed: true }}
                      className={linkLook}
                    >
                      {nextEvent.title}
                    </Link>
                    <p className="text-body-sm text-ink-soft">
                      <time dateTime={nextEvent.startsAt}>
                        {text.when(
                          dayOf(new Date(nextEvent.startsAt), zone),
                          timeOfDay(new Date(nextEvent.startsAt), zone),
                        )}
                      </time>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="flex min-h-control-dense items-center text-body-sm text-ink-soft">
                      {words.noEvents}
                    </p>
                    <Link
                      to="/$chapter/$place"
                      params={{ chapter: chapter.slug, place: 'events' }}
                      state={{ pressed: true }}
                      className={quietLinkLook}
                    >
                      {words.allEvents}
                    </Link>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 justify-items-start pt-16">
                <h3 className="text-body-sm text-ink-soft">{words.workingNow}</h3>
                {workingNow.length > 0 ? (
                  <ul
                    aria-label={words.workingNow}
                    className="mt-8 grid w-full grid-cols-1 divide-y divide-line"
                  >
                    {workingNow.map(({ member: person, label }) => (
                      <li
                        key={person.id}
                        className="flex items-start gap-12 py-12 first:pt-0 last:pb-0"
                      >
                        <Avatar
                          size="small"
                          name={person.name}
                          src={photoAt(chapter.slug, person.photo)}
                          alt=""
                        />
                        <div className="grid min-w-0 grid-cols-1">
                          <p className="text-body-sm break-words">{person.name}</p>
                          <p className="text-body-sm break-words text-ink-soft">{label}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-8 text-body-sm text-ink-soft">{words.nobodyWorking}</p>
                )}
              </div>
            </div>
          )}
        </VerifiedPanel>
      )}
    </Card>
  );
}
