import { dateIn } from '@nucleate/shared';
import type { ChapterHealth } from '@nucleate/shared/health';
import { and, desc, eq, gte, inArray, isNotNull, lt, lte, ne, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import {
  bucketWeeklyTasks,
  buildWeekWindows,
  computeTimeInReview,
  computeTimeToClaim,
  summarizeEventAttendance,
} from './health-calc';
import { isActive } from './members';
import {
  comments,
  eventAttendance,
  events,
  eventWraps,
  feedFeedback,
  members,
  onboardingProgress,
  onboardingSteps,
  opportunities,
  playbookSuggestions,
  proposalComments,
  proposals,
  signups,
  taskEvents,
  tasks,
} from './schema';
import { nameKept, settingsForWeek } from './settings';

// Chapter health (story 10.3; R23). Computes honest aggregate numbers strictly from public
// chapter work. Never queries focus_sessions, weekly_goals, private goals, 1:1s, or individual
// rankings.

const activeWindowDays = 14 as const;
const activeWindowMs = activeWindowDays * 86_400_000;

function activeMemberCount(tx: Transaction, activeIds: ReadonlySet<string>, now: Date): number {
  if (activeIds.size === 0) return 0;
  const since = new Date(now.getTime() - activeWindowMs);
  const inWindow = (col: Parameters<typeof gte>[0]) => and(gte(col, since), lte(col, now));
  const seen = new Set<string>();
  const record = (rows: { by: string | null }[]) => {
    for (const { by } of rows) if (by && activeIds.has(by)) seen.add(by);
  };

  record(
    tx
      .select({ by: tasks.publishedBy })
      .from(tasks)
      .where(and(eq(tasks.example, false), inWindow(tasks.publishedAt)))
      .all(),
  );
  record(
    tx
      .select({ by: tasks.suggestedBy })
      .from(tasks)
      .where(and(isNotNull(tasks.suggestedBy), inWindow(tasks.createdAt)))
      .all(),
  );
  record(
    tx
      .select({ by: taskEvents.memberId })
      .from(taskEvents)
      .where(and(ne(taskEvents.kind, 'returned'), inWindow(taskEvents.createdAt)))
      .all(),
  );
  record(
    tx.select({ by: comments.memberId }).from(comments).where(inWindow(comments.createdAt)).all(),
  );
  record(
    tx
      .select({ by: feedFeedback.memberId })
      .from(feedFeedback)
      .where(inWindow(feedFeedback.createdAt))
      .all(),
  );
  record(
    tx
      .select({ by: proposals.proposerId })
      .from(proposals)
      .where(inWindow(proposals.createdAt))
      .all(),
  );
  record(
    tx
      .select({ by: proposalComments.authorId })
      .from(proposalComments)
      .where(inWindow(proposalComments.createdAt))
      .all(),
  );
  record(
    tx.select({ by: signups.memberId }).from(signups).where(inWindow(signups.createdAt)).all(),
  );
  record(
    tx
      .select({ by: events.ownerId })
      .from(events)
      .where(and(isNotNull(events.publishedAt), inWindow(events.publishedAt)))
      .all(),
  );
  record(
    tx
      .select({ by: playbookSuggestions.byId })
      .from(playbookSuggestions)
      .where(inWindow(playbookSuggestions.createdAt))
      .all(),
  );
  record(
    tx
      .select({ by: opportunities.postedById })
      .from(opportunities)
      .where(inWindow(opportunities.createdAt))
      .all(),
  );
  record(
    tx
      .select({ by: onboardingProgress.memberId })
      .from(onboardingProgress)
      .where(inWindow(onboardingProgress.createdAt))
      .all(),
  );
  return seen.size;
}

function onboardingHealth(tx: Transaction, activeCount: number): ChapterHealth['onboarding'] {
  const enabledSteps = tx
    .select({ id: onboardingSteps.id })
    .from(onboardingSteps)
    .where(eq(onboardingSteps.enabled, true))
    .all().length;
  const completedMembers =
    enabledSteps > 0 && activeCount > 0
      ? tx
          .all<{ done: number }>(
            sql`
            SELECT count(DISTINCT s.id) AS done
            FROM members m
            INNER JOIN onboarding_progress p ON p.member_id = m.id
            INNER JOIN onboarding_steps s ON s.id = p.step_id AND s.enabled = 1
            WHERE m.status = 'active'
            GROUP BY m.id
          `,
          )
          .filter((row) => row.done >= enabledSteps).length
      : 0;
  const completionPercent =
    enabledSteps > 0 && activeCount > 0 ? Math.round((completedMembers / activeCount) * 100) : null;
  return { completedMembers, totalMembers: activeCount, completionPercent, enabledSteps };
}

function eventsHealth(tx: Transaction, timeZone: string, now: Date): ChapterHealth['events'] {
  const pastEvents = tx
    .select({
      id: events.id,
      title: events.title,
      startsAt: events.startsAt,
      importedAttendance: events.importedAttendance,
      importedSignups: events.importedSignups,
    })
    .from(events)
    .where(and(isNotNull(events.publishedAt), lte(events.endsAt, now)))
    .orderBy(desc(events.startsAt), events.id)
    .all()
    .map(({ id, title, startsAt, importedAttendance, importedSignups }) => ({
      id,
      title,
      date: dateIn(startsAt, timeZone),
      importedAttendance,
      importedSignups,
    }));

  const countMap = (ids: readonly { eventId: string }[]) => {
    const map = new Map<string, number>();
    for (const { eventId } of ids) map.set(eventId, (map.get(eventId) ?? 0) + 1);
    return map;
  };
  const signupsByEvent = countMap(
    tx
      .select({ eventId: signups.eventId })
      .from(signups)
      .where(eq(signups.status, 'confirmed'))
      .all(),
  );
  const wrapsByEvent = new Map(
    tx
      .select({ eventId: eventWraps.eventId, attended: eventWraps.attended })
      .from(eventWraps)
      .all()
      .map(({ eventId, attended }) => [eventId, attended]),
  );
  const checkInsByEvent = countMap(
    tx.select({ eventId: eventAttendance.eventId }).from(eventAttendance).all(),
  );
  return summarizeEventAttendance(pastEvents, signupsByEvent, wrapsByEvent, checkInsByEvent);
}

/** Reads all six aggregate chapter health metrics from the chapter store. */
export function chapterHealthFor(
  tx: Transaction,
  actorId: string,
  startedAs: string,
  now: Date,
): ChapterHealth {
  const { timeZone, weekStart } = settingsForWeek(tx);
  const chapterName = nameKept(tx) ?? startedAs;
  const asOfDate = dateIn(now, timeZone);

  const activeIds = new Set(
    tx
      .select({ id: members.id })
      .from(members)
      .where(isActive)
      .all()
      .map(({ id }) => id),
  );
  const windows = buildWeekWindows(now, timeZone, weekStart);
  const oldest = new Date(windows.at(-1)?.fromMs ?? now.getTime());
  const newest = new Date(windows[0]?.untilMs ?? now.getTime());

  const publishedInRange = tx
    .select({ at: tasks.publishedAt })
    .from(tasks)
    .where(
      and(
        eq(tasks.example, false),
        isNotNull(tasks.publishedAt),
        gte(tasks.publishedAt, oldest),
        lt(tasks.publishedAt, newest),
      ),
    )
    .all()
    .map(({ at }) => at?.getTime() ?? 0);

  const approvedInRange = tx
    .select({ at: taskEvents.createdAt })
    .from(taskEvents)
    .innerJoin(tasks, eq(tasks.id, taskEvents.taskId))
    .where(
      and(
        eq(tasks.example, false),
        eq(taskEvents.kind, 'approved'),
        gte(taskEvents.createdAt, oldest),
        lt(taskEvents.createdAt, newest),
      ),
    )
    .all()
    .map(({ at }) => at.getTime());

  const allPublished = tx
    .select({ id: tasks.id, at: tasks.publishedAt })
    .from(tasks)
    .where(and(eq(tasks.example, false), isNotNull(tasks.publishedAt)))
    .all()
    .map(({ id, at }) => ({ id, publishedAt: at?.getTime() ?? 0 }));

  const claimRows = tx
    .select({ taskId: taskEvents.taskId, at: taskEvents.createdAt })
    .from(taskEvents)
    .innerJoin(tasks, eq(tasks.id, taskEvents.taskId))
    .where(and(eq(tasks.example, false), inArray(taskEvents.kind, ['claimed', 'assigned'])))
    .orderBy(taskEvents.createdAt, sql`${taskEvents}.rowid`)
    .all()
    .map(({ taskId, at }) => ({ taskId, at: at.getTime() }));

  const reviewRows = tx
    .select({ taskId: taskEvents.taskId, kind: taskEvents.kind, at: taskEvents.createdAt })
    .from(taskEvents)
    .innerJoin(tasks, eq(tasks.id, taskEvents.taskId))
    .where(
      and(
        eq(tasks.example, false),
        inArray(taskEvents.kind, ['submitted', 'approved', 'sent-back']),
      ),
    )
    .orderBy(taskEvents.createdAt, sql`${taskEvents}.rowid`)
    .all()
    .map(({ taskId, kind, at }) => ({
      taskId,
      kind: kind as 'submitted' | 'approved' | 'sent-back',
      at: at.getTime(),
    }));

  return {
    memberId: actorId,
    chapterName,
    asOfDate,
    timeZone,
    weekStart,
    activeMembers: {
      active: activeMemberCount(tx, activeIds, now),
      total: activeIds.size,
      windowDays: activeWindowDays,
    },
    tasksPerWeek: bucketWeeklyTasks(windows, publishedInRange, approvedInRange),
    timeToClaim: computeTimeToClaim(allPublished, claimRows),
    timeInReview: computeTimeInReview(reviewRows),
    onboarding: onboardingHealth(tx, activeIds.size),
    events: eventsHealth(tx, timeZone, now),
  };
}
