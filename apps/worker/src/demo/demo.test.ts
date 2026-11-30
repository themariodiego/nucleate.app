import { chapterListSchema, demoPeopleSchema, rosterSchema } from '@nucleate/shared';
import { runInDurableObject } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { afterEach, expect, it, vi } from 'vitest';
import worker from '../index';
import { demoChapters } from './demo-data';

const seedToken = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const origin = 'https://nucleate.test';
/** What a browser sends with a request that a page of the app itself made. */
const ownPage = { Origin: origin };
const address = (path: string) => `${origin}/api/demo${path}`;
const demo = (path: string, init?: RequestInit) => exports.default.fetch(address(path), init);
const rosterOf = (slug: string, init: RequestInit = { headers: seedToken }) =>
  demo(`/chapters/${slug}/roster`, init);

/** Resets the demo data, then reads the chapters from the directory and each roster on its own. */
async function resetAndReadRosters() {
  const reset = await demo('/reset', { method: 'POST', headers: seedToken });
  expect(reset.status).toBe(204);
  const chapters = chapterListSchema.parse(
    await (await demo('/chapters', { headers: seedToken })).json(),
  );
  return Promise.all(
    chapters.map(async ({ slug }) => rosterSchema.parse(await (await rosterOf(slug)).json())),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

it('loads Alpha and Beta, each with a lead, a coordinator and three members', async () => {
  const rosters = await resetAndReadRosters();

  expect(rosters.map((chapter) => chapter.name)).toEqual(['Alpha', 'Beta']);
  for (const chapter of rosters) {
    const roles = chapter.members.map((member) => member.role).sort();
    expect(roles).toEqual(['coordinator', 'lead', 'member', 'member', 'member']);
  }
});

it('keeps each chapter’s people in that chapter’s store', async () => {
  const [alpha, beta] = await resetAndReadRosters();

  expect(alpha?.members.every((member) => member.name.endsWith(' Example'))).toBe(true);
  expect(beta?.members.every((member) => member.name.endsWith(' Sample'))).toBe(true);
});

it('answers a roster request for one chapter with nothing of the other', async () => {
  await resetAndReadRosters();
  const [alpha, beta] = demoChapters;
  if (!alpha || !beta) throw new Error('The demo data has no Alpha or no Beta.');

  for (const [asked, other] of [
    [alpha, beta],
    [beta, alpha],
  ] as const) {
    const answer = await (await rosterOf(asked.slug)).text();

    for (const person of asked.people) expect(answer).toContain(person.name);
    for (const person of other.people) expect(answer).not.toContain(person.name);
    expect(answer).not.toContain(other.name);
    expect(answer).not.toContain(other.slug);
  }
});

it('reaches one chapter’s store for a roster request, and none to list the chapters', async () => {
  await resetAndReadRosters();
  const reached = vi.spyOn(env.CHAPTER, 'getByName');

  await worker.fetch(new Request(address('/chapters'), { headers: seedToken }), env);
  expect(reached).not.toHaveBeenCalled();

  await worker.fetch(new Request(address('/chapters/alpha/roster'), { headers: seedToken }), env);
  expect(reached.mock.calls).toEqual([['demo-alpha']]);
});

it('knows no roster for a chapter that is not in the directory', async () => {
  await resetAndReadRosters();
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  const request = new Request(address('/chapters/gamma/roster'), { headers: seedToken });

  expect((await worker.fetch(request, env)).status).toBe(404);
  expect(reached).not.toHaveBeenCalled();
});

it('gives the same demo data when it is reset twice', async () => {
  const first = await resetAndReadRosters();

  expect(await resetAndReadRosters()).toEqual(first);
});

it('keeps every member’s id through a reset, so that nothing a running test holds goes stale', async () => {
  const ids = async () => {
    await resetAndReadRosters();
    return (await env.CHAPTER.getByName('demo-alpha').listMembers()).map((member) => member.id);
  };

  expect(await ids()).toEqual(await ids());
});

it('keeps the ids of what a demo chapter starts with through a reset', async () => {
  const ids = async () => {
    await resetAndReadRosters();
    const everyId =
      'SELECT id FROM playbooks UNION SELECT id FROM onboarding_steps UNION SELECT id FROM tasks UNION SELECT id FROM templates';
    return runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) =>
      storage.sql.exec(everyId).toArray(),
    );
  };
  const first = await ids();

  // A playbook, five steps, three tasks and three templates, as every chapter starts, and the demo
  // chapter's event playbook and open and finished tasks.
  expect(first).toHaveLength(15);
  expect(await ids()).toEqual(first);
});

it('signs in demo people only, and nobody before the demo data is loaded', async () => {
  const door = (person: string) => demo(`/session/${person}`, { method: 'POST', headers: ownPage });
  await resetAndReadRosters();

  for (const person of ['alpha.nobody', 'gamma.lead', 'demo-alpha.lead', '%25']) {
    expect((await door(person)).status, person).toBe(404);
  }
  await env.DIRECTORY.exec('DELETE FROM memberships; DELETE FROM users');
  expect((await door('alpha.lead')).status).toBe(404);
  const { results } = await env.DIRECTORY.prepare('SELECT * FROM sessions').all();
  expect(results).toEqual([]);
});

