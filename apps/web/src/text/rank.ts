// Wording for Rank, the week's board (story 8.2), exported through the shared product catalogue.
// "Rank" is the one word for it, never "board", which is where the tasks are.

const endings = { one: 'st', two: 'nd', few: 'rd', other: 'th', zero: 'th', many: 'th' };
/**
 * A place as it is said: "1st", "2nd", "3rd", "13th". The rules are made when a place is said, so
 * that nothing here runs as the catalogue loads and these words load with Rank's screen.
 */
const placeOf = (place: number) =>
  `${place}${endings[new Intl.PluralRules('en', { type: 'ordinal' }).select(place)]}`;

export const rankWords = {
  // The day a week starts on is said by the dates over each week's board.
  rules:
    'Rank counts each week’s XP from finished work. The XP of your focus time stays yours alone.',
  weeks: 'Week',
  thisWeek: 'This week',
  lastWeek: 'Last week',
  // The member's own figures of a week, named for a screen reader.
  yours: (last: boolean) => (last ? 'You last week' : 'You this week'),
  xpOf: (last: boolean) => (last ? 'XP last week' : 'XP this week'),
  place: placeOf,
  yourPlace: (shared: boolean) => (shared ? 'Your place, shared' : 'Your place'),
  noPlace: (last: boolean) =>
    last ? 'You took no place last week.' : 'Finished work this week takes you a place.',
  alone: 'Only you see your XP here.',
  top: (last: boolean) => (last ? 'Top ten last week' : 'Top ten this week'),
  around: 'Around your place',
  you: 'You',
  nobody: (last: boolean) =>
    last ? 'Nobody took a place last week.' : 'Nobody has XP from finished work this week yet.',
  // The member's own choice, under the chapter's setting.
  choice: 'Your place on Rank',
  choices: { in: { name: 'Show me' }, out: { name: 'Leave me off' } },
  choiceHint: {
    'opt-out': 'Everyone is on Rank unless they leave it. Off it, you see only your own XP.',
    'opt-in': 'Only members who choose it are on Rank. Off it, you see only your own XP.',
  },
  off: (chapter: string) => `Rank is off in ${chapter}. Only you see your own XP.`,
  // Toasts, about thirty letters at most (docs/DESIGN.md, Toast).
  joined: 'You are on Rank.',
  left: 'You left Rank.',
  notSaved: 'Not saved. Try again.',
  noAnswer: 'No answer. Choose again.',
  failed: 'Rank could not be loaded.',
};
