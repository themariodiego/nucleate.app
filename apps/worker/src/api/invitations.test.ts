import { inviteRefusedSchema, pendingInvitationsSchema } from '@nucleate/shared';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const operator = { Authorization: `Bearer ${env.OPERATOR_TOKEN}` };
const day = 24 * 60 * 60_000;
type Asked = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

/** Asks as a page of the app does. */
const ask = (path: string, { headers, ...init }: Asked = {}, where: Env = env) =>
  worker.fetch(
    new Request(origin + path, { ...init, headers: { Origin: origin, ...headers } }),
    where,
  );
const rows = async (table: string) =>
  (await env.DIRECTORY.prepare(`SELECT * FROM ${table}`).all()).results;
const cookieOf = (answer: Response) => (answer.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';
const tokenOf = (email?: Record<string, unknown>) => String(email?.link).split('#')[1] ?? '';
const open = (token: string, where?: Env) =>
  ask('/api/invitation', { method: 'POST', body: JSON.stringify({ token }) }, where);

/** A demo person's browser, and what it asks of a chapter's invitations. */
async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST' });
  const headers = { Cookie: cookieOf(door) };
  return inChapter(headers, chapter);
}
function inChapter(headers: Record<string, string>, chapter = 'alpha', where?: Env) {
  const at = `/api/c/${chapter}/invitations`;
  const people = (...invited: [string, string?][]) =>
    JSON.stringify({ people: invited.map(([email, role = 'member']) => ({ email, role })) });
  return {
    pending: async () => {
      const answer = await ask(at, { headers }, where);
      return answer.ok
        ? pendingInvitationsSchema.parse(await answer.json()).invitations
        : answer.status;
    },
    invite: (...invited: [string, string?][]) =>
      ask(at, { method: 'POST', headers, body: people(...invited) }, where),
    resend: (id: string) => ask(`${at}/${id}/resend`, { method: 'POST', headers }, where),
    cancel: (id: string) => ask(`${at}/${id}`, { method: 'DELETE', headers }, where),
  };
}
type Asker = ReturnType<typeof inChapter>;
/** What each of the four routes answers, in the order: see, invite, send again, cancel. */
const statuses = async ({ pending, invite, resend, cancel }: Asker, id = 'no-such-invitation') => {
  const seen = await pending();
  return [
    typeof seen === 'number' ? seen : 200,
    (await invite(['friend@nucleate.test'])).status,
    (await resend(id)).status,
    (await cancel(id)).status,
  ];
};
const written = async () => [(await rows('invitations')).length, (await rows('outbox')).length];

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions; DELETE FROM outbox');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('invites a list for a lead, each with a role: a hash and the store’s id in the directory, a link in the outbox, and all of them pending', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-11-22T12:00:00Z'));
  const asta = await signedIn('alpha.lead');
  const people = await rows('users');

  const answer = await asta.invite(
    [' Nora@Nucleate.test ', 'lead'],
    ['mads@nucleate.test', 'coordinator'],
  );

  expect(answer.status).toBe(201);
  const pending = pendingInvitationsSchema.parse(await answer.json()).invitations;
  expect(pending).toEqual([
    {
      id: expect.any(String) as string,
      email: 'mads@nucleate.test',
      role: 'coordinator',
      daysLeft: 14,
    },
    { id: expect.any(String) as string, email: 'nora@nucleate.test', role: 'lead', daysLeft: 14 },
  ]);
  expect(await asta.pending()).toEqual(pending);
  // Nobody is a person of the directory for being invited: an email the directory knows can ask
  // for a sign-in link, and an invitation would no longer sign its opener in.
  expect(await rows('users')).toEqual(people);
  const [invitations, emails] = [
    await rows('invitations ORDER BY email'),
    await rows('outbox ORDER BY "to"'),
  ];
  expect(invitations).toMatchObject(
    pending.map(({ id, email }) => ({
      invitation_id: id,
      email,
      chapter_id: 'demo-alpha',
      expires_at: Date.parse('2026-12-06T12:00:00Z'),
    })),
  );
  expect(emails.map((email) => email.to)).toEqual(pending.map(({ email }) => email));
  for (const email of emails) {
    expect(email.link).toMatch(/^https:\/\/nucleate\.test\/invitation#[0-9a-f]{64}$/);
    expect(JSON.stringify(invitations)).not.toContain(tokenOf(email));
  }
  // Each opens as the role it was invited to.
  const nora = { Cookie: cookieOf(await open(tokenOf(emails[1]))) };
  expect(await (await ask('/api/c/alpha/me', { headers: nora })).json()).toMatchObject({
    member: { role: 'lead' },
  });
});

