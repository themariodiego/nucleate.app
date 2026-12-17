import type { HomeSnapshot } from '@nucleate/shared/home';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { useMe } from '../shell/chapter';
import { weekStatsWaiting } from '../shell/home-waiting';
import { homeWords, text } from '../text';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { VerifiedPanel } from '../ui/verified-panel';
import type { useMemberRows } from '../use-member-rows';

const words = homeWords.week;

type LoadedHome = ReturnType<typeof useMemberRows<HomeSnapshot>>;

/**
 * Home's My week card (Card 1, AC2): shows the member's own weekly XP, focus time against their
 * weekly goal, and tasks done, strictly covered by VerifiedPanel on tab return.
 */
export function HomeWeekCard({ loaded }: { loaded: LoadedHome }) {
  const { chapter, member } = useMe();
  const headingId = useId();
  const xpLabelId = useId();
  const focusLabelId = useId();
  const tasksLabelId = useId();
  const snapshot = loaded.state === 'ready' ? loaded.data : undefined;

  return (
    <Card
      role="region"
      aria-labelledby={headingId}
      aria-busy={loaded.state === 'loading' || undefined}
      className="grid grid-cols-1 gap-16"
    >
      <div className="flex flex-wrap items-center justify-between gap-8">
        <h2 id={headingId} className="text-title-sm">
          {words.title}
        </h2>
        <Link
          to="/$chapter/week"
          params={{ chapter: chapter.slug }}
          state={{ pressed: true }}
          className="inline-flex min-h-control-dense items-center text-body-sm text-ink underline underline-offset-4 hover:no-underline active:text-ink-soft"
        >
          {words.fullWeek}
        </Link>
      </div>
      {loaded.state === 'refused' ? (
        <NotLoaded says={homeWords.failed} retry={loaded.retry} />
      ) : (
        <VerifiedPanel
          key={member.id}
          data={snapshot}
          ticket={loaded.guard.ticket}
          fallback={
            <>
              {weekStatsWaiting}
              <p className="sr-only">{text.load.waiting}</p>
            </>
          }
        >
          {({ week }) => (
            <div className="grid grid-cols-3 gap-12">
              <div role="group" aria-labelledby={xpLabelId} className="grid content-start gap-4">
                <p className="text-title-sm tabular-nums text-accent-ink sm:text-title">
                  {text.xp(week.xp)}
                </p>
                <p id={xpLabelId} className="text-body-sm text-ink-soft">
                  {words.xp}
                </p>
              </div>
              <div role="group" aria-labelledby={focusLabelId} className="grid content-start gap-4">
                <p className="text-title-sm tabular-nums text-ink sm:text-title">
                  {words.time(week.focusMinutes)}
                </p>
                <p id={focusLabelId} className="text-body-sm text-ink-soft">
                  <span className="sr-only">{words.focusLabel}, </span>
                  <span>{words.ofGoal(week.goalHours)}</span>
                </p>
              </div>
              <div role="group" aria-labelledby={tasksLabelId} className="grid content-start gap-4">
                <p className="text-title-sm tabular-nums text-ink sm:text-title">
                  {String(week.tasksDone)}
                </p>
                <p id={tasksLabelId} className="text-body-sm text-ink-soft">
                  {words.tasksDone}
                </p>
              </div>
            </div>
          )}
        </VerifiedPanel>
      )}
    </Card>
  );
}