it('holds only invented people on a reserved test domain', async () => {
  await resetAndReadRosters();
  const { results } = await env.DIRECTORY.prepare('SELECT email FROM users').all<{
    email: string;
  }>();

  expect(results).toHaveLength(10);
  for (const { email } of results) expect(email).toMatch(/^(alpha|beta)\.\w+@nucleate\.test$/);
});

it('opens the demo door to a page of the app itself, with no token, and to no other site', async () => {
  await resetAndReadRosters();
  const door = (headers: HeadersInit) => demo('/session/alpha.lead', { method: 'POST', headers });

  const opened = await door(ownPage);
  expect(opened.status).toBe(204);
  expect(opened.headers.get('Set-Cookie')).toContain('__Host-session=');
  for (const elsewhere of [{}, { Origin: 'https://elsewhere.example' }, { Origin: 'null' }]) {
    const refused = await door({ ...seedToken, ...elsewhere });
    expect(refused.status, JSON.stringify(elsewhere)).toBe(403);
    expect(refused.headers.get('Set-Cookie')).toBeNull();
  }
});

it('names the people the demo door opens for from the demo data alone', async () => {
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  const asked = vi.spyOn(env.DIRECTORY, 'prepare');

  const chapters = demoPeopleSchema.parse(await (await demo('/people')).json());

  expect(chapters.map(({ name, people }) => [name, people.length])).toEqual([
    ['Alpha', 5],
    ['Beta', 5],
  ]);
  expect(chapters[0]?.people[0]).toEqual({
    person: 'alpha.lead',
    name: 'Asta Example',
    role: 'lead',
  });
  expect(reached).not.toHaveBeenCalled();
  expect(asked).not.toHaveBeenCalled();
});

it.each([undefined, { Authorization: 'Bearer wrong' }])(
  'refuses a caller without the seed token what can change or list the data',
  async (headers) => {
    const init = headers ? { headers } : {};
    expect((await demo('/chapters', init)).status).toBe(401);
    expect((await rosterOf('alpha', init)).status).toBe(401);
    expect((await demo('/reset', { method: 'POST', ...init })).status).toBe(401);
  },
);

/** Every demo route, asked as its rightful caller would ask it. */
const everyRoute = () => [
  new Request(address('/chapters'), { headers: seedToken }),
  new Request(address('/chapters/alpha/roster'), { headers: seedToken }),
  new Request(address('/reset'), { method: 'POST', headers: seedToken }),
  new Request(address('/people')),
  new Request(address('/session/alpha.lead'), { method: 'POST', headers: ownPage }),
  new Request(address('/code'), { method: 'POST', headers: ownPage }),
  new Request(address('/inbox')),
  new Request(address('/outbox?to=alpha.lead@nucleate.test'), { headers: seedToken }),
  new Request(address('/minutes-pass'), {
    method: 'POST',
    headers: seedToken,
    body: JSON.stringify({ email: 'alpha.lead@nucleate.test', minutes: 1 }),
  }),
];
const statuses = async (running: Env) =>
  Promise.all(everyRoute().map(async (request) => (await worker.fetch(request, running)).status));
/** The tests' environment with another name, or with none, as a build for no environment has it. */
function named(environment: string | undefined): Env {
  const running = { ...env };
  if (environment === undefined) delete running.ENVIRONMENT;
  else running.ENVIRONMENT = environment;
  return running;
}

it.each(['production', 'staging', '', undefined])(
  'does not exist where the environment is %j',
  async (environment) => {
    const answers = await statuses(named(environment));
    expect(answers).toEqual(answers.map(() => 404));
    expect(answers).toHaveLength(9);
  },
);

it('resets on the preview, has no route there that reads for the seed token or lets time pass, and names nobody, signs nobody in and shows no email to who has not typed the code', async () => {
  // The local runtime has no jurisdictions, so the EU's stores are stood in for by its own.
  const CHAPTER = { jurisdiction: () => env.CHAPTER } as unknown as Env['CHAPTER'];

  // The door's code has tests of its own: door-code.test.ts.
  expect(await statuses({ ...named('preview'), CHAPTER })).toEqual([
    ...[404, 404, 204, 401, 401, 401],
    ...[401, 404, 404],
  ]);
  // In the local app every one of them answers its rightful caller; the code's route has no code to take.
  expect(await statuses(env)).toEqual([200, 200, 204, 200, 204, 401, 200, 200, 204]);
});

/**
 * Signs a browser in through the demo door of a running app, resets its data, and asks whether the
 * browser is still signed in. Where the app has a code for its door, the browser types it first.
 */
