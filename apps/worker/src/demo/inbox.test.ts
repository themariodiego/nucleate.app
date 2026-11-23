import { demoInboxSchema, pendingInvitationsSchema } from '@nucleate/shared';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

// The preview's demo inbox (answer A20): what the preview would have sent, kept as rows that a
// browser reads once it has typed the demo door's code. Each sentence of the answer has its test.

const origin = 'https://nucleate.test';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN}` };
/** A code as a deploy makes one (scripts/lib/demo-code.mjs). This one opens nothing anywhere. */
const code = 'k7mq-x2vd-9hpn';
/**
 * The tests' Worker as the preview runs it, with a code as a deploy hands it over. The local
 * runtime has no jurisdictions, so the EU's stores are stood in for by its own.
 */
const preview: Env = {
  ...env,
  ENVIRONMENT: 'preview',
  DEMO_CODE: code,
  CHAPTER: { jurisdiction: () => env.CHAPTER } as unknown as Env['CHAPTER'],
};
const [alma, nora] = ['alpha.member1@nucleate.test', 'nora@nucleate.test'];
/** An address that could be somebody's: not on the reserved domain of the demo data. */
const elsewhere = 'friend@elsewhere.example';
const invitationsOfAlpha = '/api/c/alpha/invitations';
type Asked = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

/**
 * A browser: it asks as a page of the app does, keeps the cookies it is handed, and waits for what
 * the Worker does after it has answered. `where` is the app it asks, the preview unless said.
 */
function browser(where = preview) {
  const cookies = new Map<string, string>();
  const ask = async (path: string, { headers, ...init }: Asked = {}, running = where) => {
    const after = createExecutionContext();
    const kept = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    const asked = new Request(origin + path, {
      ...init,
      headers: { Origin: origin, Cookie: kept, ...headers },
    });
    const answer = await worker.fetch(asked, running, after);
    await waitOnExecutionContext(after);
    for (const set of answer.headers.getSetCookie()) {
      const [name = '', value = ''] = (set.split(';')[0] ?? '').split('=');
      if (set.includes('Max-Age=0')) cookies.delete(name);
      else cookies.set(name, value);
    }
    return answer;
  };
  const post = (path: string, body?: unknown) =>
    ask(path, { method: 'POST', body: JSON.stringify(body) });
  return {
    cookies,
    ask,
    post,
    /** Types the door's code into the demo page, as the preview asks each device to, once. */
    typeTheCode: () => post('/api/demo/code', code),
    goInAs: (person: string) => post(`/api/demo/session/${person}`),
    askForALink: (email: unknown) => post('/api/sign-in/links', { email }),
    invite: (...emails: string[]) =>
      post(invitationsOfAlpha, { people: emails.map((email) => ({ email, role: 'member' })) }),
    pending: async () =>
      pendingInvitationsSchema.parse(await (await ask(invitationsOfAlpha)).json()).invitations,
    inbox: async () => demoInboxSchema.parse(await (await ask('/api/demo/inbox')).json()),
    chapters: async () => (await ask('/api/session')).json(),
  };
}
type Browser = ReturnType<typeof browser>;
/** A device that has typed the door's code, as the product owner's has. */
async function withTheCode() {
  const device = browser();
  expect((await device.typeTheCode()).status).toBe(204);
  return device;
}
/** A lead of Alpha on such a device, in through the demo door. */
async function leadWithTheCode() {
  const asta = await withTheCode();
  expect((await asta.goInAs('alpha.lead')).status).toBe(204);
  return asta;
}
/** The same person, signed in on a device that has not typed the code: the session and nothing else. */
function withoutTheCode(signedIn: Browser) {
  const device = browser();
  device.cookies.set('__Host-session', signedIn.cookies.get('__Host-session') ?? '');
  return device;
}

const tokenOf = ({ link }: { link: string }) => link.split('#')[1] ?? '';
const rows = async (table: 'login_tokens' | 'outbox' | 'invitations') =>
  (await env.DIRECTORY.prepare(`SELECT * FROM ${table} ORDER BY created_at`).all()).results;
const written = async () =>
  Promise.all((['login_tokens', 'invitations', 'outbox'] as const).map(rows)).then((tables) =>
    tables.map(({ length }) => length),
  );
/** Everything an answer says: its status, its words and its headers. */
const said = async (answer: Response) => [answer.status, await answer.text(), [...answer.headers]];
/** A deploy's reset of the demo data. */
const deploy = () => browser().ask('/api/demo/reset', { method: 'POST', headers: seed });
const noon = new Date('2026-11-23T12:00:00Z');
const minutesAfterNoon = (minutes: number) => new Date(noon.getTime() + minutes * 60_000);

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM demo_devices; DELETE FROM outbox');
  expect((await deploy()).status).toBe(204);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('keeps a sign-in link asked for on the preview as an email of the demo inbox, with its link, which signs its owner in; no email leaves the machine', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(noon);
  const sent = vi.spyOn(globalThis, 'fetch');
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  const device = await withTheCode();

  expect((await device.askForALink(` ${alma.toUpperCase()} `)).status).toBe(204);

  const emails = await device.inbox();
  expect(emails).toEqual([
    {
      to: alma,
      kind: 'sign-in',
      link: expect.stringMatching(/^\/sign-in#[0-9a-f]{64}$/) as string,
      sentAt: noon.toISOString(),
    },
  ]);
  // What opens the link is kept as a hash everywhere but in that one row.
  expect(JSON.stringify(await rows('login_tokens'))).not.toContain(
    tokenOf(emails[0] ?? { link: '' }),
  );
  const opened = await device.post('/api/sign-in', { token: tokenOf(emails[0] ?? { link: '' }) });
  expect(opened.status).toBe(204);
  expect(await device.chapters()).toEqual({ chapters: [{ slug: 'alpha', name: 'Alpha' }] });
  // The Worker asked nothing of anybody: what it would have sent is the row, and nothing more.
  expect(sent).not.toHaveBeenCalled();
  // Nor did the link or the inbox touch a chapter's store: both are the directory's alone.
  expect(reached).not.toHaveBeenCalled();
});

it('keeps an invitation that a demo lead sends on the preview as an email of the demo inbox, sent again as a new one, and its link makes its owner a member, signed in', async () => {
  const sent = vi.spyOn(globalThis, 'fetch');
  const asta = await leadWithTheCode();

  expect((await asta.invite(nora)).status).toBe(201);
  const [first, ...others] = await asta.inbox();
  expect([first?.to, first?.kind, others]).toEqual([nora, 'invitation', []]);
  expect(first?.link).toMatch(/^\/invitation#[0-9a-f]{64}$/);

  // Sent again: a new email above the one before, whose link opens nothing from then on.
  const [{ id } = { id: '' }] = await asta.pending();
  expect((await asta.post(`${invitationsOfAlpha}/${id}/resend`)).status).toBe(204);
  const [again, before] = await asta.inbox();
  expect([again?.to, before?.link]).toEqual([nora, first?.link]);
  // A link works for whoever holds it, as an email's does: Nora's device has typed no code.
  const hers = browser();
  expect(
    (await hers.post('/api/invitation', { token: tokenOf(before ?? { link: '' }) })).status,
  ).toBe(404);
  const opened = await hers.post('/api/invitation', { token: tokenOf(again ?? { link: '' }) });
  expect(await opened.json()).toEqual({
    chapter: { slug: 'alpha', name: 'Alpha' },
    signedIn: true,
  });
  expect(await hers.chapters()).toEqual({ chapters: [{ slug: 'alpha', name: 'Alpha' }] });
  // A lead sees who is invited and cancels there as in the local app.
  expect((await asta.invite('carl@nucleate.test')).status).toBe(201);
  const [carl] = await asta.pending();
  expect((await asta.ask(`${invitationsOfAlpha}/${carl?.id}`, { method: 'DELETE' })).status).toBe(
    204,
  );
  expect(await asta.pending()).toEqual([]);
  expect(sent).not.toHaveBeenCalled();
});

it('shows the inbox and its links to nobody who has not typed the code, by any route the Worker has', async () => {
  const asta = await leadWithTheCode();
  await asta.askForALink(alma);
  await asta.invite(nora);
  const tokens = (await asta.inbox()).map(tokenOf);
  expect(tokens).toHaveLength(2);

  // Signed in or not, a browser without the code is told nothing, and a proof of a code that is
  // no longer the door's is worth as little.
  const stranger = withoutTheCode(asta);
  for (const refused of [
    await browser().ask('/api/demo/inbox'),
    await stranger.ask('/api/demo/inbox'),
    await asta.ask('/api/demo/inbox', {}, { ...preview, DEMO_CODE: 'aaaa-bbbb-cccc' }),
  ]) {
    expect([refused.status, await refused.text()]).toEqual([401, '']);
  }
  // The outbox that the seed token reads is the local app's: the preview has no such route.
  const outbox = await stranger.ask(`/api/demo/outbox?to=${alma}`, { headers: seed });
  expect(outbox.status).toBe(404);

  // Every route the Worker lists, asked by that signed-in stranger: no answer carries a link.
  // Signing out is asked last, so that every route before it is asked by somebody signed in.
  const routes = worker.routes
    .filter(({ method }) => method !== 'ALL')
    .map(({ method, path }) => ({
      method,
      path: path.replace(':chapter', 'alpha').replace(':person', 'alpha.lead'),
    }))
    .sort(
      (one, other) => Number(one.path === '/api/session') - Number(other.path === '/api/session'),
    );
  const asked = routes.map(({ method, path }) => `${method} ${path}`);
  expect(asked).toEqual(
    expect.arrayContaining(['GET /api/demo/inbox', 'GET /api/demo/outbox', 'GET /api/c/alpha/me']),
  );
  for (const { method, path } of routes) {
    const body = method === 'GET' ? null : '{}';
    const answer = await (await stranger.ask(path, { method, body })).text();
    for (const token of tokens) expect(answer, `${method} ${path}`).not.toContain(token);
    expect(answer, `${method} ${path}`).not.toMatch(/(sign-in|invitation)#/);
  }
});

it('makes a link or an invitation on the preview for a demo address only, keeps nothing of any other, and lists none', async () => {
  // Somebody of Alpha with an address that could be real. No route of the preview can make such a
  // person: here the directory's row is written by hand, to show that even then nothing is kept.
  await env.DIRECTORY.exec(
    `INSERT INTO users VALUES ('somebody', '${elsewhere}', 0); ` +
      `INSERT INTO memberships VALUES ('somebody', 'demo-alpha', 0)`,
  );
  const asta = await leadWithTheCode();

  // Asked for a link, the preview answers every address alike, and writes for the demo person only.
  const [toDemo, toOther] = [await asta.askForALink(alma), await asta.askForALink(elsewhere)];
  expect(await said(toOther)).toEqual(await said(toDemo));
  expect(toOther.status).toBe(204);
  expect(await written()).toEqual([1, 0, 1]);
  expect((await rows('outbox')).map(({ to }) => to)).toEqual([alma]);

  // An invitation to any other address is refused as one that cannot be invited, with everybody
  // on its list: the chapter's store and the directory keep nothing of it.
  const refused = await asta.invite(nora, elsewhere.toUpperCase());
  expect([refused.status, await refused.json()]).toEqual([
    409,
    { refused: [{ email: elsewhere, reason: 'address' }] },
  ]);
  expect([await asta.pending(), await written()]).toEqual([[], [1, 0, 1]]);

  // An invitation to such an address that the local app sent is not sent again from the preview,
  // and its email, which the local app's outbox holds, is in nobody's inbox.
  const local = browser(env);
  await local.goInAs('alpha.lead');
  expect((await local.invite(elsewhere)).status).toBe(201);
  const [{ id } = { id: '' }] = await asta.pending();
  const before = await written();
  expect((await asta.post(`${invitationsOfAlpha}/${id}/resend`)).status).toBe(404);
  expect(await written()).toEqual(before);
  expect((await rows('outbox')).map(({ to }) => to)).toEqual([alma, elsewhere]);
  for (const reader of [asta, local]) {
    expect((await reader.inbox()).map(({ to }) => to)).toEqual([alma]);
  }
});

it('asks for the door’s code on the preview before a link is asked for or an invitation sent, and says nothing of the address', async () => {
  const asta = await leadWithTheCode();
  expect((await asta.invite(nora)).status).toBe(201);
  const [{ id } = { id: '' }] = await asta.pending();
  const before = await written();
  const stranger = withoutTheCode(asta);

  // A demo person's address, a stranger's, one that could be real and no address at all: one answer.
  const first = await said(await stranger.askForALink(alma));
  expect(first).toEqual([401, '', expect.anything()]);
  for (const email of ['nobody@nucleate.test', elsewhere, 'no address', undefined]) {
    expect(await said(await stranger.askForALink(email)), String(email)).toEqual(first);
  }
  // Neither does a lead's session invite or send again from a browser that has not typed the code.
  for (const refused of [
    await stranger.invite('carl@nucleate.test'),
    await stranger.post(`${invitationsOfAlpha}/${id}/resend`),
    await stranger.post(`${invitationsOfAlpha}/no-such-invitation/resend`),
  ]) {
    expect([refused.status, await refused.text()]).toEqual([401, '']);
  }
  expect(await written()).toEqual(before);
  // With the code typed, the same session does both.
  expect((await stranger.typeTheCode()).status).toBe(204);
  expect((await stranger.askForALink(alma)).status).toBe(204);
  expect((await stranger.invite('carl@nucleate.test')).status).toBe(201);
  expect(await written()).toEqual([1, 2, 3]);
});

it('empties the inbox when the preview is reset, as each deploy does, and leaves the local app’s outbox to the tests that share it', async () => {
  const asta = await leadWithTheCode();
  await asta.askForALink(alma);
  await asta.invite(nora);
  expect(await asta.inbox()).toHaveLength(2);

  expect((await deploy()).status).toBe(204);

  // The device's proof of the code outlives a deploy, so it reads the inbox again: nothing.
  expect([await asta.inbox(), await rows('outbox')]).toEqual([[], []]);

  const local = browser(env);
  await local.askForALink(alma);
  expect((await local.ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
  expect((await rows('outbox')).map(({ to }) => to)).toEqual([alma]);
});

it('lists an email for fifteen minutes, newest first, and in the local app without a code', async () => {
  const time = vi.spyOn(clock, 'now').mockReturnValue(noon);
  const local = browser(env);
  await local.askForALink(alma);
  time.mockReturnValue(minutesAfterNoon(5));
  await local.askForALink('beta.lead@nucleate.test');

  time.mockReturnValue(new Date(minutesAfterNoon(15).getTime() - 1));
  expect((await local.inbox()).map(({ to }) => to)).toEqual(['beta.lead@nucleate.test', alma]);
  // A sign-in link works for fifteen minutes, and no email is listed longer.
  time.mockReturnValue(minutesAfterNoon(15));
  expect((await local.inbox()).map(({ to }) => to)).toEqual(['beta.lead@nucleate.test']);
});
