// Wording for the Focus place and the session screen (story 7.1), exported through the shared
// product catalogue.
const hours = (count: number) => (count === 1 ? '1 hour' : `${count} hours`);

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
  stopped: {
    title: 'This session stopped after four hours',
    why: 'A session with no limit stops after four hours. Only you know how much of that time you worked.',
    on: 'You were working on',
    really: 'How long did you really work?',
    choose: 'Choose a time',
    first: 'Choose how long you worked first.',
    save: 'Save time',
    /** A time worked, in quarters of an hour: "No time", "45 minutes", "1 hour 30 minutes". */
    worked: (minutes: number) =>
      minutes === 0
        ? 'No time'
        : [
            minutes >= 60 ? hours(Math.floor(minutes / 60)) : '',
            minutes % 60 ? `${minutes % 60} minutes` : '',
          ]
            .filter(Boolean)
            .join(' '),
  },
};
