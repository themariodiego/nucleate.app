import { expect, it } from 'vitest';
import { homeCurrencies, homeCurrencyOf } from './home-currency';
import { displayBudget } from './proposals';

it('says the currency a chapter starts in, by its home country', () => {
  const starts = { DK: 'DKK', SE: 'SEK', NO: 'NOK', DE: 'EUR', GB: 'GBP', US: 'USD', JP: 'JPY' };
  for (const [country, currency] of Object.entries(starts)) {
    expect(homeCurrencyOf(country), country).toBe(currency);
  }
  // A territory has the currency in use there, and a country that joined the euro has the euro.
  expect(['GL', 'FO', 'LI', 'HR', 'BG'].map(homeCurrencyOf)).toEqual(
    ['DKK', 'DKK', 'CHF'].concat('EUR', 'EUR'),
  );
});

it('takes a country’s own currency where another’s is used beside it', () => {
  const own = { PA: 'PAB', BT: 'BTN', HT: 'HTG', LS: 'LSL', NA: 'NAD', ZW: 'ZWG' };
  for (const [country, currency] of Object.entries(own)) {
    expect(homeCurrencyOf(country), country).toBe(currency);
  }
});

it('says nothing for what is no country with a currency of today', () => {
  // Antarctica has no currency; the others are no country's code, as a chapter's start reads one.
  for (const none of ['AQ', 'ZZ', 'EU', 'DNK', 'dk', ' DK', '', 'constructor', '__proto__']) {
    expect(homeCurrencyOf(none), none).toBeUndefined();
  }
});

it('names countries the platform knows, each with a currency an amount can be shown in', () => {
  const names = new Intl.DisplayNames('en', { type: 'region' });
  // ISO 3166-1 has 249 countries and territories. All but Antarctica are here, and Kosovo.
  expect(homeCurrencies.size).toBe(249);
  for (const [country, currency] of homeCurrencies) {
    expect(country, country).toMatch(/^[A-Z]{2}$/);
    // A code the platform has no name for is answered as it was asked.
    expect(names.of(country), country).not.toBe(country);
    // Not every platform lists the newest currencies, so a currency is asked for its form alone
    // and for an amount shown in it (`settingsSchema` reads one the same way).
    expect(currency, country).toMatch(/^[A-Z]{3}$/);
    expect(displayBudget(100, currency), country).toContain(currency);
  }
  expect([...homeCurrencies.keys()]).toEqual([...homeCurrencies.keys()].sort());
});
