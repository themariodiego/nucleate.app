import { chapterContentsSchema, meSchema, sessionSchema } from '@nucleate/shared';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const seedToken = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(`https://nucleate.test${path}`, init), env);
const sessionRows = async () =>
  (await env.DIRECTORY.prepare('SELECT * FROM sessions').all()).results;

/** What a browser adds to a request that a page of the app itself makes. */
const ownPage = { Origin: 'https://nucleate.test' };

/** Signs a demo person in through the demo door, in a browser that is `signedInAs` somebody or nobody. `headers` is what it would send back. */
async function signIn(person: string, signedInAs: { Cookie?: string } = {}) {
  const headers = { ...ownPage, ...signedInAs };
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST', headers });
  expect(door.status).toBe(204);
  const [setCookie = ''] = door.headers.getSetCookie();
  const [pair = ''] = setCookie.split(';');
  return { setCookie, id: pair.replace('__Host-session=', ''), headers: { Cookie: pair } };
}

beforeEach(async () => {
  // A reset leaves the sessions of demo people alone, and the tests of a file share the directory.
  await env.DIRECTORY.exec('DELETE FROM sessions');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seedToken })).status).toBe(204);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('answers 401 without a session, and reaches no chapter’s store', async () => {
  const reached = vi.spyOn(env.CHAPTER, 'getByName');

  for (const path of [
    '/api/session',
    '/api/c/alpha/me',
    '/api/c/gamma/me',
    '/api/c/alpha/contents',
    '/api/c/alpha/playbooks',
    '/api/c/alpha/settings',
  ]) {
    expect((await ask(path)).status, path).toBe(401);
  }
  expect(reached).not.toHaveBeenCalled();
});

it('tells a signed-in member who they are in their chapter, from that chapter’s store alone', async () => {
  const { headers } = await signIn('alpha.member1');
  const reached = vi.spyOn(env.CHAPTER, 'getByName');

  const session = sessionSchema.parse(await (await ask('/api/session', { headers })).json());
  expect(session).toEqual({ chapters: [{ slug: 'alpha', name: 'Alpha' }] });
  expect(reached).not.toHaveBeenCalled();

  const me = meSchema.parse(await (await ask('/api/c/alpha/me', { headers })).json());
  expect(me).toMatchObject({
    chapter: { slug: 'alpha', name: 'Alpha' },
    member: { name: 'Alma Example', role: 'member' },
  });
  expect(reached.mock.calls).toEqual([['demo-alpha']]);
});

it.each(['alpha.lead', 'alpha.member1'])(
  'answers %s the same 404 for Beta as for a chapter that does not exist, and never reaches Beta’s store',
  async (person) => {
    const { headers } = await signIn(person);
    const reached = vi.spyOn(env.CHAPTER, 'getByName');

    const [beta, nowhere] = [
      await ask('/api/c/beta/me', { headers }),
      await ask('/api/c/gamma/me', { headers }),
    ];
    expect([beta.status, nowhere.status]).toEqual([404, 404]);
    expect(await beta.text()).toBe(await nowhere.text());
    expect(reached).not.toHaveBeenCalled();
  },
);

it('shows a member what their own chapter holds, and of another chapter nothing', async () => {
  const { headers } = await signIn('alpha.member1');
  const reached = vi.spyOn(env.CHAPTER, 'getByName');

  const own = await ask('/api/c/alpha/contents', { headers });
  const { playbooks, onboardingSteps, tasks } = chapterContentsSchema.parse(await own.json());
  // Three starter tasks, the chapter's open task, and its historical approval.
  expect([playbooks.length, onboardingSteps.length, tasks.length]).toEqual([2, 5, 5]);
  const [beta, nowhere] = [
    await ask('/api/c/beta/contents', { headers }),
    await ask('/api/c/gamma/contents', { headers }),
  ];
  expect([beta.status, await beta.text()]).toEqual([404, await nowhere.text()]);
  expect(reached.mock.calls).toEqual([['demo-alpha']]);
});

