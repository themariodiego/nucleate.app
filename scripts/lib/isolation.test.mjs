import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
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
    [`${route} calls storeWithoutMembership once, and is not a place that may`],
  ],
  [
    'a known place that opens one store more',
    invitation,
    `${workerSources(checkout).get(invitation)}\nexport const more = (env: Env, id: string) => storeWithoutMembership(env, id).listMembers();`,
    [`${invitation} calls storeWithoutMembership 2 times, where the list knows 1`],
  ],
  [
    'a known place that opens none any more',
    invitation,
    'export const invitation = undefined;',
    [`${invitation} calls storeWithoutMembership 0 times, where the list knows 1`],
  ],
  [
    'a file that takes the door under another name',
    route,
    'import { storeWithoutMembership as open } from "../chapter/doors";\nexport const tasks = (env: Env, id: string) => open(env, id).listMembers();',
    [`${route} uses storeWithoutMembership other than by calling it`],
  ],
  [
    'a file that reaches the door through the whole module',
    route,
    'import * as doors from "../chapter/doors";\nexport const tasks = (env: Env, id: string) => doors.storeWithoutMembership(env, id).listMembers();',
    [`${route} uses storeWithoutMembership other than by calling it`],
  ],
  [
    // As often named as the list knew, when it counted names: once to import it, once more.
    'a known place that gives the door another name and opens two stores by it',
    invitation,
    'import { storeWithoutMembership } from "../chapter/doors";\nconst open = storeWithoutMembership;\nexport const one = (env: Env, id: string) => open(env, id).listMembers();\nexport const two = (env: Env, id: string) => open(env, id).listMembers();',
    [
      `${invitation} uses storeWithoutMembership other than by calling it`,
      `${invitation} calls storeWithoutMembership 0 times, where the list knows 1`,
    ],
  ],
])('refuses %s, and says where the list is held', (_, file, text, said) => {
  const faults = faultsIn(withFile(file, text));

  expect(faults).toHaveLength(said.length);
  for (const [at, words] of said.entries()) {
    expect(faults[at]).toContain(words);
    expect(faults[at]).toContain('docs/ARCHITECTURE.md, section 4');
  }
});

it('knows each call of the door with no member to check: one for an invitation, one for a new chapter, two for the demo data', () => {
  expect(Object.fromEntries(withoutMembership)).toEqual({
    'apps/worker/src/auth/invitation.ts': 1,
    'apps/worker/src/operator/operator.ts': 1,
    'apps/worker/src/demo/demo.ts': 2,
  });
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

it('refuses a file of the Worker that is not TypeScript, which it could not read for a way to a store', () => {
  const made = mkdtempSync(join(tmpdir(), 'nucleate-isolation-'));
  const folder = join(made, 'apps/worker/src/api');
  mkdirSync(folder, { recursive: true });
  for (const file of ['tasks.ts', 'tasks.test.ts', 'tasks.js', 'tasks.mjs', 'tasks.tsx']) {
    writeFileSync(join(folder, file), 'export const tasks = (env) => env.CHAPTER;');
  }
  const sources = workerSources(pathToFileURL(`${made}/`));
  rmSync(made, { recursive: true, force: true });

  // The tests are left out, and everything else is read or refused.
  expect([...sources.keys()]).toEqual(
    ['tasks.js', 'tasks.mjs', 'tasks.ts', 'tasks.tsx'].map((file) => `apps/worker/src/api/${file}`),
  );
  const faults = faultsIn(sources);
  expect(faults).toHaveLength(4);
  expect(faults.filter((fault) => fault.includes('names the binding CHAPTER'))).toHaveLength(1);
  for (const file of ['tasks.js', 'tasks.mjs', 'tasks.tsx']) {
    expect(faults.join('\n')).toContain(
      `apps/worker/src/api/${file} is not a .ts file. The Worker’s code is TypeScript`,
    );
  }
});

it('reads code, not comments: a sentence about a door is no use of it', () => {
  const text =
    '// env.CHAPTER is named in doors.ts, and storeWithoutMembership is not for a route.\nexport const tasks = undefined;';

  expect(faultsIn(withFile(route, text))).toEqual([]);
});
