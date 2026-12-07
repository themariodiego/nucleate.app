import { expect, it } from 'vitest';
import { newChapterSchema } from './chapter';
import { currencies, displayBudget } from './proposals';
import {
  accents,
  leaderboards,
  settingsChangeSchema,
  settingsSchema,
  startingSettings,
  weekDays,
  xpInOrderSchema,
  xpLimits,
} from './settings';

const takes = (change: unknown) => settingsChangeSchema.safeParse(change).success;

it('starts a chapter with the leaderboard for everyone with an opt-out, a week from Monday, the brand green and the XP of the guide', () => {
  expect(startingSettings).toEqual({
    currency: 'DKK',
    budgetLimitMinor: null,
    timeZone: 'UTC',
    weekStart: 'monday',
    accent: 'green',
    leaderboard: 'opt-out',
    xpSmall: 10,
    xpMedium: 25,
    xpLarge: 50,
  });
  // Whatever a chapter starts with is something a lead could set.
  expect(takes(startingSettings)).toBe(true);
});

it('reads a chapter’s currency as its store keeps it, though the reader’s platform does not list it', () => {
  // A chapter starts in its home country's currency (answer A50), which can be newer than a
  // browser or the Worker has heard of. A code that no platform lists stands for such a one.
  const newer = 'ZZG';
  expect(Intl.supportedValuesOf('currency')).not.toContain(newer);
  const kept = { ...startingSettings, name: 'Gamma', currency: newer };
  expect(settingsSchema.parse(kept)).toEqual(kept);
  // Listed or not, a currency is the three capitals of its code, as in a proposal and a budget.
  for (const none of ['zzg', 'ZZ', 'kroner', '']) {
    expect(settingsSchema.safeParse({ ...kept, currency: none }).success, none).toBe(false);
  }
  expect(displayBudget(12550, newer).replace(/\s/g, ' ')).toBe('ZZG 125.50');
  // The menu a lead chooses from holds the chapter's own beside the platform's, A to Z, each once.
  expect(currencies(newer)).toEqual([...Intl.supportedValuesOf('currency'), newer].sort());
  expect(currencies('DKK')).toEqual(Intl.supportedValuesOf('currency'));
  // What a lead sets is still a currency the platform has.
  expect([takes({ currency: 'EUR' }), takes({ currency: newer })]).toEqual([true, false]);
});

it('takes one setting or several, and neither nothing, nor a setting there is not, nor a word on who or when', () => {
  expect(takes({ accent: 'purple' })).toBe(true);
  expect(takes({ name: 'Gamma', weekStart: 'sunday', xpLarge: 60 })).toBe(true);
  for (const refused of [{}, null, 'purple', [], { colour: 'purple' }]) {
    expect(takes(refused), JSON.stringify(refused)).toBe(false);
  }
  // Who made a change and when is the server's to say: a change that says either is no change.
  expect(takes({ accent: 'purple', by: 'Somebody Else' })).toBe(false);
  expect(takes({ accent: 'purple', at: '2020-01-01T00:00:00.000Z' })).toBe(false);
});

it('reads a chapter’s name by the rules a chapter is started by', () => {
  const started = (name: unknown) =>
    newChapterSchema.safeParse({ name, slug: 'gamma', country: 'DK', lead: 'lead@nucleate.test' });
  for (const name of [
    'Gamma',
    '  Gamma Copenhagen ',
    'a'.repeat(60),
    '',
    '   ',
    'a'.repeat(61),
    'Gam\nma',
    'Gam\tma',
    'Gam\u2028ma',
    5,
  ]) {
    const [asStarted, asSet] = [started(name), settingsChangeSchema.safeParse({ name })];
    expect(asSet.success, JSON.stringify(name)).toBe(asStarted.success);
    if (asSet.success && asStarted.success) expect(asSet.data.name).toBe(asStarted.data.name);
  }
  expect(settingsChangeSchema.parse({ name: '  Gamma Copenhagen ' }).name).toBe('Gamma Copenhagen');
});

it('takes a time zone the platform has a name for, keeps it by that name, and takes no offset from UTC', () => {
  expect(settingsChangeSchema.parse({ timeZone: 'europe/copenhagen' }).timeZone).toBe(
    'Europe/Copenhagen',
  );
  expect(takes({ timeZone: 'UTC' })).toBe(true);
  for (const refused of ['Mars/Olympus_Mons', '', '+01:00', '-2359', '+23', 'Copenhagen', 60]) {
    expect(takes({ timeZone: refused }), JSON.stringify(refused)).toBe(false);
  }
  expect(takes({ timeZone: `Europe/${'x'.repeat(60)}` })).toBe(false);
});

it('takes XP as a whole number within its bounds, and nothing else', () => {
  const { least, most } = xpLimits;
  expect([least, most]).toEqual([1, 1000]);
  for (const size of ['xpSmall', 'xpMedium', 'xpLarge']) {
    expect(takes({ [size]: least }) && takes({ [size]: most }), size).toBe(true);
    for (const refused of [least - 1, most + 1, -5, 1.5, '10', null, Number.NaN, Infinity]) {
      expect(takes({ [size]: refused }), `${size} ${String(refused)}`).toBe(false);
    }
  }
});

it('holds the XP of the three sizes in order, equal allowed, and names the size that earns too little', () => {
  const wrong = (xpSmall: number, xpMedium: number, xpLarge: number) => {
    const read = xpInOrderSchema.safeParse({ xpSmall, xpMedium, xpLarge });
    return read.success ? [] : read.error.issues.map(({ path }) => path.join('.'));
  };
  expect(wrong(10, 25, 50)).toEqual([]);
  expect(wrong(25, 25, 25)).toEqual([]);
  expect(wrong(1, 1, 1000)).toEqual([]);
  // The larger of two sizes is the one that earns too little.
  expect(wrong(26, 25, 50)).toEqual(['xpMedium']);
  expect(wrong(10, 51, 50)).toEqual(['xpLarge']);
  expect(wrong(50, 25, 10)).toEqual(['xpMedium', 'xpLarge']);
  // What every chapter starts with is in order.
  expect(xpInOrderSchema.safeParse(startingSettings).success).toBe(true);
});

it('takes the days, the accents and the leaderboards there are, and no other', () => {
  expect(weekDays).toHaveLength(7);
  // From the Nucleate palette: the brand green and three of its colours of detail. Red is none of
  // them: it is the colour of an error, and the guide keeps it off Rank.
  expect(accents).toEqual(['green', 'blue', 'purple', 'yellow']);
  expect(leaderboards).toEqual(['opt-out', 'opt-in', 'off']);
  for (const [setting, offered] of Object.entries({
    weekStart: weekDays,
    accent: accents,
    leaderboard: leaderboards,
  })) {
    for (const one of offered) expect(takes({ [setting]: one }), one).toBe(true);
    for (const refused of ['', 'Monday', 'pink', 'red', '#13D6B0', 'on', 1, null]) {
      expect(takes({ [setting]: refused }), `${setting} ${String(refused)}`).toBe(false);
    }
  }
});