it('reads guide text and its own chapter’s owner without exposing profile fields', async () => {
  const { headers } = await signIn('alpha.member1');
  const response = await ask('/api/c/alpha/playbooks', { headers });
  expect(response.status).toBe(200);
  const guides = await response.json<{ id: string; owner: string | null; body: string }[]>();
  const meetup = guides.find(({ id }) => id === 'demo-alpha-meetup');
  expect(meetup?.body).toContain('projector');
  expect(meetup).toMatchObject({
    title: 'Prepare a meetup room',
    owner: 'Aksel Example',
    category: 'Events',
    reviewedAt: '2026-10-12T12:00:00.000Z',
  });
  expect(guides.find(({ id }) => id === 'demo-playbook-1')).toMatchObject({
    owner: null,
    category: 'Getting started',
    reviewedAt: null,
  });
  expect(JSON.stringify(guides)).not.toMatch(/@nucleate.test|beta/i);
});

it('keeps the session in a cookie that scripts cannot read, and stores only its hash', async () => {
  const { setCookie, id } = await signIn('alpha.lead');

  expect(setCookie).toMatch(
    /^__Host-session=[0-9a-f]{64}; Max-Age=2592000; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
  );
  const [stored] = await sessionRows();
  expect(JSON.stringify(stored)).not.toContain(id);
  // Neither what the directory holds nor a guess is a session.
  for (const forged of [String(stored?.id_hash), 'f'.repeat(64), '']) {
    const headers = { Cookie: `__Host-session=${forged}` };
    expect((await ask('/api/session', { headers })).status).toBe(401);
  }
});

it('refuses a cookie that cannot be a session without asking the directory', async () => {
  const asked = vi.spyOn(env.DIRECTORY, 'prepare');

  const notOurs = ['x', 'f'.repeat(63), 'f'.repeat(65), 'F'.repeat(64), 'g'.repeat(64)];
  for (const made of notOurs) {
    const refused = await ask('/api/session', { headers: { Cookie: `__Host-session=${made}` } });
    expect(refused.status, made).toBe(401);
    expect(refused.headers.get('Set-Cookie'), made).toMatch(/^__Host-session=; Max-Age=0; /);
    const background = await ask('/api/c/alpha/notifications/preferences', {
      headers: { ...headers, 'X-Expected-Member': 'member-demo-alpha-member1' },
    });
    expect(background.status, made).toBe(401);
    expect(background.headers.get('Set-Cookie'), made).toBeNull();
    const signedOut = await ask('/api/session', {
      method: 'DELETE',
      headers: { ...ownPage, Cookie: `__Host-session=${made}` },
    });
    expect(signedOut.status, made).toBe(204);
  }
  expect(asked).not.toHaveBeenCalled();
});

it('asks the directory once about a cookie that could be a session and is none, and deletes nothing', async () => {
  await signIn('alpha.lead');
  const asked = vi.spyOn(env.DIRECTORY, 'prepare');

  const headers = { Cookie: `__Host-session=${'f'.repeat(64)}` };
  expect((await ask('/api/session', { headers })).status).toBe(401);

  expect(asked.mock.calls.map(([statement]) => statement.split(' ', 1).join())).toEqual(['select']);
  expect(await sessionRows()).toHaveLength(1);
});

it('ends the session on sign-out, so that a copy of the cookie is worth nothing', async () => {
  const { headers } = await signIn('alpha.lead');

  const fromThePage = { ...ownPage, ...headers };
  const signedOut = await ask('/api/session', { method: 'DELETE', headers: fromThePage });
  expect(signedOut.status).toBe(204);
  expect(signedOut.headers.get('Set-Cookie')).toMatch(/^__Host-session=; Max-Age=0; /);
  expect((await ask('/api/session', { headers })).status).toBe(401);
  expect(await sessionRows()).toEqual([]);
  // Signing out twice, or without ever having signed in, is not an error.
  expect((await ask('/api/session', { method: 'DELETE', headers: ownPage })).status).toBe(204);
});

