import {
  chapterRefusalSchema,
  invitationOpenedSchema,
  meSchema,
  sessionSchema,
} from '@nucleate/shared';
import { listDurableObjectIds, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const operator = { Authorization: `Bearer ${env.OPERATOR_TOKEN}` };
const seed = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const gamma = { name: 'Gamma', slug: 'gamma', country: 'DK', lead: 'gamma.lead@nucleate.test' };

const ask = (path: string, init: RequestInit = {}, where: Env = env) =>
  worker.fetch(new Request(origin + path, init), where);
/** Asks as the command does: with the operator's token, and from no page. */
const start = (chapter: unknown, headers: Record<string, string> = operator, where?: Env) =>
  ask('/api/operator/chapters', { method: 'POST', headers, body: JSON.stringify(chapter) }, where);
const rows = async (table: string) =>
  (await env.DIRECTORY.prepare(`SELECT * FROM ${table}`).all()).results;
const tables = ['chapters', 'invitations', 'outbox', 'memberships', 'users'];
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

  const answer = await start({ ...gamma, lead: ' Gamma.Lead@nucleate.test ', id: 'demo-alpha' });

  expect([answer.status, await answer.text(), answer.headers.get('Set-Cookie')]).toEqual([
    201,
    '',
    null,
  ]);
  // The chapter's id is the server's own, at random, whatever the request names.
  const [chapter, ...more] = await rows('chapters');
  expect([chapter, more]).toMatchObject([{ slug: 'gamma', name: 'Gamma' }, []]);
  expect(chapter?.id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  const [[invitation, ...others], [email]] = [await rows('invitations'), await rows('outbox')];
  expect(invitation).toMatchObject({
    email: gamma.lead,
    expires_at: Date.parse('2026-12-06T12:00:00Z'),
  });
  expect(others).toEqual([]);
  // The directory's row names the invitation as the chapter's store does.
  const store = env.CHAPTER.get(env.CHAPTER.idFromName(String(chapter?.id)));
  const inStore = await runInDurableObject(store, (_, { storage }) =>
    storage.sql.exec('SELECT id FROM invitations').toArray(),
  );
  expect(inStore).toEqual([{ id: invitation?.invitation_id }]);
  expect(email?.to).toBe(gamma.lead);
  expect(email?.link).toMatch(/^https:\/\/nucleate\.test\/invitation#[0-9a-f]{64}$/);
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
  const named = vi.spyOn(env.CHAPTER, 'getByName');

  const delta = { ...gamma, name: 'Delta', slug: 'delta', lead: 'delta.lead@nucleate.test' };
  for (const [asked, status, refused] of [
    [{ ...delta, slug: 'gamma' }, 409, 'taken'],
    [{ ...delta, slug: 'api' }, 400, 'reserved'],
    [{ ...delta, slug: 'Delta!' }, 400, 'slug'],
    [{ ...delta, name: ' ' }, 400, 'name'],
    [{ ...delta, name: 'Del\nta' }, 400, 'name'],
    [{ ...delta, lead: 'nobody' }, 400, 'lead'],
    // The demo data's names stay the demo data's, loaded or not: a reset must be able to write them.
    [{ ...delta, slug: 'alpha' }, 400, 'demo'],
    [{ ...delta, lead: 'Alpha.Lead@nucleate.test' }, 400, 'demo'],
  ] as const) {
    const answer = await start(asked);
    const said = chapterRefusalSchema.parse(await answer.json());
    expect([answer.status, said], refused).toEqual([status, { refused }]);
  }
  expect((await start('gamma')).status).toBe(400);
  // Only the short name that was taken got as far as a store: the others were refused before one was named.
  expect(named).toHaveBeenCalledTimes(1);
  expect([await written(), await storesInUse()]).toEqual(before);
});

it('starts every chapter when twelve commands ask at once, each for a short name of its own', async () => {
  // The suite starts chapters from parallel workers; none is refused for another's being started.
  const before = await storesInUse();
  const asked = Array.from({ length: 12 }, (_, at) => ({
    name: `Chapter ${at}`,
    slug: `chapter-${at}`,
    country: 'DK',
    lead: `lead.${at}@nucleate.test`,
  }));
  const answers = await Promise.all(asked.map(async (chapter) => start(chapter)));
  expect(answers.map(({ status }) => status)).toEqual(Array<number>(12).fill(201));
  expect((await rows('chapters')).map(({ slug }) => slug).sort()).toEqual(
    asked.map(({ slug }) => slug).sort(),
  );
  expect(await written()).toEqual([12, 12, 12, 0, 0]);
  expect(await storesInUse()).toBe(before + 12);
});

it('starts one chapter when two commands ask for one short name at once', async () => {
  const before = await storesInUse();
  const delta = { ...gamma, name: 'Delta', lead: 'delta.lead@nucleate.test' };

  const answers = await Promise.all([start(gamma), start(delta)]);

  expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
  expect(await written()).toEqual([1, 1, 1, 0, 0]);
  expect(await storesInUse()).toBe(before + 1);
});

/** Starts Gamma, and answers with the way its lead opens the invitation: the status, what was said, and what the browser then sends. */
async function invited(chapter = gamma) {
  expect((await start(chapter)).status).toBe(201);
  const [email] = await rows(`outbox WHERE "to" = '${chapter.lead}' ORDER BY rowid DESC`);
  const body = JSON.stringify({ token: String(email?.link).split('#')[1] });
  return async () => {
    const page = { method: 'POST', headers: { Origin: origin }, body };
    // An invitation's link is not a sign-in link: the route that opens those knows nothing of it.
    expect((await ask('/api/sign-in', page)).status).toBe(404);
    const opened = await ask('/api/invitation', page);
    const [cookie = ''] = (opened.headers.get('Set-Cookie') ?? '').split(';');
    const said = opened.ok ? invitationOpenedSchema.parse(await opened.json()) : undefined;
    return { status: opened.status, said, headers: { Cookie: cookie } };
  };
}
const statuses = (paths: string[], headers: Record<string, string>) =>
  Promise.all(paths.map(async (path) => (await ask(path, { headers })).status));

it('makes the lead a member when they open the invitation, once, and nobody else', async () => {
  const open = await invited();
  const { status, said, headers } = await open();

  expect([status, said]).toEqual([
    200,
    { chapter: { slug: 'gamma', name: 'Gamma' }, signedIn: true },
  ]);
  const session = sessionSchema.parse(await (await ask('/api/session', { headers })).json());
  expect(session.chapters).toEqual([{ slug: 'gamma', name: 'Gamma' }]);
  const me = meSchema.parse(await (await ask('/api/c/gamma/me', { headers })).json());
  // She has no name until she says it (story 2.4): the invitation's email is hers.
  expect(me.member).toMatchObject({ name: '', email: gamma.lead, role: 'lead' });
  expect(await statuses(['/api/c/gamma/contents'], headers)).toEqual([200]);
  // The chapter's one member is the person the invitation was sent to, and the invitation is spent.
  expect(await rows('memberships JOIN users ON id = user_id')).toMatchObject([
    { email: gamma.lead },
  ]);
  expect([await rows('invitations'), (await open()).status]).toEqual([[], 404]);
});

it('reaches the invited chapter’s store and no other, and finishes an opening that stopped half-way', async () => {
  const open = await invited();
  const [chapter] = await rows('chapters');
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  // A first try that got as far as the store: the person is in the directory and has joined, and
  // the invitation is not spent. Each step can be made again, so the link still works.
  await env.DIRECTORY.exec(`INSERT INTO users VALUES ('user-lead', '${gamma.lead}', 0)`);
  const store = env.CHAPTER.get(env.CHAPTER.idFromName(String(chapter?.id)));
  const [{ invitation_id: invitationId } = {}] = await rows('invitations');
  const half = { userId: 'user-lead', email: gamma.lead, invitationId: String(invitationId) };
  expect(await store.join(half, new Date())).toBe(true);

  const { status, said, headers } = await open();

  expect([status, reached.mock.calls]).toEqual([200, [[chapter?.id]]]);
  expect(await rows('memberships')).toMatchObject([{ user_id: 'user-lead' }]);
  // The directory knew the person by then, so the second try signs nobody in (question Q52):
  // she is a member, and signs in with a link to her email.
  expect([said?.signedIn, headers.Cookie, await rows('sessions')]).toEqual([false, '', []]);
  const members = await runInDurableObject(store, (_, { storage }) =>
    storage.sql.exec('SELECT user_id FROM members').toArray(),
  );
  expect([await rows('invitations'), members]).toEqual([[], [{ user_id: 'user-lead' }]]);
});

it('opens an invitation for fourteen days, and once when two open it at once', async () => {
  const sent = Date.parse('2026-11-22T12:00:00Z');
  const now = vi.spyOn(clock, 'now').mockReturnValue(new Date(sent));
  const open = await invited();

  now.mockReturnValue(new Date(sent + 14 * 24 * 60 * 60_000));
  expect((await open()).status).toBe(404);
  expect(await written()).toEqual([1, 1, 1, 0, 0]);

  now.mockReturnValue(new Date(sent + 14 * 24 * 60 * 60_000 - 1));
  const both = await Promise.all([open(), open()]);
  expect(both.map(({ status }) => status).sort()).toEqual([200, 404]);
  expect(await written()).toEqual([1, 0, 1, 1, 1]);
});

it('keeps each chapter closed to the other’s people, and a person the directory knows keeps their id', async () => {
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
  const open = await invited();
  const door = await ask('/api/demo/session/alpha.lead', {
    method: 'POST',
    headers: { Origin: origin },
  });
  const [asta = ''] = (door.headers.get('Set-Cookie') ?? '').split(';');

  // Before and after the lead has joined, Gamma is to Alpha's lead a chapter that does not exist.
  const ofGamma = ['/api/c/gamma/me', '/api/c/gamma/contents', '/api/c/nowhere/me'];
  expect(await statuses(ofGamma, { Cookie: asta })).toEqual([404, 404, 404]);
  const lead = await open();
  expect(await statuses(ofGamma, { Cookie: asta })).toEqual([404, 404, 404]);

  // Gamma's lead is then invited to lead Delta. The directory knows her already, so the invitation
  // makes her a member and signs nobody in: a link that lies in a mailbox for fourteen days opens
  // no chapter but the one that sent it (question Q52). Her own session reaches both, and no third.
  const second = await (await invited({ ...gamma, name: 'Delta', slug: 'delta' }))();
  expect([second.status, second.said, second.headers.Cookie]).toEqual([
    200,
    { chapter: { slug: 'delta', name: 'Delta' }, signedIn: false },
    '',
  ]);
  const theirs = ['/api/c/gamma/me', '/api/c/delta/me', '/api/c/alpha/me'];
  expect(await statuses(theirs, lead.headers)).toEqual([200, 200, 404]);
  expect(await rows(`users WHERE email = '${gamma.lead}'`)).toHaveLength(1);
});

it('starts a chapter in the currency of its home country, for its lead and for whoever proposes an event', async () => {
  const { headers } = await (await invited({ ...gamma, country: ' se ' }))();
  const told = async (path: string) => (await ask(`/api/c/gamma/${path}`, { headers })).json();

  // The lead finds it in the settings before anybody has set one, and the limit for a second
  // lead's approval unset, as in every chapter (answer A50). Nobody is listed as having chosen it.
  expect(await told('settings')).toMatchObject({
    settings: { name: 'Gamma', currency: 'SEK', budgetLimitMinor: null },
    history: [],
  });
  expect(await told('proposals')).toMatchObject({ currency: 'SEK', proposals: [] });
  // A chapter at home in Denmark starts in kroner, as every chapter did. One at home where the
  // currency is newer than this platform lists starts in it all the same: Zimbabwe's, of 2024.
  for (const [slug, country, currency] of [
    ['delta', 'DK', 'DKK'],
    ['epsilon', 'ZW', 'ZWG'],
  ] as const) {
    const lead = `${slug}.lead@nucleate.test`;
    const theirs = await (await invited({ ...gamma, slug, country, lead }))();
    const kept = await ask(`/api/c/${slug}/settings`, { headers: theirs.headers });
    expect(await kept.json(), country).toMatchObject({ settings: { currency }, history: [] });
  }
});

it('lets the lead of a chapter whose home currency this platform does not list set a limit in it, and whoever proposes an event estimate in it', async () => {
  // Zimbabwe's currency again: no lead may choose it, and the chapter that started in it works
  // in it all the same.
  const opened = await (await invited({ ...gamma, country: 'ZW' }))();
  const headers = { ...opened.headers, Origin: origin, 'Content-Type': 'application/json' };
  const at = '/api/c/gamma';
  const send = (path: string, method: string, body: unknown) =>
    ask(at + path, { method, headers, body: JSON.stringify(body) });
  const { member } = meSchema.parse(await (await ask(`${at}/me`, { headers })).json());

  const limit = { budgetLimitMinor: 20000, expectedBudgetCurrency: 'ZWG' };
  const inZwg = expect.stringMatching(/^ZWG\s200\.00$/) as string;
  const set = await send('/settings', 'PATCH', { ...limit, expectedMember: member.id });
  expect([set.status, await set.json()]).toMatchObject([
    200,
    {
      settings: { currency: 'ZWG', budgetLimitMinor: 20000 },
      // The history says the amount as its lead will read it, in the chapter's own currency.
      history: [{ setting: 'budgetLimitMinor', from: null, to: inZwg }],
    },
  ]);

  const proposal = {
    id: crypto.randomUUID(),
    expectedMember: member.id,
    title: 'Open lab evening',
    goal: 'Show the lab to new volunteers.',
    audience: 'New volunteers',
    roughDate: '2028-04-15',
    needs: 'A meeting room',
    budgetMinor: 12550,
    currency: 'ZWG',
  };
  expect((await send('/proposals', 'POST', proposal)).status).toBe(204);
  const kept = await ask(`${at}/proposals/${proposal.id}`, { headers });
  expect(await kept.json()).toMatchObject({ budgetMinor: 12550, currency: 'ZWG' });
  // An estimate in another currency is not this chapter's, as in every chapter.
  const inKroner = { ...proposal, id: crypto.randomUUID(), currency: 'DKK' };
  expect((await send('/proposals', 'POST', inKroner)).status).toBe(409);
});

it('starts no chapter whose home country is not said, or is no country with a currency', async () => {
  const named = vi.spyOn(env.CHAPTER, 'getByName');
  const nowhere = { name: gamma.name, slug: gamma.slug, lead: gamma.lead };
  // Antarctica has no currency, and ZZ is no country: two letters are not enough.
  const said = ['', 'Denmark', 'DNK', 'ZZ', 'AQ', 45, null].map((country) => ({
    ...gamma,
    country,
  }));
  // A wrong country is said before a wrong lead: the first of the four that is wrong.
  const twice = { ...gamma, country: 'ZZ', lead: 'nobody' };
  for (const asked of [nowhere, ...said, twice]) {
    const answer = await start(asked);
    expect([answer.status, await answer.json()], JSON.stringify(asked)).toEqual([
      400,
      { refused: 'country' },
    ]);
  }
  // Refused before any store was named: nothing is written, and nothing is in a chapter's store.
  expect([named.mock.calls, await written()]).toEqual([[], [0, 0, 0, 0, 0]]);
});
