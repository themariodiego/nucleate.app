import { expect, test } from 'vitest';
import { homeCurrenciesFrom } from './home-currencies.mjs';

// Nine regions as release 49 of CLDR writes them in `currencyData.json`, without the oldest of
// what has gone, and the codes its `codeMappings.json` gives each.
const regions = {
  LS: [{ ZAR: { _from: '1961-02-14' } }, { LSL: { _from: '1980-01-22' } }],
  PS: [{ ILS: { _from: '1985-09-04' } }, { JOD: { _from: '1996-02-12' } }],
  DK: [{ DKK: { _from: '1873-05-27' } }],
  ZW: [
    { ZWG: { _from: '2024-06-25' } },
    { USD: { _from: '2009-04-12' } },
    { ZWL: { _from: '2009-02-02', _to: '2024-08-31' } },
  ],
  XK: [{ EUR: { _from: '2002-01-01' } }, { DEM: { _from: '1999-09-01', _to: '2002-03-09' } }],
  US: [{ USN: { _tender: 'false' } }, { USD: { _from: '1792-01-01' } }],
  AQ: [{ XXX: { _tender: 'false' } }],
  EU: [{ EUR: { _from: '1999-01-01' } }],
  EA: [{ EUR: { _from: '1999-01-01' } }],
};
/** @param {string} alpha3 @param {string} numeric */
const iso = (alpha3, numeric) => ({ _alpha3: alpha3, _numeric: numeric });
const codes = {
  ...{ LS: iso('LSO', '426'), PS: iso('PSE', '275'), DK: iso('DNK', '208') },
  ...{ ZW: iso('ZWE', '716'), XK: iso('XKK', '983'), US: iso('USA', '840') },
  ...{ AQ: iso('ATA', '010'), EU: iso('QUU', '967'), EA: {} },
};

test('reads each country’s own currency in use today from CLDR, A to Z by country', () => {
  // Its own before another's that is listed first (Lesotho), and the first listed where none is
  // its own (Palestine); the one that has not gone (Zimbabwe, Kosovo); money one pays with (the
  // United States, written here with the other first). Antarctica has none; the European Union
  // is no home country; Ceuta and Melilla (EA) are no country of ISO 3166-1.
  expect(homeCurrenciesFrom(regions, codes)).toEqual([
    'DK:DKK',
    'LS:LSL',
    'PS:ILS',
    'US:USD',
    'XK:EUR',
    'ZW:ZWG',
  ]);
});
