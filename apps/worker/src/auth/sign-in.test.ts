import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const seedToken = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const reset = { method: 'POST', headers: seedToken };
const preview = { ...env, ENVIRONMENT: 'preview' };
const [invited, stranger] = ['alpha.member1@nucleate.test', 'nobody@nucleate.test'];
type Asked = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

/** Asks as a page of the app does, and waits for what the Worker does after it has answered. */
async function ask(path: string, { headers, ...init }: Asked = {}, where = env) {
  const after = createExecutionContext();
  const origin = 'https://nucleate.test';
  const asked = new Request(origin + path, { ...init, headers: { Origin: origin, ...headers } });
  const answer = await worker.fetch(asked, where, after);
  await waitOnExecutionContext(after);
  return answer;
}
const post = (path: string, body: unknown, where?: typeof env) =>
  ask(path, { method: 'POST', body: JSON.stringify(body) }, where);
const askForALink = (email: unknown, where?: typeof env) =>
  post('/api/sign-in/links', { email }, where);
const open = (token: unknown, where?: typeof env) => post('/api/sign-in', { token }, where);
const rows = async (table: 'login_tokens' | 'outbox' | 'sessions') =>
  (await env.DIRECTORY.prepare(`SELECT * FROM ${table} ORDER BY created_at`).all()).results;
