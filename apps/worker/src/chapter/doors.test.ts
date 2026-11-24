import { env } from 'cloudflare:workers';
import { afterEach, expect, expectTypeOf, it, vi } from 'vitest';
import { chaptersOf } from '../directory/memberships';
import worker from '../index';
import type { ChapterStore } from './chapter-store';
import { chapterStore, storeWithoutMembership } from './doors';

const seedToken = { Authorization: `Bearer ${env.SEED_TOKEN}` };

/** Alpha, as the one membership check hands it over for Alpha's lead. */
async function alphaOfItsLead() {
  const reset = new Request('https://nucleate.test/api/demo/reset', {
    method: 'POST',
    headers: seedToken,
  });
  expect((await worker.fetch(reset, env)).status).toBe(204);
  const [alpha] = await chaptersOf(env, 'demo-alpha.lead');
  if (!alpha) throw new Error('The demo data has no Alpha for its lead.');
  return alpha;
}

afterEach(() => {
  vi.restoreAllMocks();
});

it('opens a member’s store for the chapter the membership check handed over, and for nothing that only looks like it', async () => {
  const alpha = await alphaOfItsLead();
  const reached = vi.spyOn(env.CHAPTER, 'getByName');

  expect(await chapterStore(env, alpha).memberOf('demo-alpha.lead')).toMatchObject({
    role: 'lead',
  });
  expect(reached.mock.calls).toEqual([['demo-alpha']]);

  // A copy of it, the same chapter typed out, and another chapter's id under a checked name.
  const likenesses = [{ ...alpha }, structuredClone(alpha), { ...alpha, id: 'demo-beta' }];
  for (const likeness of likenesses) {
    expect(() => chapterStore(env, likeness)).toThrow(/membership check/);
  }
  expect(reached).toHaveBeenCalledTimes(1);
});

it('opens Alpha’s store and no other for a chapter that somebody tries to change in place', async () => {
  const alpha = await alphaOfItsLead();
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  // What a handler would have to write to turn a confirmed chapter into another: each way throws.
  const changes = [
    () => Object.assign(alpha, { id: 'demo-beta' }),
    () => Object.defineProperty(alpha, 'id', { value: 'demo-beta' }),
    () => Object.setPrototypeOf(alpha, { id: 'demo-beta' }),
  ];

  for (const change of changes) expect(change).toThrow(TypeError);
  expect(Reflect.deleteProperty(alpha, 'id')).toBe(false);

  expect(alpha).toEqual({ id: 'demo-alpha', slug: 'alpha', name: 'Alpha' });
  await chapterStore(env, alpha).memberOf('demo-alpha.lead');
  expect(reached.mock.calls).toEqual([['demo-alpha']]);
  // Held by `pnpm typecheck` as well: a confirmed chapter's id is not to be written.
  expectTypeOf(alpha).toEqualTypeOf<Readonly<{ id: string; slug: string; name: string }>>();
});

it('offers, with no member to check, only the five things a store does that no member asks for', () => {
  // Held by `pnpm typecheck`: nothing a member reads or changes as themselves is on this side.
  expectTypeOf<keyof ReturnType<typeof storeWithoutMembership>>().toEqualTypeOf<
    'start' | 'abandon' | 'join' | 'loadDemo' | 'listMembers'
  >();
});

it.each(['preview', 'production', undefined])(
  'keeps a chapter’s store in the EU where the environment is %j, through either door, and asks the local runtime for no jurisdiction',
  async (ENVIRONMENT) => {
    const alpha = await alphaOfItsLead();
    const stub = {} as DurableObjectStub<ChapterStore>;
    const inTheEu = { getByName: vi.fn(() => stub) };
    const stores = { jurisdiction: vi.fn(() => inTheEu), getByName: vi.fn(() => stub) };
    const CHAPTER = stores as unknown as Env['CHAPTER'];

    const running = { ...env, CHAPTER };
    if (ENVIRONMENT === undefined) delete running.ENVIRONMENT;
    else running.ENVIRONMENT = ENVIRONMENT;

    expect(chapterStore(running, alpha)).toBe(stub);
    expect(storeWithoutMembership(running, 'demo-beta')).toBe(stub);
    expect(stores.jurisdiction.mock.calls).toEqual([['eu'], ['eu']]);
    expect(inTheEu.getByName.mock.calls).toEqual([['demo-alpha'], ['demo-beta']]);
    expect(stores.getByName).not.toHaveBeenCalled();

    chapterStore({ ...env, ENVIRONMENT: 'local', CHAPTER }, alpha);
    expect(stores.jurisdiction).toHaveBeenCalledTimes(2);
    expect(stores.getByName.mock.calls).toEqual([['demo-alpha']]);
  },
);