it('answers nobody but a lead of the chapter at any of its four routes, and neither they nor an invitation’s own link answer where there is no outbox', async () => {
  const asta = await signedIn('alpha.lead');
  await asta.invite(['nora@nucleate.test']);
  const [nora] = (await asta.pending()) as { id: string }[];
  const noras = tokenOf((await rows('outbox')).find(({ to }) => to === 'nora@nucleate.test'));
  const before = await written();
  const reached = vi.spyOn(env.CHAPTER, 'getByName');

  // Signed out, and signed in as a lead of another chapter: no store is reached, and to Beta's
  // lead Alpha is a chapter that does not exist. Nor does Beta's own address reach Alpha's invitation.
  expect(await statuses(inChapter({}), nora?.id)).toEqual([401, 401, 401, 401]);
  const bodil = await signedIn('beta.lead', 'alpha');
  expect(await statuses(bodil, nora?.id)).toEqual([404, 404, 404, 404]);
  expect(await statuses(await signedIn('beta.lead', 'nowhere'))).toEqual([404, 404, 404, 404]);
  expect(reached).not.toHaveBeenCalled();
  expect(await statuses(await signedIn('beta.lead'), nora?.id)).toEqual([200, 201, 404, 404]);
  expect(reached.mock.calls.flat()).not.toContain('demo-alpha');

  // A member and a coordinator of the chapter are refused by the chapter itself.
  for (const person of ['alpha.member1', 'alpha.coordinator']) {
    expect(await statuses(await signedIn(person), nora?.id), person).toEqual([403, 403, 403, 403]);
  }
  // Where no email can be sent or kept the routes do not answer, a lead's session or not
  // (question Q49). The preview keeps them in its demo inbox since answer A20, and answers a
  // browser that has typed its door's code (demo/inbox.test.ts).
  const door = await ask('/api/demo/session/alpha.lead', { method: 'POST' });
  for (const ENVIRONMENT of ['production', 'staging', '', undefined]) {
    const elsewhere = inChapter({ Cookie: cookieOf(door) }, 'alpha', {
      ...env,
      ENVIRONMENT,
    } as Env);
    expect(await statuses(elsewhere, nora?.id), String(ENVIRONMENT)).toEqual([404, 404, 404, 404]);
    // Nor does an invitation's own link open there: the route it leads to is not there either.
    const opened = await open(noras, { ...env, ENVIRONMENT } as Env);
    expect([opened.status, opened.headers.get('Set-Cookie')], String(ENVIRONMENT)).toEqual([
      404,
      null,
    ]);
  }
  // Nothing of Alpha's changed: Beta's lead invited one person into Beta, and that is all.
  expect(await written()).toEqual(before.map((count) => count + 1));
  expect(await asta.pending()).toMatchObject([{ id: nora?.id, daysLeft: 14 }]);
  // Refused elsewhere, the link was not spent: in the local app it still opens, once.
  expect((await open(noras)).status).toBe(200);
  expect(await asta.pending()).toEqual([]);
});

it('invites nobody when one address of a list cannot be invited, and says which and why', async () => {
  const asta = await signedIn('alpha.lead');
  await asta.invite(['nora@nucleate.test']);
  const before = await written();

  const refused = await asta.invite(
    ['new@nucleate.test'],
    ['Alpha.Member1@nucleate.test'],
    [' nora@nucleate.test', 'lead'],
  );
  expect([refused.status, inviteRefusedSchema.parse(await refused.json())]).toEqual([
    409,
    {
      refused: [
        { email: 'alpha.member1@nucleate.test', reason: 'member' },
        { email: 'nora@nucleate.test', reason: 'invited' },
      ],
    },
  ]);
  // What is no list of one to fifty addresses, each once, is not looked at further.
  const fiftyOne = Array.from({ length: 51 }, (_, at): [string] => [`person${at}@nucleate.test`]);
  for (const people of [
    [],
    fiftyOne,
    [['nobody']],
    [['twice@nucleate.test'], ['Twice@nucleate.test']],
  ]) {
    expect((await asta.invite(...(people as [string][]))).status, JSON.stringify(people)).toBe(400);
  }
  expect((await asta.invite(['new@nucleate.test', 'owner'])).status).toBe(400);
  expect(await written()).toEqual(before);
});

