import { addDays, firstInstantOfDate, weekDays, weekOf } from '@nucleate/shared';
import {
  medianMinutes,
  type ChapterHealth,
  type DurationHealth,
  type EventAttendanceRow,
  type WeeklyTaskHealth,
} from '@nucleate/shared/health';

const weeklyBucketsCount = 4;
const recentEventsLimit = 6;

export interface WeekWindow {
  weekStart: string;
  weekEnd: string;
  fromMs: number;
  untilMs: number;
}

/** Builds `count` chapter-week windows (newest first) in the chapter's own time zone. */
export function buildWeekWindows(
  now: Date,
  timeZone: string,
  weekStartDay: ChapterHealth['weekStart'],
  count = weeklyBucketsCount,
): WeekWindow[] {
  const { first } = weekOf(now, timeZone, weekDays.indexOf(weekStartDay));
  return Array.from({ length: count }, (_, offset) => {
    const weekStart = addDays(first, -7 * offset);
    const weekEnd = addDays(weekStart, 6);
    const fromMs = firstInstantOfDate(weekStart, timeZone).getTime();
    const untilMs = firstInstantOfDate(addDays(weekStart, 7), timeZone).getTime();
    return { weekStart, weekEnd, fromMs, untilMs };
  });
}

/** Counts published and approved task timestamps into each week window. */
export function bucketWeeklyTasks(
  windows: readonly WeekWindow[],
  publishedMs: readonly number[],
  approvedMs: readonly number[],
): WeeklyTaskHealth[] {
  return windows.map(({ weekStart, weekEnd, fromMs, untilMs }) => ({
    weekStart,
    weekEnd,
    opened: publishedMs.filter((ms) => ms >= fromMs && ms < untilMs).length,
    done: approvedMs.filter((ms) => ms >= fromMs && ms < untilMs).length,
  }));
}

/** Computes median minutes from task publication (`Open`) to first claim or assignment. */
export function computeTimeToClaim(
  publishedTasks: readonly { id: string; publishedAt: number }[],
  claimEvents: readonly { taskId: string; at: number }[],
): DurationHealth {
  const firstClaim = new Map<string, number>();
  for (const { taskId, at } of claimEvents) {
    const existing = firstClaim.get(taskId);
    if (existing === undefined || at < existing) firstClaim.set(taskId, at);
  }
  const durations: number[] = [];
  for (const { id, publishedAt } of publishedTasks) {
    const claimedAt = firstClaim.get(id);
    if (claimedAt !== undefined) {
      durations.push(Math.max(0, (claimedAt - publishedAt) / 60_000));
    }
  }
  return { medianMinutes: medianMinutes(durations), sampleSize: durations.length };
}

/** Computes median minutes spent in review across completed `submitted -> approved/sent-back` cycles. */
export function computeTimeInReview(
  reviewEvents: readonly {
    taskId: string;
    kind: 'submitted' | 'approved' | 'sent-back';
    at: number;
  }[],
): DurationHealth {
  const submittedAt = new Map<string, number>();
  const durations: number[] = [];
  for (const event of reviewEvents) {
    if (event.kind === 'submitted') {
      submittedAt.set(event.taskId, event.at);
    } else {
      const start = submittedAt.get(event.taskId);
      if (start !== undefined) {
        durations.push(Math.max(0, (event.at - start) / 60_000));
        submittedAt.delete(event.taskId);
      }
    }
  }
  return { medianMinutes: medianMinutes(durations), sampleSize: durations.length };
}

/** Aggregates confirmed sign-ups against recorded attendance for past published events. */
export function summarizeEventAttendance(
  pastEvents: readonly {
    id: string;
    title: string;
    date: string;
    importedAttendance?: number | null;
    importedSignups?: number | null;
  }[],
  signupsByEvent: ReadonlyMap<string, number>,
  wrapsByEvent: ReadonlyMap<string, number>,
  checkInsByEvent: ReadonlyMap<string, number>,
): ChapterHealth['events'] {
  const rows: EventAttendanceRow[] = [];
  let totalSignups = 0;
  let totalAttended = 0;
  for (const event of pastEvents) {
    if (event.importedAttendance !== undefined && event.importedAttendance !== null) {
      const signups = event.importedSignups ?? 0;
      const attended = event.importedAttendance;
      totalSignups += signups;
      totalAttended += attended;
      rows.push({
        id: event.id,
        title: event.title,
        date: event.date,
        signups,
        attended,
        source: 'imported',
      });
      continue;
    }
    const confirmed = signupsByEvent.get(event.id) ?? 0;
    const wrapAttended = wrapsByEvent.get(event.id);
    const hasWrap = wrapAttended !== undefined;
    const attended = hasWrap ? wrapAttended : (checkInsByEvent.get(event.id) ?? 0);
    if (!hasWrap && confirmed === 0 && attended === 0) continue;
    totalSignups += confirmed;
    totalAttended += attended;
    rows.push({
      id: event.id,
      title: event.title,
      date: event.date,
      signups: confirmed,
      attended,
      source: hasWrap ? 'wrap-up' : 'check-in',
    });
  }
  const attendancePercent =
    totalSignups > 0 ? Math.round((totalAttended / totalSignups) * 100) : null;
  return {
    totalEvents: rows.length,
    totalSignups,
    totalAttended,
    attendancePercent,
    recent: rows.slice(0, recentEventsLimit),
  };
}
