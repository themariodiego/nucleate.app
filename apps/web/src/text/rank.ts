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
  // Said where others have a place and the member has none; an empty board says it for everybody.
  noPlace: (last: boolean) =>
    last ? 'You had no place last week.' : 'Earn XP from finished work to get a place.',
  alone: 'Only you see your XP here.',
  off: (chapter: string) => `Rank is off in ${chapter}. Only you see your XP here.`,
  top: (last: boolean) => (last ? 'Top ten last week' : 'Top ten this week'),
  around: 'Around your place',
  // A row's XP, with "You" before it on the member's own; the figure is said by `text.xp`.
  rowXp: (xp: string, mine: boolean) => (mine ? `You · ${xp} XP` : `${xp} XP`),
  nobody: (last: boolean) =>
    last ? 'Nobody had a place last week.' : 'Nobody has a place this week yet.',
  findTask: 'Find a task',
  // The member's own choice, under the chapter's setting, in the lead's words for it.
  choice: 'Your place on Rank',
  choices: { in: { name: 'Show me' }, out: { name: 'Leave me off' } },
  choiceHint: {
    'opt-out': 'Everyone is on Rank unless they opt out.',
    'opt-in': 'Only members who opt in are on Rank.',
  },
  // Toasts, about thirty letters at most (docs/DESIGN.md, Toast).
  joined: 'You are on Rank.',
  left: 'You left Rank.',
  notSaved: 'Not saved. Try again.',
  noAnswer: 'No answer. Check your choice.',
  failed: 'Rank could not be loaded.',
};
