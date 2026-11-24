import { expect, it } from 'vitest';
import { doors, faultsIn, withoutMembership, workerSources } from './isolation.mjs';

const checkout = new URL('../..', import.meta.url);
const route = 'apps/worker/src/api/tasks.ts';
const invitation = 'apps/worker/src/auth/invitation.ts';

/** The Worker's source as it is, with one file added or written anew. */
const withFile = (/** @type {string} */ file, /** @type {string} */ text) =>
  new Map([...workerSources(checkout), [file, text]]);

it('finds nothing in the Worker as it is, and reads its routes, its doors and no test', () => {
  const sources = workerSources(checkout);

  expect(faultsIn(sources)).toEqual([]);
  expect([...sources.keys()]).toEqual(
    expect.arrayContaining([doors, invitation, 'apps/worker/src/api/api.ts']),
  );
  expect([...sources.keys()].filter((file) => file.endsWith('.test.ts'))).toEqual([]);
});

it('knows three places that open a store with no member to check, and where the door is made', () => {
  expect([...withoutMembership.keys()].sort()).toEqual([
    invitation,
    doors,
    'apps/worker/src/demo/demo.ts',
    'apps/worker/src/operator/operator.ts',
  ]);
});

it.each([
  ['by the binding', 'export const tasks = (env: Env) => env.CHAPTER.getByName("demo-beta");'],
  ['by the binding, named in quotes', 'export const all = (env: Env) => env["CHAPTER"];'],
])('refuses a file that reaches a store %s', (_, text) => {
  expect(faultsIn(withFile(route, text))).toEqual([
    `${route} names the binding CHAPTER. Only ${doors} does: everything else opens a chapter’s store through chapterStore, with a chapter the membership check handed over.`,
  ]);
});

it.each([
  [
    'a file that is not one of the known places',
    route,
    'import { storeWithoutMembership } from "../chapter/doors";\nexport const tasks = (env: Env, id: string) => storeWithoutMembership(env, id).listMembers();',
    `${route} names storeWithoutMembership 2 times, and is not a place that may`,
  ],
  [
    'a file that takes the door under another name',
    route,
    'import { storeWithoutMembership as open } from "../chapter/doors";\nexport const tasks = (env: Env, id: string) => open(env, id).listMembers();',
    `${route} names storeWithoutMembership once, and is not a place that may`,
  ],
  [
    'a known place that opens one store more',
    invitation,
    `${workerSources(checkout).get(invitation)}\nexport const more = (env: Env, id: string) => storeWithoutMembership(env, id).listMembers();`,
    `${invitation} names storeWithoutMembership 3 times, where 2 are known`,
  ],
  [
    'a known place that opens none any more',
    invitation,
    'export const invitation = undefined;',
    `${invitation} names storeWithoutMembership 0 times, where 2 are known`,
  ],
])('refuses %s, and says where the list is held', (_, file, text, said) => {
  const [fault, ...others] = faultsIn(withFile(file, text));

  expect(fault).toContain(said);
  expect(fault).toContain('docs/ARCHITECTURE.md, section 4');
  expect(others).toEqual([]);
});

it.each([
  [
    'the loopback bindings of a request',
    'export const all = (ctx: ExecutionContext) => ctx.exports.ChapterStore.getByName("demo-beta");',
    ['names exports', 'uses ChapterStore as a value'],
  ],
  [
    'the loopback bindings, imported from the runtime',
    'import { exports } from "cloudflare:workers";\nexport const store = (id: string) => exports["ChapterStore"].getByName(id);',
    ['names exports', 'uses ChapterStore as a value'],
  ],
  [
    'the loopback bindings, under a name it is handed',
    'export const any = (ctx: ExecutionContext, name: "ChapterStore") => ctx["exports"][name];',
    ['names exports'],
  ],
  [
    'bindings of its own making, put in the runtime’s place',
    'import { withExports } from "cloudflare:workers";\nexport const swapped = withExports;',
    ['names withExports'],
  ],
  [
    'a class of its own that extends the store’s',
    'import { ChapterStore } from "../chapter/chapter-store";\nexport class Another extends ChapterStore {}',
    ['uses ChapterStore as a value'],
  ],
  [
    'the store’s class, taken as a value',
    'import { ChapterStore } from "../chapter/chapter-store";\nexport const itself = ChapterStore;',
    ['uses ChapterStore as a value'],
  ],
])('refuses a file that could reach a store by %s', (_, text, said) => {
  const faults = faultsIn(withFile(route, text));

  expect(faults).toHaveLength(said.length);
  for (const [at, words] of said.entries()) expect(faults[at]).toContain(`${route} ${words}`);
  expect(faults.join()).toContain(doors);
});

it('takes the store’s class as a type anywhere, and as a value where it is made and handed to the runtime', () => {
  const asAType =
    'import type { ChapterStore } from "../chapter/chapter-store";\nimport { type ChapterStore as Store } from "../chapter/chapter-store";\nexport type Stub = DurableObjectStub<ChapterStore> | Store | typeof ChapterStore;\nexport interface Like extends ChapterStore {}';

  expect(faultsIn(withFile(route, asAType))).toEqual([]);
  const sources = workerSources(checkout);
  expect(sources.get('apps/worker/src/index.ts')).toContain('export { ChapterStore }');
  expect(sources.get('apps/worker/src/chapter/chapter-store.ts')).toContain('class ChapterStore');
});

it('reads code, not comments: a sentence about a door is no use of it', () => {
  const text =
    '// env.CHAPTER is named in doors.ts, and storeWithoutMembership is not for a route.\nexport const tasks = undefined;';

  expect(faultsIn(withFile(route, text))).toEqual([]);
});
