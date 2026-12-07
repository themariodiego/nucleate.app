import { expect, it } from 'vitest';
import { chapterStartSchema, newChapterSchema, refusalOf, reservedSlugs } from './chapter';
import { sessionSchema } from './index';

const gamma = { name: 'Gamma', slug: 'gamma', country: 'DK', lead: 'gamma.lead@nucleate.test' };
const refusal = (asked: unknown) => {
  const read = newChapterSchema.safeParse(asked);
  return read.success ? undefined : refusalOf(read.error);
};

it('takes a name, a short name and an email, read without outer spaces and capitals', () => {
  const asked = { ...gamma, name: ' Gamma ', lead: ' Gamma.Lead@Nucleate.test ' };
  expect(newChapterSchema.parse(asked)).toEqual(gamma);
  for (const slug of ['ab', 'nucleate-dk', 'chapter-2', 'a1', 'x'.repeat(32)]) {
    expect(refusal({ ...gamma, slug }), slug).toBeUndefined();
  }
});

it('refuses a short name that could not stand in an address as one word of small letters', () => {
  const malformed = ['', 'a', 'x'.repeat(33), 'Gamma', '1st', '-a', 'a-', 'a--b', 'a_b', 'a b'];
  const leavesTheApp = ['a/b', '../a', '//elsewhere.test', 'a.b', 'a?b', 'a#b', 'é', 'a\n'];
  for (const slug of [...malformed, ...leavesTheApp, 7, null, undefined]) {
    expect(refusal({ ...gamma, slug }), String(slug)).toBe('slug');
  }
});

it('refuses every first word of an address the app keeps for itself, and says that it is kept', () => {
  // The pages of the web app (apps/web/src/app.tsx and the build), the Worker's addresses, and
  // the websocket of docs/ARCHITECTURE.md, section 1.
  const inUse = 'api assets authorize components demo invitation mcp oauth sign-in ws'.split(' ');
  expect(reservedSlugs).toEqual(expect.arrayContaining(inUse));
  for (const slug of reservedSlugs) expect(refusal({ ...gamma, slug }), slug).toBe('reserved');
});

it('takes the home country as its two-letter code, read without outer spaces and in capitals', () => {
  for (const country of ['SE', 'se', ' Se ']) {
    expect(newChapterSchema.parse({ ...gamma, country }).country, country).toBe('SE');
  }
  // Two letters of the plain alphabet and nothing else: a letter that only becomes one of them in
  // capitals is refused, and so is a country that is not said. Whether the two letters are a
  // country with a currency is the route's to say, with the same refusal (`homeCurrencyOf`).
  for (const country of ['', 'S', 'SWE', 'Sweden', 'S1', 's\u017f', 'S E', 752, null, undefined]) {
    expect(refusal({ ...gamma, country }), String(country)).toBe('country');
  }
  expect(refusal({ ...gamma, country: '', lead: 'nobody' })).toBe('country');
  expect(refusal({ ...gamma, slug: 'api', country: '' })).toBe('reserved');
});

it('says which of the four cannot be used: the first that is wrong', () => {
  expect(refusal({ ...gamma, name: ' ' })).toBe('name');
  expect(refusal({ ...gamma, name: 'x'.repeat(61) })).toBe('name');
  // A name is one line of plain text: it stands in sentences, the one a member's connector is told
  // among them. A line break, a tab or any other control character inside it is refused.
  for (const inside of [
    '\n',
    '\r\n',
    '\t',
    '\u0000',
    '\u0007',
    '\u001b',
    '\u0085',
    '\u2028',
    '\u2029',
  ]) {
    expect(refusal({ ...gamma, name: `Gam${inside}ma` }), JSON.stringify(inside)).toBe('name');
  }
  expect(newChapterSchema.parse({ ...gamma, name: '\tGamma København 2\n' }).name).toBe(
    'Gamma København 2',
  );
  expect(refusal({ ...gamma, lead: 'gamma.lead' })).toBe('lead');
  expect(refusal({ ...gamma, lead: `${'x'.repeat(250)}@nucleate.test` })).toBe('lead');
  expect(refusal({ name: 7, slug: 'api', lead: '' })).toBe('name');
  expect(refusal({})).toBe('name');
  expect(refusal('gamma')).toBeUndefined();
});

it('reads a home country as its currency where a chapter is started, and still names the first thing wrong', () => {
  // Where a chapter is started, the table of countries says the currency; here two pairs do.
  const started = chapterStartSchema((country) => ({ DK: 'DKK', SE: 'SEK' })[country]);
  const chapter = { name: gamma.name, slug: gamma.slug, lead: gamma.lead };
  expect(started.parse(gamma)).toEqual({ ...chapter, currency: 'DKK' });
  expect(started.parse({ ...gamma, country: ' se ' })).toEqual({ ...chapter, currency: 'SEK' });
  const refused = (asked: unknown) => {
    const read = started.safeParse(asked);
    return read.success ? undefined : refusalOf(read.error);
  };
  // Two letters that are no country are refused as a home country is, in its place among the
  // four: after a short name that is wrong, and before a lead's email that is.
  expect(refused({ ...gamma, country: 'ZZ' })).toBe('country');
  expect(refused({ ...gamma, country: 'ZZ', lead: 'nobody' })).toBe('country');
  expect(refused({ ...gamma, slug: 'Gamma', country: 'ZZ' })).toBe('slug');
  expect(refused({ ...gamma, lead: 'nobody' })).toBe('lead');
  expect(refused({ ...gamma, country: 'Denmark' })).toBe('country');
});

it('reads no chapter whose short name could lead a browser out of the app', () => {
  const chapters = (slug: string) => ({ chapters: [{ slug, name: 'Gamma' }] });
  expect(sessionSchema.safeParse(chapters('gamma')).success).toBe(true);
  for (const slug of ['/elsewhere.test', 'a/b', '..', 'Gamma', '']) {
    expect(sessionSchema.safeParse(chapters(slug)).success, slug).toBe(false);
  }
});
