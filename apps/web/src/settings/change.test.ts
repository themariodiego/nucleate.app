import { startingSettings, type Settings } from '@nucleate/shared';
import { expect, it } from 'vitest';
import { changeFrom, unsavedIn } from './change';

const kept: Settings = { ...startingSettings, name: 'Gamma' };

it('reads what a form holds as a change of only what differs from what is kept', () => {
  expect(changeFrom({}, kept)).toEqual({ change: {} });
  // Put back to what it was, or the same with spaces around it: no change.
  expect(changeFrom({ name: '  Gamma ', xpLarge: '50', accent: 'green' }, kept)).toEqual({
    change: {},
  });
  expect(
    changeFrom(
      { name: ' Gamma Aarhus ', xpLarge: ' 60 ', accent: 'green', weekStart: 'sunday' },
      kept,
    ),
  ).toEqual({ change: { name: 'Gamma Aarhus', xpLarge: 60, weekStart: 'sunday' } });
});

it('says what is wrong with a name or an XP that cannot be one, each by its field', () => {
  expect(changeFrom({ name: '   ' }, kept)).toEqual({ wrong: { name: 'name' } });
  for (const typed of ['', '0', '1001', '7.5', 'ten', '1e2', '-5', '0x10']) {
    expect(changeFrom({ xpSmall: typed }, kept), typed).toEqual({ wrong: { xpSmall: 'xp' } });
  }
  expect(changeFrom({ name: '', xpSmall: '0', xpLarge: 'many', accent: 'blue' }, kept)).toEqual({
    wrong: { name: 'name', xpSmall: 'xp', xpLarge: 'xp' },
  });
});

it('holds the three sizes in order, what was typed over what is kept, and names the size that earns too little', () => {
  // 10, 25 and 50 are kept.
  expect(changeFrom({ xpSmall: '26' }, kept)).toEqual({ wrong: { xpMedium: 'order' } });
  expect(changeFrom({ xpLarge: '24' }, kept)).toEqual({ wrong: { xpLarge: 'order' } });
  expect(changeFrom({ xpSmall: '60', xpMedium: '55' }, kept)).toEqual({
    wrong: { xpMedium: 'order', xpLarge: 'order' },
  });
  expect(changeFrom({ xpSmall: '25' }, kept)).toEqual({ change: { xpSmall: 25 } });
  expect(changeFrom({ xpSmall: '60', xpMedium: '60', xpLarge: '60' }, kept)).toEqual({
    change: { xpSmall: 60, xpMedium: 60, xpLarge: 60 },
  });
  // A chapter whose sizes are out of order already, as one from before the rule could be, can
  // still change what is no size: the store asks the same.
  const disorder = { ...kept, xpSmall: 90 };
  expect(changeFrom({ accent: 'blue' }, disorder)).toEqual({ change: { accent: 'blue' } });
  expect(changeFrom({ xpLarge: '95' }, disorder)).toEqual({ wrong: { xpMedium: 'order' } });
});

it('sends what no lead has saved yet whatever it is: this device’s time zone, until one is saved', () => {
  // The device is on UTC, where every chapter starts: it is saved all the same, once.
  expect(changeFrom({}, kept, { timeZone: 'UTC' })).toEqual({ change: { timeZone: 'UTC' } });
  expect(changeFrom({ accent: 'blue' }, kept, { timeZone: 'Europe/Copenhagen' })).toEqual({
    change: { accent: 'blue', timeZone: 'Europe/Copenhagen' },
  });
  // What the lead chose stands over what the device offered.
  expect(changeFrom({ timeZone: 'UTC' }, kept, { timeZone: 'Europe/Copenhagen' })).toEqual({
    change: { timeZone: 'UTC' },
  });
});

it('names the settings whose controls hold what is not saved, in the order of the page', () => {
  expect(unsavedIn({}, kept)).toEqual([]);
  // Put back, or the same with spaces around it, is saved already.
  expect(unsavedIn({ name: ' Gamma ', xpSmall: '10', accent: 'green' }, kept)).toEqual([]);
  expect(unsavedIn({ accent: 'purple', name: 'Gamma Aarhus', xpLarge: '60' }, kept)).toEqual([
    'name',
    'accent',
    'xpLarge',
  ]);
  // What cannot be the setting at all is not saved either.
  expect(unsavedIn({ name: '  ', xpSmall: 'ten' }, kept)).toEqual(['name', 'xpSmall']);
  // Nor is what no lead has saved yet, though it be what the chapter started on.
  expect(unsavedIn({}, kept, { timeZone: 'UTC' })).toEqual(['timeZone']);
  expect(unsavedIn({ timeZone: 'UTC' }, kept, { timeZone: 'Europe/Copenhagen' })).toEqual([
    'timeZone',
  ]);
});

it('binds an edited approval limit to its displayed currency and clears the limit when changing currency', () => {
  expect(changeFrom({ budgetLimitMinor: '100.25' }, kept)).toEqual({
    change: { budgetLimitMinor: 10025, expectedBudgetCurrency: 'DKK' },
  });
  expect(changeFrom({ currency: 'JPY', budgetLimitMinor: '125.50' }, kept)).toEqual({
    wrong: { budgetLimitMinor: 'budget' },
  });
  expect(
    changeFrom({ currency: 'JPY', budgetLimitMinor: '' }, { ...kept, budgetLimitMinor: 100 }),
  ).toEqual({ change: { currency: 'JPY', budgetLimitMinor: null, expectedBudgetCurrency: 'DKK' } });
  // A limit typed beside the new currency is said with it, though it is the number kept: a
  // change of currency alone would clear it.
  expect(
    changeFrom({ currency: 'JPY', budgetLimitMinor: '100' }, { ...kept, budgetLimitMinor: 100 }),
  ).toEqual({ change: { currency: 'JPY', budgetLimitMinor: 100, expectedBudgetCurrency: 'DKK' } });
});

it('reads the currency and the time zone a chapter keeps, chosen again, as no change, though this platform lists neither', () => {
  // A chapter starts in its home country's currency, which can be newer than a browser has heard
  // of, and keeps the zone it was set to: the menus offer both, so a lead can choose another and
  // then the chapter's own again. Neither code is one any platform lists.
  const own = { ...kept, currency: 'ZZG', timeZone: 'Mars/Olympus_Mons' };
  expect(changeFrom({ currency: 'ZZG', budgetLimitMinor: '125.50' }, own)).toEqual({
    change: { budgetLimitMinor: 12550, expectedBudgetCurrency: 'ZZG' },
  });
  expect(
    changeFrom({ currency: 'ZZG', timeZone: 'Mars/Olympus_Mons', accent: 'blue' }, own),
  ).toEqual({ change: { accent: 'blue' } });
  expect(changeFrom({ currency: 'ZZG', timeZone: 'Mars/Olympus_Mons' }, own)).toEqual({
    change: {},
  });
  // Another that no platform lists is still no currency a lead may set.
  expect(changeFrom({ currency: 'ZZH', accent: 'blue' }, own)).toHaveProperty('wrong.currency');
});
