import type { ChapterHealth } from '@nucleate/shared/health';

const weekDayName = (day: ChapterHealth['weekStart']) => day.charAt(0).toUpperCase() + day.slice(1);

/** Wording for Chapter health (story 10.3; R23), loaded lazily with its screen. */
export const healthWords = {
  title: 'Chapter health',
  whatFor: (chapter: string) =>
    `A few honest numbers for ${chapter}. No member rankings and no focus time.`,
  exportCsv: 'Export CSV',
  exported: 'Health numbers exported.',
  exportFailed: 'Export failed. Try again.',
  notLoaded: 'Chapter health could not be loaded.',
  noData: 'No data yet',
  noSteps: 'No steps enabled',
  noMembers: 'No active members',
  noSignups: 'No sign-ups',
  activeMembers: {
    heading: 'Active members (last 14 days)',
    figure: (active: number, total: number) => `${active} of ${total}`,
    how: 'Active chapter members with at least one task, comment, feed cheer, event, playbook, opportunity or onboarding action in the last 14 days. Focus sessions are never counted.',
  },
  onboarding: {
    heading: 'Onboarding completion',
    detail: (done: number, total: number) =>
      `${done} of ${total} active ${total === 1 ? 'member' : 'members'}`,
    how: (steps: number) =>
      steps === 0
        ? 'No onboarding steps are currently enabled in this chapter.'
        : `Share of active members who completed all ${steps} enabled onboarding ${steps === 1 ? 'step' : 'steps'}.`,
  },
  timeToClaim: {
    heading: 'Time from Open to claimed',
    how: (sampleSize: number) =>
      sampleSize === 0
        ? 'Median time from publishing a task to its first claim or assignment. Example tasks are excluded.'
        : `Median time from publishing a task to its first claim or assignment across ${sampleSize} ${sampleSize === 1 ? 'task' : 'tasks'}. Example tasks are excluded.`,
  },
  timeInReview: {
    heading: 'Time in review',
    how: (sampleSize: number) =>
      sampleSize === 0
        ? 'Median time from submitting a task for review until it is approved or sent back for changes. Example tasks are excluded.'
        : `Median time from submitting a task for review until it is approved or sent back for changes across ${sampleSize} ${sampleSize === 1 ? 'review' : 'reviews'}. Example tasks are excluded.`,
  },
  tasksPerWeek: {
    heading: 'Tasks opened and done per week',
    how: (timeZone: string, weekStart: ChapterHealth['weekStart']) =>
      `Published tasks (excluding example tasks) and approved tasks grouped by chapter week in ${timeZone}, starting on ${weekDayName(weekStart)}.`,
    thisWeek: 'This week',
    counts: (opened: number, done: number) => `${opened} opened · ${done} done`,
  },
  events: {
    heading: 'Event sign-ups against attendance',
    recentList: 'Recent past events',
    detail: (attended: number, signups: number, events: number) =>
      `${attended} attended of ${signups} ${signups === 1 ? 'sign-up' : 'sign-ups'} across ${events} past ${events === 1 ? 'event' : 'events'}`,
    how: 'Confirmed sign-ups compared with recorded attendance across past published events (uses wrap-up headcount when published, otherwise door check-ins).',
    empty: 'No past published events with sign-ups or attendance yet.',
    rowCounts: (signups: number, attended: number) => `${signups} signed up · ${attended} attended`,
    source: {
      'wrap-up': 'Wrap-up',
      'check-in': 'Check-in',
      imported: 'Imported',
    },
  },
} as const;
