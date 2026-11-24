import { createExecutionContext } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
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

  // A copy of it, the same chapter typed out, and another chapter's id under a checked name; then
  // two that have the confirmed chapter behind them and are not it: one that inherits its words,
  // and one that stands in front of it and could answer for it as it liked.
  const likenesses = [
    ...[{ ...alpha }, structuredClone(alpha), { ...alpha, id: 'demo-beta' }],
    Object.create(alpha) as typeof alpha,
    new Proxy(alpha, {}),
  ];
  expect(likenesses.map(({ id }) => id)).toEqual([
    ...Array<string>(2).fill(alpha.id),
    'demo-beta',
    alpha.id,
    alpha.id,
  ]);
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
    (): unknown => Object.setPrototypeOf(alpha, { id: 'demo-beta' }),
  ];

  for (const change of changes) expect(change).toThrow(TypeError);
  expect(Reflect.deleteProperty(alpha, 'id')).toBe(false);

  expect(alpha).toEqual({ id: 'demo-alpha', slug: 'alpha', name: 'Alpha' });
  await chapterStore(env, alpha).memberOf('demo-alpha.lead');
  expect(reached.mock.calls).toEqual([['demo-alpha']]);
  // Held by `pnpm typecheck` as well: a confirmed chapter's id is not to be written.
  expectTypeOf(alpha).toEqualTypeOf<Readonly<{ id: string; slug: string; name: string }>>();
});

const forNobody = ['abandon', 'join', 'listMembers', 'loadDemo', 'start'];

it('hands over, with no member to check, the five things a store does that no member asks for, and nothing else', async () => {
  const store = storeWithoutMembership(env, crypto.randomUUID());

  expect(Object.keys(store).sort()).toEqual(forNobody);
  // Nothing a member reads or changes as themselves is there to be called, whatever a cast says.
  const whatever = store as unknown as Record<string, unknown>;
  for (const members of ['memberOf', 'peopleFor', 'changeSettings', 'nameKept', 'fetch']) {
    expect(whatever[members], members).toBeUndefined();
  }
  // And the five are the store's own: a store nobody started has no people.
  expect(await store.listMembers()).toEqual([]);
  // Held by `pnpm typecheck` as well.
  expectTypeOf<keyof typeof store>().toEqualTypeOf<
    'start' | 'abandon' | 'join' | 'loadDemo' | 'listMembers'
  >();
});

it('hands a member’s side every method of the store but those five', async () => {
  const alpha = await alphaOfItsLead();
  const store = chapterStore(env, alpha);

  expect(await store.memberOf('demo-alpha.lead')).toMatchObject({ role: 'lead' });
  // The five are for a store with no member to check: no member's side can call one.
  const whatever = store as unknown as Record<string, unknown>;
  for (const nobodys of forNobody) expect(whatever[nobodys], nobodys).toBeUndefined();
  // Held by `pnpm typecheck` as well.
  expectTypeOf(store).not.toHaveProperty('listMembers');
  expectTypeOf(store).not.toHaveProperty('loadDemo');
  expectTypeOf(store).toHaveProperty('memberOf');
});

it.each(['preview', 'production', undefined])(
  'keeps a chapter’s store in the EU where the environment is %j, through either door, and asks the local runtime for no jurisdiction',
  async (ENVIRONMENT) => {
    const alpha = await alphaOfItsLead();
    // A store that says which of its methods was asked.
    const stub = {
      memberOf: vi.fn(() => 'a member'),
      listMembers: vi.fn(() => 'its people'),
    } as unknown as DurableObjectStub<ChapterStore>;
    const inTheEu = { getByName: vi.fn(() => stub) };
    const stores = { jurisdiction: vi.fn(() => inTheEu), getByName: vi.fn(() => stub) };
    const CHAPTER = stores as unknown as Env['CHAPTER'];

    const running = { ...env, CHAPTER };
    if (ENVIRONMENT === undefined) delete running.ENVIRONMENT;
    else running.ENVIRONMENT = ENVIRONMENT;

    expect(chapterStore(running, alpha).memberOf('demo-alpha.lead')).toBe('a member');
    expect(storeWithoutMembership(running, 'demo-beta').listMembers()).toBe('its people');
    expect(stores.jurisdiction.mock.calls).toEqual([['eu'], ['eu']]);
    expect(inTheEu.getByName.mock.calls).toEqual([['demo-alpha'], ['demo-beta']]);
    expect(stores.getByName).not.toHaveBeenCalled();

    const local = { ...env, ENVIRONMENT: 'local', CHAPTER };
    expect(chapterStore(local, alpha).memberOf('demo-alpha.lead')).toBe('a member');
    expect(storeWithoutMembership(local, 'demo-beta').listMembers()).toBe('its people');
    expect(stores.jurisdiction).toHaveBeenCalledTimes(2);
    expect(stores.getByName.mock.calls).toEqual([['demo-alpha'], ['demo-beta']]);
  },
);

it('knows the way round both doors that the runtime offers: its loopback bindings open the same stores, so no file of the Worker may name them', async () => {
  await alphaOfItsLead();
  const ofARequest = createExecutionContext().exports.ChapterStore;

  // One namespace, whichever way it is asked for, and not the binding's: seen on 24 November
  // 2026 with the Worker's compatibility date of 2026-11-19. `pnpm check:isolation` refuses both
  // names in the Worker's source, and the isolation suite watches this namespace too.
  expect(ofARequest).toBe(exports.ChapterStore);
  expect(ofARequest).not.toBe(env.CHAPTER);
  const people = await ofARequest.getByName('demo-alpha').listMembers();
  expect(people.map(({ name }) => name)).toContain('Asta Example');
});
