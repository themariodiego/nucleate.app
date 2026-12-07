/**
 * A region's currencies and a region's codes, as CLDR writes them.
 * @typedef {Record<string, Record<string, { _from?: string, _to?: string, _tender?: string }>[]>} Regions
 * @typedef {Record<string, { _alpha3?: string, _numeric?: string } | undefined>} Codes
 */

/**
 * The home currency of each country as Unicode's CLDR tells it, in the pairs that
 * `packages/shared/src/home-currency.ts` holds: `DK:DKK`, A to Z by country.
 *
 * `regions` is `supplemental.currencyData.region` of CLDR's `currencyData.json`: for each region
 * the currencies it has had, each with the day it came (`_from`), the day it went (`_to`) and
 * whether it is money one pays with (`_tender`). `codes` is `supplemental.codeMappings` of
 * `codeMappings.json`. The rule:
 *
 * 1. A country is a region to which ISO 3166-1 gives three letters and a number as well, which
 *    leaves out CLDR's regions that are no country of the standard. Kosovo (XK) has both and is
 *    kept; the European Union (EU) has both too, is nobody's home country, and is not.
 * 2. Its currencies in use are those that came, have not gone, and are tender.
 * 3. Of those, its own: the one whose code starts with the country's two letters (Lesotho: LSL,
 *    though CLDR lists ZAR first), and otherwise the first that CLDR lists (Palestine: ILS). A
 *    country with none (Antarctica) has no pair.
 *
 * @param {Regions} regions
 * @param {Codes} codes
 * @returns {string[]}
 */
export function homeCurrenciesFrom(regions, codes) {
  /** @param {string} region */
  const isCountry = (region) => {
    const { _alpha3, _numeric } = codes[region] ?? {};
    return region !== 'EU' && _alpha3 !== undefined && _numeric !== undefined;
  };
  return Object.entries(regions)
    .filter(([region]) => isCountry(region))
    .flatMap(([region, history]) => {
      const inUse = history
        .flatMap((entry) => Object.entries(entry))
        .filter(([, use]) => use._from !== undefined && use._to === undefined)
        .filter(([, use]) => use._tender !== 'false')
        .map(([code]) => code);
      const own = inUse.find((code) => code.startsWith(region)) ?? inUse[0];
      return own === undefined ? [] : [`${region}:${own}`];
    })
    .sort();
}