it.each(['retired', 'expired'] as const)(
  'a %s member-bound session response cannot clear the cookie from a later sign-in',
  async (ended) => {
    const old = await signIn('alpha.member1');
    const { member } = meSchema.parse(
      await (await ask('/api/c/alpha/me', { headers: old.headers })).json(),
    );
    const path = '/api/c/alpha/notifications/preferences';
    const expected = { 'X-Expected-Member': member.id };
    if (ended === 'retired') {
      expect(
        (await ask('/api/session', { method: 'DELETE', headers: { ...ownPage, ...old.headers } }))
          .status,
      ).toBe(204);
    } else {
      await env.DIRECTORY.prepare('UPDATE sessions SET expires_at = ?')
        .bind(Date.now() - 1)
        .run();
      expect(await sessionRows()).toHaveLength(1);
    }
    // Capture the genuine refusal before a new sign-in; its headers can arrive afterwards.
    const delayed = await ask(path, { headers: { ...old.headers, ...expected } });
    expect(delayed.status).toBe(401);
    expect(await sessionRows()).toEqual([]);
    const fresh = await signIn('alpha.member1');
    expect(delayed.headers.get('Set-Cookie')).toBeNull();
    expect((await ask(path, { headers: { ...fresh.headers, ...expected } })).status).toBe(200);
  },
);

it('takes nothing that changes something from anywhere but a page of the app itself, on any route', async () => {
  const { headers } = await signIn('alpha.lead');
  // Every route of the app's API that is not asked with GET, as the Worker itself lists them. Two
  // groups say for themselves who may ask: the demo routes, and the operator's, which takes a
  // command's token and refuses every page (demo/demo.test.ts, operator/operator.test.ts).
  const itsOwn = /^\/api\/(demo|operator)\//;
  const changing = worker.routes
    .filter(({ method, path }) => !['GET', 'ALL'].includes(method) && !itsOwn.test(path))
    .map(({ method, path }) => ({ method, path: path.replace(':chapter', 'alpha') }));
  expect(changing.map(({ method, path }) => `${method} ${path}`)).toEqual(
    expect.arrayContaining(['DELETE /api/session', 'POST /api/sign-in/links']),
  );
  // Sent with no origin, by another site, and by a neighbour of the app on its own site.
  for (const Origin of ['', 'https://elsewhere.test', 'https://link.nucleate.test']) {
    for (const { method, path } of changing) {
      const refused = await ask(path, {
        method,
        headers: { ...headers, ...(Origin && { Origin }) },
      });
      expect(refused.status, `${method} ${path} from ${Origin}`).toBe(403);
    }
  }
  // Nothing was done: the session that a sign-out would have ended is still good.
  expect((await ask('/api/session', { headers })).status).toBe(200);
});

it('ends the session a browser had when it signs in again, and forgets every session that ran out', async () => {
  const [before, elsewhere] = [await signIn('alpha.lead'), await signIn('alpha.lead')];
  // Beta's lead never comes back to be told that their thirty days are over.
  await signIn('beta.lead');
  const ranOut = 'UPDATE sessions SET expires_at = ? WHERE user_id = ?';
  await env.DIRECTORY.prepare(ranOut).bind(Date.now(), 'demo-beta.lead').run();

  const again = await signIn('alpha.member1', before.headers);

  const good = async ({ headers }: typeof before) =>
    (await ask('/api/session', { headers })).status;
  expect([await good(before), await good(elsewhere), await good(again)]).toEqual([401, 200, 200]);
  expect((await sessionRows()).map((session) => session.user_id).sort()).toEqual([
    'demo-alpha.lead',
    'demo-alpha.member1',
  ]);
});

it('refuses a session past its thirty days, and forgets it', async () => {
  const { headers } = await signIn('alpha.lead');
  await env.DIRECTORY.prepare('UPDATE sessions SET expires_at = ?').bind(Date.now()).run();

  const refused = await ask('/api/c/alpha/me', { headers });
  expect(refused.status).toBe(401);
  expect(refused.headers.get('Set-Cookie')).toMatch(/^__Host-session=; Max-Age=0; /);
  expect(await sessionRows()).toEqual([]);
});

