import { expect, it } from 'vitest';
import { newChapterSchema, refusalOf, reservedSlugs } from './chapter';
import { sessionSchema } from './index';

const gamma = { name: 'Gamma', slug: 'gamma', lead: 'gamma.lead@nucleate.test' };
const refusal = (asked: unknown) => {
  const read = newChapterSchema.safeParse(asked);
  return read.success ? undefined : refusalOf(read.error);
};

it('takes a name, a short name and an email, read without outer spaces and capitals', () => {
  const asked = { name: ' Gamma ', slug: 'gamma', lead: ' Gamma.Lead@Nucleate.test ' };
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

it('says which of the three cannot be used: the first that is wrong', () => {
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

it('reads no chapter whose short name could lead a browser out of the app', () => {
  const chapters = (slug: string) => ({ chapters: [{ slug, name: 'Gamma' }] });
  expect(sessionSchema.safeParse(chapters('gamma')).success).toBe(true);
  for (const slug of ['/elsewhere.test', 'a/b', '..', 'Gamma', '']) {
    expect(sessionSchema.safeParse(chapters(slug)).success, slug).toBe(false);
  }
});