it('says nothing of an address beyond the chapter, and keeps the demo people out of a chapter that is not the demo data’s', async () => {
  const asta = await signedIn('alpha.lead');
  // Somebody with an account in another chapter is invited like a stranger, word for word.
  const [known, stranger] = [
    await asta.invite(['beta.member1@nucleate.test']),
    await asta.invite(['stranger@nucleate.test']),
  ];
  expect([known.status, [...known.headers]]).toEqual([201, [...stranger.headers]]);

  // Gamma is a chapter somebody started. The demo door would open into it with a demo person in it.
  const gamma = {
    name: 'Gamma',
    slug: `gamma-${crypto.randomUUID().slice(0, 8)}`,
    country: 'DK',
    lead: 'gamma.lead@nucleate.test',
  };
  await env.DIRECTORY.exec(`DELETE FROM invitations; DELETE FROM outbox`);
  await worker.fetch(
    new Request(`${origin}/api/operator/chapters`, {
      method: 'POST',
      headers: operator,
      body: JSON.stringify(gamma),
    }),
    env,
  );
  const lead = inChapter(
    { Cookie: cookieOf(await open(tokenOf((await rows('outbox'))[0]))) },
    gamma.slug,
  );
  const refused = await lead.invite(['friend@nucleate.test'], ['Beta.Member1@nucleate.test']);
  expect([refused.status, await refused.json()]).toEqual([
    409,
    { refused: [{ email: 'beta.member1@nucleate.test', reason: 'address' }] },
  ]);
  expect(await lead.pending()).toEqual([]);
});

it('sends an invitation again as a new link for fourteen days from then, and the link before it opens nothing', async () => {
  const sent = Date.parse('2026-11-22T12:00:00Z');
  const now = vi.spyOn(clock, 'now').mockReturnValue(new Date(sent));
  const asta = await signedIn('alpha.lead');
  await asta.invite(['nora@nucleate.test', 'coordinator']);
  const [nora] = (await asta.pending()) as { id: string }[];
  const first = tokenOf((await rows('outbox'))[0]);

  // Twenty days on it has expired, and sending it again brings it back.
  now.mockReturnValue(new Date(sent + 20 * day));
  expect(await asta.pending()).toMatchObject([{ daysLeft: 0 }]);
  expect([
    (await asta.resend(nora?.id ?? '')).status,
    (await asta.resend('no-such')).status,
  ]).toEqual([204, 404]);

  expect(await asta.pending()).toEqual([{ ...nora, daysLeft: 14 }]);
  expect(await rows('invitations')).toMatchObject([
    { invitation_id: nora?.id, expires_at: sent + 34 * day },
  ]);
  const [, again] = await rows('outbox ORDER BY created_at');
  expect([again?.to, tokenOf(again)]).toEqual([
    'nora@nucleate.test',
    expect.not.stringMatching(first),
  ]);
  expect([(await open(first)).status, (await open(tokenOf(again))).status]).toEqual([404, 200]);
  expect(await asta.pending()).toEqual([]);
});

it('lists an invitation that has lost its link as expired, and sending it again gives it one', async () => {
  const asta = await signedIn('alpha.lead');
  await asta.invite(['lost@nucleate.test']);
  // As when the Worker stopped between the store and the directory.
  await env.DIRECTORY.exec(`DELETE FROM invitations; DELETE FROM outbox`);
  const [lost] = (await asta.pending()) as { id: string; daysLeft: number }[];
  expect(lost?.daysLeft).toBe(0);

  expect((await asta.resend(lost?.id ?? '')).status).toBe(204);
  expect(await asta.pending()).toMatchObject([{ id: lost?.id, daysLeft: 14 }]);
  expect((await open(tokenOf((await rows('outbox'))[0]))).status).toBe(200);
});

it('cancels an invitation: its link opens nothing, it is listed no more, and the address can be invited again', async () => {
  const asta = await signedIn('alpha.lead');
  await asta.invite(['cancelled@nucleate.test'], ['mads@nucleate.test']);
  const pending = (await asta.pending()) as { id: string; email: string }[];
  const [nora, mads] = pending;
  const token = tokenOf((await rows(`outbox WHERE "to" = 'cancelled@nucleate.test'`))[0]);

  expect((await asta.cancel(nora?.id ?? '')).status).toBe(204);

  expect([(await asta.cancel(nora?.id ?? '')).status, (await open(token)).status]).toEqual([
    404, 404,
  ]);
  expect(await asta.pending()).toMatchObject([{ id: mads?.id }]);
  expect(await rows('invitations')).toMatchObject([{ invitation_id: mads?.id }]);
  expect(await rows(`users WHERE email = 'cancelled@nucleate.test'`)).toEqual([]);
  expect((await asta.invite(['cancelled@nucleate.test'])).status).toBe(201);
});