async function signedInAfterAReset(running: Env) {
  const ask = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`${origin}${path}`, init), running);
  const reset = () => ask('/api/demo/reset', { method: 'POST', headers: seedToken });
  await reset();
  const code = { method: 'POST', headers: ownPage, body: JSON.stringify(running.DEMO_CODE) };
  const typed = running.DEMO_CODE ? await ask('/api/demo/code', code) : undefined;
  const [proof = ''] = (typed?.headers.get('Set-Cookie') ?? '').split(';');
  const opened = await ask('/api/demo/session/alpha.lead', {
    method: 'POST',
    headers: { ...ownPage, Cookie: proof },
  });
  const [cookie = ''] = (opened.headers.get('Set-Cookie') ?? '').split(';');
  expect((await ask('/api/session', { headers: { Cookie: cookie } })).status).toBe(200);
  await reset();
  const { results } = await env.DIRECTORY.prepare('SELECT * FROM sessions').all();
  return {
    status: (await ask('/api/session', { headers: { Cookie: cookie } })).status,
    sessions: results.length,
  };
}

it('ends every session when the preview is reset: nobody who went in before a deploy is still in after it', async () => {
  // The demo door makes a session for whoever asks, so on the preview they do not pile up
  // beyond one deploy. The local runtime has no jurisdictions: its own stores stand in.
  const CHAPTER = { jurisdiction: () => env.CHAPTER } as unknown as Env['CHAPTER'];

  const preview = { ...named('preview'), CHAPTER, DEMO_CODE: 'k7mq-x2vd-9hpn' };
  expect(await signedInAfterAReset(preview)).toEqual({ status: 401, sessions: 0 });
});

it('keeps a demo person signed in through a reset of the local app, which the tests share', async () => {
  expect(await signedInAfterAReset(env)).toMatchObject({ status: 200 });
});

it.each(['', 'short', 'a'.repeat(31)])(
  'opens nothing that asks for the seed token while the token is %j',
  async (SEED_TOKEN) => {
    const headers = { Authorization: `Bearer ${SEED_TOKEN}` };
    for (const [path, method] of [
      ['/chapters', 'GET'],
      ['/chapters/alpha/roster', 'GET'],
      ['/reset', 'POST'],
    ] as const) {
      const request = new Request(address(path), { method, headers });
      expect((await worker.fetch(request, { ...env, SEED_TOKEN })).status, path).toBe(404);
    }
  },
);

it('resets the demo chapters alone in the local app, whose tests share one directory, and the whole directory anywhere else', async () => {
  await resetAndReadRosters();
  await env.DIRECTORY.exec(
    // An invitation that a lead of Alpha sent goes with a reset, like everything of a demo chapter.
    `INSERT INTO invitations VALUES ('${'c'.repeat(64)}', 'invited@nucleate.test', 'demo-alpha', 0, 0, 'in-alpha'); ` +
      `INSERT INTO chapters VALUES ('gamma-id', 'gamma', 'Gamma', 0); ` +
      `INSERT INTO users VALUES ('gamma-lead', 'gamma.lead@nucleate.test', 0); ` +
      `INSERT INTO memberships VALUES ('gamma-lead', 'gamma-id', 0); ` +
      `INSERT INTO invitations VALUES ('${'b'.repeat(64)}', 'gamma.member@nucleate.test', 'gamma-id', 0, 0, 'in-gamma'); ` +
      `INSERT INTO sessions VALUES ('${'a'.repeat(64)}', 'gamma-lead', 0, 0)`,
  );
  const ofGamma = async () => {
    const count = (table: string, where: string) =>
      env.DIRECTORY.prepare(`SELECT count(*) AS rows FROM ${table} WHERE ${where}`).first('rows');
    const chapter = `chapter_id = 'gamma-id'`;
    return Promise.all([
      count('chapters', `id = 'gamma-id'`),
      count('memberships', chapter),
      count('invitations', chapter),
      count('sessions', `user_id = 'gamma-lead'`),
      count('invitations', `chapter_id = 'demo-alpha'`),
    ]);
  };
  const reached = vi.spyOn(env.CHAPTER, 'getByName');

  expect((await resetAndReadRosters()).map(({ name }) => name)).toEqual(['Alpha', 'Beta']);
  expect((await rosterOf('gamma')).status).toBe(404);
  expect(reached.mock.calls.flat()).not.toContain('gamma-id');
  expect(await ofGamma()).toEqual([1, 1, 1, 1, 0]);

  // The preview holds the demo chapters and nothing else, and its reset is what makes that so.
  const CHAPTER = { jurisdiction: () => env.CHAPTER } as unknown as Env['CHAPTER'];
  const reset = new Request(address('/reset'), { method: 'POST', headers: seedToken });
  expect((await worker.fetch(reset, { ...named('preview'), CHAPTER })).status).toBe(204);
  expect(await ofGamma()).toEqual([0, 0, 0, 0, 0]);
});