it('reads the time from the server’s one clock: a session is good a moment before its thirty days are over, and gone a moment after', async () => {
  const { headers } = await signIn('alpha.lead');
  const signedInAt = Date.now();
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;
  const time = vi.spyOn(clock, 'now');

  time.mockReturnValue(new Date(signedInAt + 60_000));
  expect((await ask('/api/session', { headers })).status).toBe(200);
  // Not used for thirty days, less two minutes. Being used now gives it thirty more.
  time.mockReturnValue(new Date(signedInAt + thirtyDays - 120_000));
  expect((await ask('/api/session', { headers })).status).toBe(200);
  time.mockReturnValue(new Date(signedInAt + 2 * thirtyDays - 180_000));
  expect((await ask('/api/session', { headers })).status).toBe(200);
  // Then not used for thirty days and a minute.
  time.mockReturnValue(new Date(signedInAt + 3 * thirtyDays - 120_000));
  expect((await ask('/api/session', { headers })).status).toBe(401);
  expect(await sessionRows()).toEqual([]);
});

it('gives a session that is used thirty more days, at most once a day', async () => {
  const { headers } = await signIn('alpha.lead');
  const day = 24 * 60 * 60 * 1000;

  expect((await ask('/api/session', { headers })).headers.get('Set-Cookie')).toBeNull();

  await env.DIRECTORY.prepare('UPDATE sessions SET expires_at = ?')
    .bind(Date.now() + 10 * day)
    .run();
  const used = await ask('/api/session', { headers });
  expect(used.headers.get('Set-Cookie')).toContain(`${headers.Cookie}; Max-Age=2592000;`);
  const [renewed] = await sessionRows();
  expect(Number(renewed?.expires_at)).toBeGreaterThan(Date.now() + 29 * day);
});

it('a member-bound read leaves renewal to the next ordinary session check', async () => {
  const old = await signIn('alpha.member1');
  const { member } = meSchema.parse(
    await (await ask('/api/c/alpha/me', { headers: old.headers })).json(),
  );
  const day = 24 * 60 * 60 * 1000;
  const expiry = Date.now() + day;
  await env.DIRECTORY.prepare('UPDATE sessions SET expires_at = ?').bind(expiry).run();
  const delayed = await ask('/api/c/alpha/notifications/preferences', {
    headers: { ...old.headers, 'X-Expected-Member': member.id },
  });
  expect(delayed.status).toBe(200);
  expect((await sessionRows()).map((row) => row.expires_at)).toEqual([expiry]);
  const ordinary = await ask('/api/session', { headers: old.headers });
  expect(ordinary.headers.get('Set-Cookie')).toContain(`${old.headers.Cookie}; Max-Age=2592000;`);
  expect(Number((await sessionRows())[0]?.expires_at)).toBeGreaterThan(Date.now() + 29 * day);
  const fresh = await signIn('alpha.lead', old.headers);
  expect(delayed.headers.get('Set-Cookie')).toBeNull();
  expect((await ask('/api/session', { headers: fresh.headers })).status).toBe(200);
  expect((await ask('/api/session', { headers: old.headers })).status).toBe(401);
});

it('keeps a demo person signed in through a reset of the demo data', async () => {
  const { headers } = await signIn('beta.member3');

  expect((await ask('/api/demo/reset', { method: 'POST', headers: seedToken })).status).toBe(204);
  const me = meSchema.parse(await (await ask('/api/c/beta/me', { headers })).json());
  expect(me.member).toMatchObject({ name: 'Bo Sample', role: 'member' });
});

it('sends every answer of the API, a refusal too, with headers that keep it uncached and unframed', async () => {
  const { headers: signedIn } = await signIn('alpha.lead');
  const answers = [
    await ask('/api/health'),
    await ask('/api/session'),
    await ask('/api/session', { headers: signedIn }),
    await ask('/api/no-such-route'),
    await ask('/api/demo/reset', { method: 'POST' }),
  ];

  expect(answers.map(({ status }) => status)).toEqual([200, 401, 200, 404, 401]);
  for (const { headers, url } of answers) {
    expect(headers.get('Cache-Control'), url).toBe('no-store');
    expect(headers.get('X-Content-Type-Options'), url).toBe('nosniff');
    expect(headers.get('Content-Security-Policy'), url).toContain("default-src 'none'");
    expect(headers.get('Strict-Transport-Security'), url).toBe('max-age=31536000');
    // The tests run the build the local app and the preview get: no search engine keeps it.
    expect(headers.get('X-Robots-Tag'), url).toContain('noindex');
  }
});