it('opens nothing with the link of an invitation the store has cancelled, also when the directory still holds it and the address is invited again', async () => {
  const asta = await signedIn('alpha.lead');
  const address = 'stale@nucleate.test';
  const linkTo = async () =>
    tokenOf((await rows(`outbox WHERE "to" = '${address}' ORDER BY rowid DESC`))[0]);
  await asta.invite([address, 'lead']);
  const [first, [cancelled]] = [await linkTo(), (await asta.pending()) as { id: string }[]];
  // Cancelled in the store alone, as when the directory's delete then fails: its row stays.
  const store = env.CHAPTER.get(env.CHAPTER.idFromName('demo-alpha'));
  expect(
    await store.cancelInvitations('demo-alpha.lead', [cancelled?.id ?? ''], clock.now()),
  ).toHaveLength(1);
  await asta.invite([address, 'member']);
  expect(await rows(`invitations WHERE email = '${address}'`)).toHaveLength(2);

  expect((await open(first)).status).toBe(404);
  expect(await rows(`memberships JOIN users ON id = user_id WHERE email = '${address}'`)).toEqual(
    [],
  );
  // The link sent after it opens, and as the role it was sent with. (Nobody is signed in by it:
  // the first link made the address known to the directory, which Epic 12 tidies up.)
  expect((await open(await linkTo())).status).toBe(200);
  const [person] = await rows(`memberships JOIN users ON id = user_id WHERE email = '${address}'`);
  expect(await store.memberOf(String(person?.user_id))).toMatchObject({ role: 'member' });
});

it('answers a cancelled, an expired, a spent and a never-made invitation alike, and names no chapter', async () => {
  const asta = await signedIn('alpha.lead');
  const [cancelled, expired, spent] = ['cancelled', 'expired', 'spent'].map(
    (first) => `${first}.alike@nucleate.test`,
  );
  await asta.invite([cancelled ?? ''], [expired ?? ''], [spent ?? '']);
  const tokens = await Promise.all(
    [cancelled, expired, spent].map(async (to) =>
      tokenOf((await rows(`outbox WHERE "to" = '${to}'`))[0]),
    ),
  );
  const pending = (await asta.pending()) as { id: string; email: string }[];
  await asta.cancel(pending.find(({ email }) => email === cancelled)?.id ?? '');
  const body = JSON.stringify({ email: expired, minutes: 14 * 24 * 60 });
  await ask('/api/demo/minutes-pass', { method: 'POST', headers: seed, body });
  expect((await open(tokens[2] ?? '')).status).toBe(200);

  const said = async (answer: Response) => [
    answer.status,
    await answer.text(),
    [...answer.headers],
  ];
  const neverMade = await said(await open('f'.repeat(64)));
  expect(neverMade.slice(0, 2)).toEqual([404, '404 Not Found']);
  for (const token of tokens) expect(await said(await open(token))).toEqual(neverMade);
});

it('counts an invitation’s days by the server’s clock, to the millisecond its link stops at', async () => {
  const sent = Date.parse('2026-11-22T12:00:00Z');
  const now = vi.spyOn(clock, 'now').mockReturnValue(new Date(sent));
  const asta = await signedIn('alpha.lead');
  await asta.invite(['nora@nucleate.test']);
  const token = tokenOf((await rows('outbox'))[0]);
  const daysLeftAt = async (time: number) => {
    now.mockReturnValue(new Date(time));
    return ((await asta.pending()) as { daysLeft: number }[])[0]?.daysLeft;
  };

  expect(await daysLeftAt(sent + 1)).toBe(14);
  expect(await daysLeftAt(sent + day)).toBe(13);
  expect(await daysLeftAt(sent + 14 * day - 1)).toBe(1);
  // On the fourteenth day's last millisecond the list says expired and the link says no; a moment before, yes.
  expect(await daysLeftAt(sent + 14 * day)).toBe(0);
  expect((await open(token)).status).toBe(404);
  now.mockReturnValue(new Date(sent + 14 * day - 1));
  expect((await open(token)).status).toBe(200);
});

it('lets days pass for the invitations to one address, with the local app’s helper', async () => {
  const asta = await signedIn('alpha.lead');
  await asta.invite(['nora@nucleate.test'], ['mads@nucleate.test']);
  const body = JSON.stringify({ email: 'nora@nucleate.test', minutes: 13 * 24 * 60 });
  expect(
    (await ask('/api/demo/minutes-pass', { method: 'POST', headers: seed, body })).status,
  ).toBe(204);
  expect(await asta.pending()).toMatchObject([{ daysLeft: 14 }, { daysLeft: 1 }]);
});

it('invites an address once when two leads ask at once, and leaves nothing behind when the emails cannot be written', async () => {
  const asta = await signedIn('alpha.lead');
  const both = await Promise.all([
    asta.invite(['nora@nucleate.test']),
    asta.invite(['nora@nucleate.test']),
  ]);
  expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
  expect(await written()).toEqual([1, 1]);

  // The store is written first. When the directory then fails, the store takes its rows back.
  vi.spyOn(env.DIRECTORY, 'batch').mockRejectedValueOnce(new Error('The directory is away.'));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect((await asta.invite(['mads@nucleate.test'])).status).toBe(500);
  expect(await asta.pending()).toMatchObject([{ email: 'nora@nucleate.test' }]);
  expect((await asta.invite(['mads@nucleate.test'])).status).toBe(201);
});
