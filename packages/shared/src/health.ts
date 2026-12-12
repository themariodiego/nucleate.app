import { weekDays } from './settings';
import { z } from './zod';

/** One week of tasks opened (published, excluding examples) and done (approved). */
export const weeklyTaskHealthSchema = z.object({
  weekStart: z.iso.date(),
  weekEnd: z.iso.date(),
  opened: z.number().int().min(0),
  done: z.number().int().min(0),
});
export type WeeklyTaskHealth = z.infer<typeof weeklyTaskHealthSchema>;

/** A median duration metric in integer minutes alongside the count of samples measured. */
export const durationHealthSchema = z.object({
  medianMinutes: z.number().int().min(0).nullable(),
  sampleSize: z.number().int().min(0),
});
export type DurationHealth = z.infer<typeof durationHealthSchema>;

/** Aggregate sign-up and attendance totals for one past published event (never lists attendees). */
export const eventAttendanceRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  date: z.iso.date(),
  signups: z.number().int().min(0),
  attended: z.number().int().min(0),
  source: z.enum(['wrap-up', 'check-in', 'imported']),
});
export type EventAttendanceRow = z.infer<typeof eventAttendanceRowSchema>;

/**
 * Aggregate chapter health numbers (story 10.3; R23). Contains no individual rankings, no member
 * names, and no focus session data. `memberId` binds the authenticated read to the opening tab.
 */
export const chapterHealthSchema = z.object({
  memberId: z.string(),
  chapterName: z.string(),
  asOfDate: z.iso.date(),
  timeZone: z.string(),
  weekStart: z.enum(weekDays),
  activeMembers: z.object({
    active: z.number().int().min(0),
    total: z.number().int().min(0),
    windowDays: z.literal(14),
  }),
  tasksPerWeek: z.array(weeklyTaskHealthSchema),
  timeToClaim: durationHealthSchema,
  timeInReview: durationHealthSchema,
  onboarding: z.object({
    completedMembers: z.number().int().min(0),
    totalMembers: z.number().int().min(0),
    completionPercent: z.number().int().min(0).max(100).nullable(),
    enabledSteps: z.number().int().min(0),
  }),
  events: z.object({
    totalEvents: z.number().int().min(0),
    totalSignups: z.number().int().min(0),
    totalAttended: z.number().int().min(0),
    attendancePercent: z.number().int().min(0).nullable(),
    recent: z.array(eventAttendanceRowSchema),
  }),
});
export type ChapterHealth = z.infer<typeof chapterHealthSchema>;

/** Computes the rounded integer median of a list of non-negative minute durations, or null if empty. */
export function medianMinutes(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const raw =
    sorted.length % 2 === 1
      ? (sorted[middle] ?? 0)
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  return Math.max(0, Math.round(raw));
}