const tokenOf = (email?: Record<string, unknown>) => String(email?.link).split('#')[1];
/** The token of the link that the outbox got last. */
const lastToken = async () => tokenOf((await rows('outbox')).at(-1));

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions; DELETE FROM login_tokens; DELETE FROM outbox');
  expect((await ask('/api/demo/reset', reset)).status).toBe(204);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('answers an invited email and a stranger’s alike, and writes a link for the invited one only', async () => {
  const toStranger = await askForALink(stranger);
  const toInvited = await askForALink(` ${invited.toUpperCase()} `);

  const said = async (to: Response) => [to.status, await to.text(), [...to.headers]];
  expect(await said(toInvited)).toEqual(await said(toStranger));
  expect(toStranger.status).toBe(204);
  const [email, ...others] = await rows('outbox');
  expect([email?.to, others]).toEqual([invited, []]);
  expect(email?.link).toMatch(/^https:\/\/nucleate\.test\/sign-in#[0-9a-f]{64}$/);
  // What opens the link is kept as a hash. The token itself is in the link, which the outbox
  // holds whole: that is how a test reads it, and why only the local app and the preview, where
  // the outbox is the demo inbox behind the door's code, have one.
  const kept = await rows('login_tokens');
  expect(kept).toHaveLength(1);
  expect(JSON.stringify(kept)).not.toContain(tokenOf(email));
});

it('opens a link once, also after a reset of the demo data: the person is signed in, and the link then answers as one never made', async () => {
  await askForALink(invited);
  const token = await lastToken();
  expect((await ask('/api/demo/reset', reset)).status).toBe(204);

  const opened = await open(token);
  const [cookie = ''] = opened.headers.getSetCookie().map((set) => set.split(';')[0]);
  const session = await ask('/api/session', { headers: { Cookie: cookie } });
  expect(await session.json()).toEqual({ chapters: [{ slug: 'alpha', name: 'Alpha' }] });

  const [again, neverMade] = [await open(token), await open('f'.repeat(64))];
  expect([again.status, await again.text()]).toEqual([404, await neverMade.text()]);
  expect(again.headers.get('Set-Cookie')).toBeNull();
  expect(await rows('sessions')).toHaveLength(1);
});

it('opens a link a moment before its fifteen minutes are over and not a moment after, and forgets what ran out', async () => {
  const time = vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-11-22T09:00:00Z'));
  const pass = (ms: number) => time.mockReturnValue(new Date(clock.now().getTime() + ms));

  await askForALink(invited);
  pass(15 * 60_000 - 1);
  expect((await open(await lastToken())).status).toBe(204);

  await askForALink(invited);
  pass(15 * 60_000);
  expect((await open(await lastToken())).status).toBe(404);
  // The next link that is asked for takes with it those that ran out, and their emails.
  await askForALink('beta.lead@nucleate.test');
  expect((await rows('outbox')).map(({ to }) => to)).toEqual(['beta.lead@nucleate.test']);
  expect(await rows('login_tokens')).toHaveLength(1);
});

it('takes nothing that is not an email or not a token, and writes nothing for it', async () => {
  const notEmails = [undefined, '', 'alpha.member1', 5, `${'a'.repeat(250)}@nucleate.test`];
  for (const email of notEmails) expect((await askForALink(email)).status).toBe(400);
  expect((await ask('/api/sign-in/links', { method: 'POST', body: 'no JSON' })).status).toBe(400);
  const notTokens = [undefined, '', 'f'.repeat(63), 'F'.repeat(64), 5];
  for (const token of notTokens) expect((await open(token)).status).toBe(404);
  expect([...(await rows('login_tokens')), ...(await rows('outbox'))]).toEqual([]);
});

it('answers where an email is a row of an outbox, the local app and the preview: anywhere else nothing answers, and no link or token is kept', async () => {
  await askForALink(invited);
  const token = await lastToken();
  // The preview answers since answer A20, to a browser that has typed its door's code
  // (demo/inbox.test.ts). Production does not, until email is really sent (Epic 12).
  for (const ENVIRONMENT of ['production', 'staging', '', undefined]) {
    const elsewhere = { ...env, ENVIRONMENT } as typeof env;
    expect((await askForALink(invited, elsewhere)).status, ENVIRONMENT).toBe(404);
    expect((await open(token, elsewhere)).status, ENVIRONMENT).toBe(404);
  }
  // Nothing was written there and nothing used up: the one link is the local app's, and opens.
  expect([(await rows('login_tokens')).length, (await rows('outbox')).length]).toEqual([1, 1]);
  expect((await open(token)).status).toBe(204);
});

it('opens a link for one of two requests that come with it at the same moment', async () => {
  await askForALink(invited);
  const token = await lastToken();

  const both = await Promise.all([open(token), open(token)]);

  expect(both.map(({ status }) => status).sort()).toEqual([204, 404]);
  expect(await rows('sessions')).toHaveLength(1);
});

it('shows the outbox and lets time pass in the local app and to the holder of the seed token only', async () => {
  await askForALink(invited);
  const outbox = `/api/demo/outbox?to=${invited}`;
  const pass = (minutes: unknown, headers: Asked['headers'] = seedToken, where = env) => {
    const body = JSON.stringify({ email: invited, minutes });
    return ask('/api/demo/minutes-pass', { method: 'POST', headers, body }, where);
  };

  expect([(await ask(outbox)).status, (await pass(16, {})).status]).toEqual([401, 401]);
  expect((await ask(outbox, { headers: seedToken }, preview)).status).toBe(404);
  expect((await pass(16, seedToken, preview)).status).toBe(404);
  expect((await pass('a while')).status).toBe(400);
  for (const to of ['', '?to=', '?to=nobody']) {
    expect((await ask(`/api/demo/outbox${to}`, { headers: seedToken })).status, to).toBe(400);
  }
  // Refused, so nothing grew older: the link still opens.
  expect((await open(await lastToken())).status).toBe(204);
});

it('logs a failure with its route and its statement and without a value, and tells the browser nothing', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await askForALink(invited);
  const token = await lastToken();
  await env.DIRECTORY.exec('ALTER TABLE users RENAME TO u; ALTER TABLE login_tokens RENAME TO l');
  try {
    const [asked, opened] = [await askForALink(invited), await open(token)];
    expect([asked.status, opened.status, await opened.text()]).toEqual([204, 500, '']);
  } finally {
    await env.DIRECTORY.exec('ALTER TABLE u RENAME TO users; ALTER TABLE l RENAME TO login_tokens');
  }
  const lines = logged.mock.calls.flat().map(String);
  expect(lines).toEqual([
    expect.stringMatching(/^sending a sign-in link: a failed query: select .+ = \? \(\w+\)$/),
    expect.stringMatching(/^POST \/api\/sign-in: a failed query: delete .+ > \?\) .+ \(\w+\)$/),
  ]);
  // Neither the email that was asked about nor the token's hash that was looked for.
  expect(lines.join()).not.toMatch(/nucleate\.test|[0-9a-f]{64}/);
});
