// Wording for Rank, the week's board (story 8.2) and its seasons (story 8.4), exported through the
// shared product catalogue. "Rank" is the one word for it, never "board", which is where the
// tasks are.

const endings = { one: 'st', two: 'nd', few: 'rd', other: 'th', zero: 'th', many: 'th' };
/**
 * A place as it is said: "1st", "2nd", "3rd", "13th". The rules are made when a place is said, so
 * that nothing here runs as the catalogue loads and these words load with Rank's screen.
 */
const placeOf = (place: number) =>
  `${place}${endings[new Intl.PluralRules('en', { type: 'ordinal' }).select(place)]}`;

// Said where others have a place and the member has none, while there is time to earn one.
const earnAPlace = 'Earn XP from finished work to get a place.';
const onlyYou = 'Only you see your XP here.';
const [endSeason, cancel] = ['End season', 'Cancel'];

export const rankWords = {
  // The day a week starts on is said by the dates over each week's board.
  rules:
    'Rank counts each week’s XP from finished work. The XP of your focus time stays yours alone.',
  tabs: 'Week or season',
  tab: { thisWeek: 'This week', lastWeek: 'Last week', season: 'Season' },
  /**
   * What a board is said by, by the time it counts: this week, last week, a season that runs or
   * has yet to begin, and one that ended. The member's own figures are named for a screen reader
   * (`yours`); an empty board says `nobody` for everybody.
   */
  periods: {
    thisWeek: {
      yours: 'You this week',
      xp: 'XP this week',
      top: 'Top ten this week',
      nobody: 'Nobody has a place this week yet.',
      noPlace: earnAPlace,
    },
    lastWeek: {
      yours: 'You last week',
      xp: 'XP last week',
      top: 'Top ten last week',
      nobody: 'Nobody had a place last week.',
      noPlace: 'You had no place last week.',
    },
    season: {
      yours: 'You this season',
      xp: 'XP this season',
      top: 'Top ten this season',
      nobody: 'Nobody has a place this season yet.',
      noPlace: earnAPlace,
    },
    ended: {
      yours: 'You in the season',
      xp: 'XP in the season',
      top: 'Final top ten',
      nobody: 'Nobody had a place in the season.',
      noPlace: 'You had no place in the season.',
    },
  },
  place: placeOf,
  yourPlace: (shared: boolean) => (shared ? 'Your place, shared' : 'Your place'),
  alone: onlyYou,
  off: (chapter: string) => `Rank is off in ${chapter}. ${onlyYou}`,
  around: 'Around your place',
  // A row's XP, with "You" before it on the member's own; the figure is said by `text.xp`.
  rowXp: (xp: string, mine: boolean) => (mine ? `You · ${xp} XP` : `${xp} XP`),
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
  // A season (story 8.4): its menu, named for a screen reader, its days and where it stands.
  season: 'Which season',
  seasonDays: (first: string, last: string, state: 'coming' | 'running' | 'ended') =>
    `${first} to ${last}${{ coming: ' · Starts soon', running: '', ended: ' · Final board' }[state]}`,
  noSeason: 'A season’s board appears here once a lead starts one.',
  // A season's board before its first day, when nobody can have a place yet.
  fillsFrom: (day: string) => `The board fills from ${day}, its first day.`,
  // A lead's: starting one leads to its page; ending one asks first, since it cannot be undone.
  startSeason: 'Start a season',
  endSeason,
  endAsk: (name: string) => ({
    title: `End ${name}?`,
    means:
      'Its final board is kept as it stands, and the next season starts at zero. This cannot be undone.',
    confirm: endSeason,
    cancel,
  }),
  ended: 'Season ended.',
  endNoAnswer: 'No answer. Check the season.',
  // The page that starts a season.
  start: {
    whatFor: 'Everyone starts the season at zero XP. Levels carry on.',
    name: 'Name',
    nameHint: (letters: number) => `One line of ${letters} letters at most, such as Spring 2027.`,
    nameMissing: 'Give the season a name.',
    first: 'First day',
    firstHint: (chapter: string) => `Today or later, by ${chapter}’s calendar.`,
    firstMissing: 'Choose the first day.',
    past: 'That day has passed. Choose today or later.',
    last: 'Last day',
    lastHint: 'A season lasts a year at most.',
    lastWrong: 'Choose a last day on or after the first, within a year.',
    save: 'Start season',
    cancel,
    // Toasts, as above. Sent again after no answer, it is still one season.
    started: 'Season started.',
    noAnswer: 'No answer. Start it again.',
    running: 'A season is on already.',
  },
};
