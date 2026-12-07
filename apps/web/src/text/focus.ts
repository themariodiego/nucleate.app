// Wording for the Focus place and the session screen (stories 7.1 to 7.3), exported through the
// shared product catalogue.
import { timeWorked } from './time-worked';

const some = (count: number, one: string) => (count === 1 ? `1 ${one}` : `${count} ${one}s`);
/** A time in a row of figures, in whole minutes: "0 min", "25 min", "2 h", "1 h 30 min". */
const shortTime = (minutes: number) =>
  [
    minutes >= 60 ? `${Math.floor(minutes / 60)} h` : '',
    minutes % 60 || minutes < 60 ? `${minutes % 60} min` : '',
  ]
    .filter(Boolean)
    .join(' ');

export const focusWords = {
  working: 'What are you working on?',
  // Under the field since story 7.3: what a member says they work on is shown to their chapter
  // while they work, unless they chose to be hidden, and they are told so where they type it.
  seen: (byChapter: boolean) =>
    byChapter ? 'Your chapter sees this while you work.' : 'Only you see this while you work.',
  // The member changed who sees them, in another tab or on another device, since the form was drawn.
  seenChanged:
    'Who sees what you are working on has changed. Read the line under the field, then start.',
  myTasks: 'Or pick one of your tasks',
  noTask: 'No task',
  length: 'How long?',
  // In the order they are offered: a session of a length, or one with no limit.
  lengths: { 25: '25 minutes', 50: '50 minutes', 90: '90 minutes', none: 'No limit' },
  start: 'Start session',
  missing: 'Say what you are working on, or pick one of your tasks.',
  taskGone: 'That task is no longer in your hands. Pick another, or say what you are working on.',
  failed: 'Your focus session could not be loaded.',
  notSent: 'That did not work. Check your connection and try again.',
  states: { running: 'Focusing', paused: 'Paused', complete: 'Time is up' },
  // What the time is, said to a screen reader: a session of a length counts down, one with no limit up.
  timeLeft: 'Time left',
  timeWorked: 'Time worked',
  pause: 'Pause',
  resume: 'Resume',
  end: 'End',
  // The step End leads to (story 7.2): one line on what got done, and whether the feed is told.
  done: 'What did you get done?',
  doneMissing: 'Say in one line what you got done.',
  share: 'Share to the feed',
  shareHint: 'Your chapter sees this line, what you worked on and for how long.',
  tooShort: 'A session shorter than five minutes is not recorded.',
  // In that sentence's place, when the session passes five minutes while it stands there.
  passedFive: 'Five minutes have passed. This session will be recorded.',
  keepGoing: 'Keep going',
  // The same way back where nothing keeps going: a paused session, and one whose time is up.
  back: 'Back',
  endSession: 'End session',
  // A toast, once the session is over: short enough to be read whole on the narrowest phone.
  ended: {
    recorded: 'Session recorded.',
    shared: 'Session shared to the feed.',
    short: 'Session not recorded.',
  },
  // Who else in the chapter is in a session (story 7.3), under the form.
  workingNow: {
    title: 'Working now',
    none: 'Members of your chapter who are in a session will appear here.',
    failed: 'The list of who is working now could not be loaded.',
  },
  // The member's own choice to be in that list, among the settings on their profile.
  seenWorking: 'Who sees that you are in a session',
  seenWorkingHint: 'Your sessions are recorded for you either way.',
  // A member's own week (story 7.4): their goal, and this week and the last, day by day.
  week: {
    title: 'My week',
    // On the Focus place, under the way to it.
    about: 'Your goal, and your week day by day.',
    soFar: 'Focus time this week',
    // Under the figure: the goal it is held against, and what is left of it or that it is reached.
    ofGoal: (hours: number) => `of ${some(hours, 'hour')}.`,
    toGo: (minutes: number) => `${shortTime(minutes)} to your goal.`,
    reached: 'You reached your goal this week.',
    goal: 'Weekly focus goal',
    goalHint:
      'Only you see your goal and your focus time. A session you share shows your chapter that session.',
    hours: (hours: number) => some(hours, 'hour'),
    // Toasts: short enough to be read whole on the narrowest phone.
    goalSaved: 'Goal saved.',
    goalNotSaved: 'Your goal was not saved.',
    days: 'Day by day',
    thisWeek: 'This week',
    lastWeek: 'Last week',
    range: (first: string, last: string) => `${first} to ${last}`,
    columns: { day: 'Day', focus: 'Focus', tasks: 'Tasks done', xp: 'XP' },
    total: 'Total',
    time: shortTime,
    none: 'Your sessions, finished tasks and XP will appear here, day by day.',
    failed: 'Your week could not be loaded.',
  },
  stopped: {
    title: 'This session stopped after four hours',
    why: 'A session with no limit stops after four hours. Only you know how much of that time you worked.',
    on: 'You were working on',
    really: 'How long did you really work?',
    choose: 'Choose a time',
    first: 'Choose how long you worked first.',
    save: 'Save time',
    noTime: 'With no time, nothing is recorded.',
    worked: timeWorked,
  },
};
