import type { HomeNextDueTask, HomeSnapshot } from '@nucleate/shared/home';
import { releases } from '@nucleate/shared/releases';
import { and, eq, isNotNull } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { eventsFor } from './events';
import { focusFor } from './focus';
import { tasks } from './schema';
import { settingsForWeek } from './settings';
import { weekFor } from './week';
import { workingNow } from './working';

/**
 * Earliest due task the member holds in progress, or else the earliest due open board task so a
 * member without a dated held task still sees what is due next on the board. Drafts, suggestions,
 * declined tasks, tasks in review, finished tasks and tasks held by others are excluded.
 */
function nextDueTaskFor(tx: Transaction, memberId: string): HomeNextDueTask | null {
  const heldDue = tx
    .select({ id: tasks.id, title: tasks.title, due: tasks.due })
    .from(tasks)
    .where(and(eq(tasks.holderId, memberId), eq(tasks.state, 'in progress'), isNotNull(tasks.due)))
    .orderBy(tasks.due, tasks.publishedAt, tasks.id)
    .limit(1)
    .get();
  if (heldDue?.due) {
    return { id: heldDue.id, title: heldDue.title, due: heldDue.due, held: true };
  }
  const openDue = tx
    .select({ id: tasks.id, title: tasks.title, due: tasks.due })
    .from(tasks)
    .where(and(eq(tasks.state, 'open'), isNotNull(tasks.due)))
    .orderBy(tasks.due, tasks.publishedAt, tasks.id)
    .limit(1)
    .get();
  if (openDue?.due) {
    return { id: openDue.id, title: openDue.title, due: openDue.due, held: false };
  }
  return null;
}

/**
 * Composes a member's Home at-a-glance snapshot (story 4.3) in one read transaction.
 * Focus session, held tasks, visibility setting and weekly totals belong strictly to `memberId`.
 */
export function homeFor(tx: Transaction, memberId: string, now: Date): HomeSnapshot {
  const focus = focusFor(tx, memberId, now);
  const week = weekFor(tx, memberId, now);
  const working = workingNow(tx, memberId, now);
  const nextDueTask = nextDueTaskFor(tx, memberId);
  const upcoming = eventsFor(tx, memberId, now).upcoming[0];
  const { timeZone: chapterTimeZone } = settingsForWeek(tx);
  const latest = releases[0];

  const sum = (values: number[]) => values.reduce((total, one) => total + one, 0);

  return {
    memberId,
    session: focus.session,
    heldTasks: focus.tasks,
    shown: focus.shown,
    week: {
      xp: sum(week.thisWeek.map((day) => day.xp)),
      focusMinutes: sum(week.thisWeek.map((day) => day.focusMinutes)),
      goalHours: week.goalHours,
      tasksDone: sum(week.thisWeek.map((day) => day.tasksDone)),
    },
    workingNow: working,
    nextDueTask,
    nextEvent: upcoming
      ? { id: upcoming.id, title: upcoming.title, startsAt: upcoming.startsAt }
      : null,
    chapterTimeZone,
    latestRelease: latest
      ? { version: latest.version, title: latest.title, summary: latest.summary }
      : null,
  };
}
