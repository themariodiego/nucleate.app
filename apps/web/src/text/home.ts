/**
 * Plain-English copy for the Home at-a-glance cards (story 4.3).
 * Exported through `apps/web/src/text.ts` so every string is audited under `docs/DESIGN.md` §7.
 */
export const homeWords = {
  working: 'What are you working on?',
  seen: (byChapter: boolean) =>
    byChapter ? 'Your chapter sees this while you work.' : 'Only you see this while you work.',
  seenChanged:
    'Who sees what you are working on has changed. Read the line under the field, then start.',
  heldTasks: 'Your tasks',
  start: 'Start session',
  missing: 'Say what you are working on, or pick one of your tasks.',
  taskGone: 'That task is no longer in your hands. Pick another, or say what you are working on.',
  notSent: 'That did not work. Check your connection and try again.',
  activeSession: 'You are in a session now.',
  openSession: 'Open session',
  failed: 'Your home summary could not be loaded.',
  whatsNew: (title: string) => `What’s new: ${title}`,
  dismiss: 'Dismiss',
  week: {
    title: 'My week',
    fullWeek: 'See full week',
    xp: 'XP',
    focusLabel: 'Focus time',
    ofGoal: (hours: number) => `of ${hours} h goal`,
    tasksDone: 'Tasks done',
    /** A time in a compact stat figure, in whole minutes: "0 min", "50 min", "2 h", "1 h 30 min". */
    time: (minutes: number) =>
      [
        minutes >= 60 ? `${Math.floor(minutes / 60)} h` : '',
        minutes % 60 || minutes < 60 ? `${minutes % 60} min` : '',
      ]
        .filter(Boolean)
        .join(' '),
  },
  upNext: {
    title: 'Up next',
    nextTask: 'Next due task',
    yourTask: (due: string) => `Your task · Due ${due}`,
    openTask: (due: string) => `Open task · Due ${due}`,
    noTasks: 'No tasks with a due date yet.',
    openBoard: 'Open board',
    nextEvent: 'Next event',
    noEvents: 'No upcoming events.',
    allEvents: 'All events',
    workingNow: 'Working now',
    nobodyWorking: 'Members of your chapter who are in a session will appear here.',
  },
} as const;