const formatUnit = (value: number, singular: string, plural: string) => {
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text} ${rounded === 1 ? singular : plural}`;
};

/** Formats an integer duration in minutes into concise plain English ("45 min", "24 hours", "2 days"). */
export function formatHealthDuration(minutes: number): string {
  if (minutes < 1) return 'Under 1 min';
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  if (hours < 48) return formatUnit(hours, 'hour', 'hours');
  return formatUnit(hours / 24, 'day', 'days');
}

/** Escapes one CSV cell per RFC 4180 and neutralizes spreadsheet formula injection prefixes. */
export function healthCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Builds a safe attachment filename (`<slug>-health-YYYY-MM-DD.csv`) for chapter health exports. */
export function healthExportFilename(chapterSlug: string, asOfDate: string): string {
  const cleanSlug = chapterSlug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(asOfDate) ? asOfDate : 'export';
  return `${cleanSlug || 'chapter'}-health-${safeDate}.csv`;
}

const weekDayName = (day: ChapterHealth['weekStart']) => day.charAt(0).toUpperCase() + day.slice(1);

/** Formats chapter health metrics and their counting rules as a UTF-8 CSV file with no rankings or focus time. */
export function formatHealthCsv(health: ChapterHealth): string {
  const rows: (string | number)[][] = [
    ['Section', 'Metric', 'Period', 'Value', 'Details', 'How it is counted'],
    [
      'Overview',
      'Active members (last 14 days)',
      `14 days to ${health.asOfDate}`,
      `${health.activeMembers.active} of ${health.activeMembers.total}`,
      `${health.activeMembers.active} active of ${health.activeMembers.total} chapter members`,
      'Active chapter members with at least one task, comment, feed cheer, event, playbook, opportunity or onboarding action in the last 14 days. Focus sessions are never counted.',
    ],
    [
      'Overview',
      'Time from Open to claimed',
      `As of ${health.asOfDate}`,
      health.timeToClaim.medianMinutes === null
        ? 'No data yet'
        : formatHealthDuration(health.timeToClaim.medianMinutes),
      `${health.timeToClaim.sampleSize} ${health.timeToClaim.sampleSize === 1 ? 'task' : 'tasks'} measured`,
      'Median time from publishing a task to its first claim or assignment. Example tasks are excluded.',
    ],
    [
      'Overview',
      'Time in review',
      `As of ${health.asOfDate}`,
      health.timeInReview.medianMinutes === null
        ? 'No data yet'
        : formatHealthDuration(health.timeInReview.medianMinutes),
      `${health.timeInReview.sampleSize} ${health.timeInReview.sampleSize === 1 ? 'review' : 'reviews'} measured`,
      'Median time from submitting a task for review until it is approved or sent back for changes. Example tasks are excluded.',
    ],
    [
      'Overview',
      'Onboarding completion',
      `As of ${health.asOfDate}`,
      health.onboarding.completionPercent === null
        ? 'No steps enabled'
        : `${health.onboarding.completionPercent}%`,
      `${health.onboarding.completedMembers} of ${health.onboarding.totalMembers} active members (${health.onboarding.enabledSteps} enabled ${health.onboarding.enabledSteps === 1 ? 'step' : 'steps'})`,
      'Share of active members who completed every enabled onboarding step.',
    ],
    [
      'Overview',
      'Event sign-ups against attendance',
      `As of ${health.asOfDate}`,
      health.events.attendancePercent !== null
        ? `${health.events.attendancePercent}%`
        : health.events.totalEvents > 0
          ? 'No sign-ups'
          : 'No data yet',
      `${health.events.totalAttended} attended of ${health.events.totalSignups} ${health.events.totalSignups === 1 ? 'sign-up' : 'sign-ups'} across ${health.events.totalEvents} past ${health.events.totalEvents === 1 ? 'event' : 'events'}`,
      'Confirmed sign-ups compared with recorded attendance across past published events (uses wrap-up headcount when published, otherwise door check-ins).',
    ],
  ];

  const weeklyRule = `Published tasks (excluding example tasks) and approved tasks grouped by chapter week in ${health.timeZone}, starting on ${weekDayName(health.weekStart)}.`;
  for (const week of health.tasksPerWeek) {
    rows.push([
      'Tasks opened and done per week',
      'Weekly tasks',
      `${week.weekStart} to ${week.weekEnd}`,
      `${week.opened} opened / ${week.done} done`,
      `Opened: ${week.opened}; Done: ${week.done}`,
      weeklyRule,
    ]);
  }

  for (const event of health.events.recent) {
    const pct = event.signups > 0 ? `${Math.round((event.attended / event.signups) * 100)}%` : '—';
    rows.push([
      'Event sign-ups against attendance',
      event.title,
      event.date,
      pct,
      `${event.attended} attended of ${event.signups} signed up (${event.source})`,
      'Confirmed sign-ups compared with recorded attendance for this past published event.',
    ]);
  }

  return rows.map((row) => row.map(healthCsvCell).join(',')).join('\r\n') + '\r\n';
}
