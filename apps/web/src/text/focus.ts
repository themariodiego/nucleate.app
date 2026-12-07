// Wording for the Focus place and the session screen (stories 7.1 and 7.2), exported through the
// shared product catalogue.
const some = (count: number, one: string) => (count === 1 ? `1 ${one}` : `${count} ${one}s`);
/** A time worked, in whole minutes: "No time", "45 minutes", "1 hour 30 minutes". */
const worked = (minutes: number) =>
  minutes === 0
    ? 'No time'
    : [
        minutes >= 60 ? some(Math.floor(minutes / 60), 'hour') : '',
        minutes % 60 ? some(minutes % 60, 'minute') : '',
      ]
        .filter(Boolean)
        .join(' ');

export const focusWords = {
  working: 'What are you working on?',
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
  keepGoing: 'Keep going',
  endSession: 'End session',
  // A toast, once the session is over: short enough to be read whole on the narrowest phone.
  ended: {
    recorded: 'Session recorded.',
    shared: 'Session shared to the feed.',
    short: 'Session not recorded.',
  },
  /** Under the line of a session its member shared: how long they worked, and on what. */
  sharedOn: (minutes: number, on: string) => `${worked(minutes)} on “${on}”.`,
  stopped: {
    title: 'This session stopped after four hours',
    why: 'A session with no limit stops after four hours. Only you know how much of that time you worked.',
    on: 'You were working on',
    really: 'How long did you really work?',
    choose: 'Choose a time',
    first: 'Choose how long you worked first.',
    save: 'Save time',
    noTime: 'With no time, nothing is recorded.',
    worked,
  },
};
