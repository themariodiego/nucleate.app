import { listDurableObjectIds, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const operator = { Authorization: `Bearer ${env.OPERATOR_TOKEN}` };
const seed = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const gamma = { name: 'Gamma', slug: 'gamma', lead: 'gamma.lead@nucleate.test' };

const ask = (path: string, init: RequestInit = {}, where: Env = env) =>
  worker.fetch(new Request(origin + path, init), where);
/** Asks as the command does: with the operator's token, and from no page. */
const start = (chapter: unknown, headers: Record<string, string> = operator, where?: Env) =>
  ask('/api/operator/chapters', { method: 'POST', headers, body: JSON.stringify(chapter) }, where);
const rows = async (table: string) =>
  (await env.DIRECTORY.prepare(`SELECT * FROM ${table}`).all()).results;
const tables = ['chapters', 'invitations', 'outbox', 'users', 'memberships'];
const written = () => Promise.all(tables.map(async (table) => (await rows(table)).length));
/** How many chapter stores hold anything, whether the directory knows their chapter or not. */
async function storesInUse() {
  const stores = (await listDurableObjectIds(env.CHAPTER)).map((id) => env.CHAPTER.get(id));
  const held = stores.map((store) =>
    runInDurableObject(store, (_, { storage }) =>
      storage.sql.exec('SELECT 1 FROM playbooks').toArray(),
    ),
  );
  return (await Promise.all(held)).filter((playbooks) => playbooks.length > 0).length;
}

beforeEach(async () => {
  await env.DIRECTORY.exec(
    `DELETE FROM sessions; DELETE FROM ${tables.slice(1).join('; DELETE FROM ')}; DELETE FROM chapters`,
  );
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('starts a chapter and invites its lead: a hash in the directory, the link in the outbox, and nothing in the answer', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-11-22T12:00:00Z'));

  const answer = await start({ ...gamma, lead: ' Gamma.Lead@nucleate.test ' });

  expect([answer.status, await answer.text(), answer.headers.get('Set-Cookie')]).toEqual([
    201,
    '',
    null,
  ]);
  expect(await rows('chapters')).toMatchObject([{ slug: 'gamma', name: 'Gamma' }]);
  const [[invitation, ...others], [email]] = [await rows('invitations'), await rows('outbox')];
  expect(invitation).toMatchObject({
    email: gamma.lead,
    expires_at: Date.parse('2026-12-06T12:00:00Z'),
  });
  expect(others).toEqual([]);
  expect(email?.to).toBe(gamma.lead);
  expect(email?.link).toMatch(/^https:\/\/nucleate\.test\/sign-in#[0-9a-f]{64}$/);
  expect(JSON.stringify(invitation)).not.toContain(String(email?.link).split('#')[1]);
  // Nobody is a member of it yet, and the directory knows nobody new: the operator least of all.
  expect([await rows('memberships'), await rows('users')]).toEqual([[], []]);
});

it('takes the operator’s token, from a command and from no page, in the local app alone', async () => {
  const page = { ...operator, Origin: origin };
  const elsewhere = { ...operator, Origin: 'https://elsewhere.test' };
  const refused = [
    [{}, 401],
    [{ Authorization: 'Bearer wrong' }, 401],
    [seed, 401],
    [page, 403],
    [elsewhere, 403],
  ] as const;
  for (const [headers, status] of refused) {
    expect((await start(gamma, headers)).status, JSON.stringify(headers)).toBe(status);
  }
  for (const ENVIRONMENT of ['preview', 'production', undefined]) {
    const answer = await start(gamma, operator, { ...env, ENVIRONMENT } as Env);
    expect(answer.status, String(ENVIRONMENT)).toBe(404);
  }
  // Nothing limits guesses, so a token shorter than half a real one opens nothing.
  for (const OPERATOR_TOKEN of ['', 'a'.repeat(31)]) {
    const headers = { Authorization: `Bearer ${OPERATOR_TOKEN}` };
    expect((await start(gamma, headers, { ...env, OPERATOR_TOKEN })).status).toBe(404);
  }
  expect(await written()).toEqual([0, 0, 0, 0, 0]);
});

it('opens nothing else with the operator’s token: every other route answers it as it answers nobody', async () => {
  await start(gamma);
  const named = { ':chapter': 'gamma', ':slug': 'gamma', ':person': 'gamma.lead' };
  const others = worker.routes
    .filter(({ method, path }) => method !== 'ALL' && !path.startsWith('/api/operator'))
    .map(({ method, path }) => ({
      method,
      path: path.replace(/:\w+/, (name) => named[name as keyof typeof named]),
    }))
    .concat({ method: 'POST', path: '/mcp' });
  const asked = others.map(({ method, path }) => `${method} ${path}`);
  expect(asked).toEqual(
    expect.arrayContaining(['GET /api/c/gamma/me', 'GET /api/c/gamma/contents']),
  );

  // Asked as a page of the app would, so that each route's own check is what answers.
  for (const { method, path } of others) {
    const page = { Origin: origin };
    const withIt = await ask(path, { method, headers: { ...page, ...operator } });
    expect(withIt.status, `${method} ${path}`).toBe(
      (await ask(path, { method, headers: page })).status,
    );
    if (path.startsWith('/api/c/')) expect(withIt.status, path).toBe(401);
  }
});

it('says why it starts no chapter, and leaves nothing half-made', async () => {
  await start(gamma);
  const before = [await written(), await storesInUse()];

  const delta = { name: 'Delta', slug: 'delta', lead: 'delta.lead@nucleate.test' };
  for (const [asked, status, refused] of [
    [{ ...delta, slug: 'gamma' }, 409, 'taken'],
    [{ ...delta, slug: 'api' }, 400, 'reserved'],
    [{ ...delta, slug: 'Delta!' }, 400, 'slug'],
    [{ ...delta, name: ' ' }, 400, 'name'],
    [{ ...delta, lead: 'nobody' }, 400, 'lead'],
  ] as const) {
    const answer = await start(asked);
    expect([answer.status, await answer.json()], refused).toEqual([status, { refused }]);
  }
  expect((await start('gamma')).status).toBe(400);
  expect([await written(), await storesInUse()]).toEqual(before);
});

it('starts one chapter when two commands ask for one short name at once', async () => {
  const before = await storesInUse();
  const delta = { ...gamma, name: 'Delta', lead: 'delta.lead@nucleate.test' };

  const answers = await Promise.all([start(gamma), start(delta)]);

  expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
  expect(await written()).toEqual([1, 1, 1, 0, 0]);
  expect(await storesInUse()).toBe(before + 1);
});
