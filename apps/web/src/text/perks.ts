// Wording for Perks (story 8.5), exported through the shared product catalogue. A perk is what a
// chapter offers for good work; the app records who asked and who confirmed, and gives nothing.

const confirm = 'Confirm';
const cancel = 'Cancel';
/** A role as a perk names whoever holds it. */
const holders = { lead: 'leads', coordinator: 'coordinators', member: 'members' } as const;
type Holder = keyof typeof holders;
/** A day such as "Wed 9 Dec", held together on one line by spaces that never break. */
const whole = (day: string) => day.replaceAll(' ', '\u00a0');

export const perkWords = {
  title: 'Perks',
  // Rank's way here.
  fromRank: 'See the chapter’s perks',
  back: 'Back to Rank',
  rules: 'Good work earns these. Ask for one you qualify for, and a lead confirms it.',
  list: 'Perks',
  none: 'No perks yet. Perks a lead lists are shown here.',
  failed: 'Perks could not be loaded.',
  listPerk: 'List a perk',
  // How to qualify: one line that never breaks inside itself.
  rule: {
    role: (role: Holder) => `For ${holders[role]}`,
    xp: (xp: number) => `${xp} XP this season`,
  },
  // Where the member stands with a perk.
  qualify: 'You qualify.',
  ask: 'Ask for it',
  asked: (day: string) => `You asked on ${whole(day)}. A lead will confirm.`,
  // A lead's own request: they may confirm everybody's but their own (answer Q123).
  askedAsLead: (day: string) => `You asked on ${whole(day)}. Another lead will confirm it.`,
  confirmedBy: (who: string, day: string) => `${who} confirmed it on ${whole(day)}.`,
  short: (xp: number, needed: number) => `You have ${xp} of ${needed} XP this season.`,
  noSeason: 'It opens when a season runs.',
  // The requests a lead may confirm.
  requests: 'Asked for',
  noRequests: 'Nobody has asked for a perk yet.',
  askedFor: (who: string, perk: string) => `${who} asked for “${perk}”`,
  askedOn: (day: string) => `Asked on ${whole(day)}.`,
  youConfirmed: (day: string) => `You confirmed it on ${whole(day)}.`,
  confirm,
  confirmAsk: (perk: string, who: string) => ({
    title: `Confirm “${perk}” for ${who}?`,
    means: 'It records that they get the perk. Hand it over yourself: the app gives nothing.',
    confirm,
    cancel,
  }),
  // Toasts, about thirty letters at most (docs/DESIGN.md, Toast).
  askedToast: 'Asked. A lead will confirm.',
  askedAsLeadToast: 'Asked. Another lead will confirm.',
  confirmed: 'Perk confirmed.',
  notQualified: 'You no longer qualify.',
  notSaved: 'Not saved. Try again.',
  noAnswer: 'No answer. Check the perk.',
  // The page that lists a perk.
  form: {
    whatFor: 'Members who qualify ask for it, and a lead confirms. The app gives nothing itself.',
    name: 'Name',
    nameHint: (letters: number) => `One line of ${letters} letters at most, such as Lab tour.`,
    nameMissing: 'Give the perk a name.',
    what: 'What it is',
    whatHint: (letters: number) => `A sentence of ${letters} letters at most.`,
    whatMissing: 'Say what the perk is.',
    how: 'How to qualify',
    by: { role: { name: 'By role' }, xp: { name: 'By season XP' } },
    role: 'Role',
    // In the order the invitation form offers roles.
    roles: {
      member: { name: 'Members' },
      coordinator: { name: 'Coordinators' },
      lead: { name: 'Leads' },
    },
    roleHint: 'Whoever holds this role qualifies.',
    xp: 'Season XP',
    xpHint: 'Whoever has this much XP in the season that runs qualifies.',
    xpWrong: (most: number) => `Enter a whole number of XP from 1 to ${most}.`,
    save: 'List perk',
    cancel,
    listed: 'Perk listed.',
    noAnswer: 'No answer. List it again.',
    // Sent again after no answer, with other words: the first send had been listed, as it was.
    listedBefore: 'Listed before your change.',
  },
};
