#!/usr/bin/env node
// Reads the home currency of every country from Unicode's CLDR again, and says whether it is what
// `packages/shared/src/home-currency.ts` holds. The table there was read on 7 December 2026 from
// release 49 of CLDR, as the npm package `cldr-core@49.0.0` carries it. To read a release again,
// in an empty directory outside the repository:
//
//   npm pack cldr-core@49.0.0 && tar -xzf cldr-core-49.0.0.tgz
//   node <repository>/scripts/home-currencies.mjs package/supplemental
//
// It prints the pairs as the file holds them, thirteen to a row, and then what differs. A pair
// that differs is a country whose currency changed: put the printed rows in the file, and no
// chapter changes, since a chapter's currency is in its settings from its start.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homeCurrencies } from '../packages/shared/src/home-currency.ts';
import { homeCurrenciesFrom } from './lib/home-currencies.mjs';

const [supplemental] = process.argv.slice(2);
if (!supplemental) {
  console.error(
    'Usage: node scripts/home-currencies.mjs <the supplemental directory of cldr-core>',
  );
  process.exit(1);
}
/** @param {string} file @returns {unknown} */
const read = (file) => JSON.parse(readFileSync(join(supplemental, file), 'utf8'));
/** @import { Regions, Codes } from './lib/home-currencies.mjs' */
const currencies = /** @type {{ supplemental: { currencyData: { region: Regions } } }} */ (
  read('currencyData.json')
);
const codes = /** @type {{ supplemental: { codeMappings: Codes } }} */ (read('codeMappings.json'));
const fromCldr = homeCurrenciesFrom(
  currencies.supplemental.currencyData.region,
  codes.supplemental.codeMappings,
);
const held = [...homeCurrencies].map(([country, currency]) => `${country}:${currency}`);
const rows = Array.from({ length: Math.ceil(fromCldr.length / 13) }, (_, row) =>
  fromCldr.slice(row * 13, row * 13 + 13).join(' '),
);
console.log(rows.map((row) => `  ${row}`).join('\n'));

/** @param {string[]} some @param {string[]} others */
const only = (some, others) => some.filter((pair) => !others.includes(pair));
const [added, gone] = [only(fromCldr, held), only(held, fromCldr)];
if (added.length + gone.length === 0) {
  console.log(`\nThe file holds these ${held.length} pairs.`);
} else {
  console.log(`\nIn CLDR and not in the file: ${added.join(' ') || 'none'}.`);
  console.log(`In the file and not in CLDR: ${gone.join(' ') || 'none'}.`);
  process.exitCode = 1;
}
