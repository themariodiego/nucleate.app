import { meSchema, type Profile } from '@nucleate/shared';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import worker from '../index';
import { clock } from '../clock';

const origin = 'https://nucleate.test';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN}` };
type Asked = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

/** Asks as a page of the app does. */
const ask = (path: string, { headers, ...init }: Asked = {}) =>
  worker.fetch(
    new Request(origin + path, { ...init, headers: { Origin: origin, ...headers } }),
    env,
  );
const cookieOf = (answer: Response) => (answer.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';

const profile: Profile = {
  name: 'Alma Example',
  line: 'Here for the events.',
  work: 'Biochemistry',
  skills: ['Events', 'Writing'],
  wants: ['Fundraising'],
  timeZone: 'Europe/Copenhagen',
  showEmail: false,
};
// A JPEG is known by its first bytes; the server does not draw it.
const jpeg = (size = 1_000) =>
  new Uint8Array(size).fill(7).fill(0xff, 0, 1).fill(0xd8, 1, 2).fill(0xff, 2, 3);

/** A browser signed in through the demo door, and what it asks of profiles in a chapter. */
async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST' });
  const headers = { Cookie: cookieOf(door) };
  const at = `/api/c/${chapter}`;
  const me = async () => meSchema.parse(await (await ask(`${at}/me`, { headers })).json()).member;
  return {
    headers,
    me,
    save: (body: unknown) =>
      ask(`${at}/me`, { method: 'PUT', headers, body: JSON.stringify(body) }),
    sendPhoto: (body: BodyInit, type = 'image/jpeg') =>
      ask(`${at}/me/photo`, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': type },
        body,
        ...(body instanceof ReadableStream && { duplex: 'half' }),
      }),
    removePhoto: () => ask(`${at}/me/photo`, { method: 'DELETE', headers }),
    person: (id: string) => ask(`${at}/people/${id}`, { headers }),
    photo: (id: string) => ask(`${at}/photos/${id}`, { headers }),
  };
}

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions; DELETE FROM outbox');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('keeps what a member says of themselves, whole, and refuses what cannot be kept', async () => {
  const alma = await signedIn('alpha.member1');
  expect(await alma.me()).toMatchObject({
    name: 'Alma Example',
    email: 'alpha.member1@nucleate.test',
    timeZone: null,
    showEmail: false,
    photo: null,
  });

  const saved = await alma.save({ ...profile, name: '  Alma B. Example ' });
  expect(saved.status).toBe(200);
  expect(await alma.me()).toMatchObject({ ...profile, name: 'Alma B. Example' });

  // An offset from UTC is no time zone, though the platform would take it for one (story 2.8).
  // No profile holds one: until then the page offered named zones only, and the only profiles
  // were the demo data's and tests', which a reset writes anew.
  const offset = { ...profile, timeZone: '+01:00' };
  for (const refused of [
    { ...profile, name: '  ' },
    { ...profile, timeZone: 'Nowhere' },
    offset,
    {},
  ]) {
    expect((await alma.save(refused)).status, JSON.stringify(refused)).toBe(400);
  }
  const fromElsewhere = await worker.fetch(
    new Request(`${origin}/api/c/alpha/me`, { method: 'PUT', headers: alma.headers }),
    env,
  );
  expect(fromElsewhere.status).toBe(403);
  expect((await alma.me()).name).toBe('Alma B. Example');
});

it('keeps no time zone until the member chooses one, and keeps the platform’s name for the one chosen', async () => {
  const alma = await signedIn('alpha.member1');
  expect((await alma.save({ ...profile, timeZone: null })).status).toBe(200);
  expect((await alma.me()).timeZone).toBeNull();

  expect((await alma.save({ ...profile, timeZone: 'europe/copenhagen' })).status).toBe(200);
  expect((await alma.me()).timeZone).toBe('Europe/Copenhagen');
  expect((await alma.save({ ...profile, timeZone: `Europe/${'x'.repeat(60)}` })).status).toBe(400);
});

it('changes nothing a member did not say of themselves: their role, email and id are not theirs to send', async () => {
  const alma = await signedIn('alpha.member1');
  const before = await alma.me();
  const smuggled = { role: 'lead', email: 'someone@nucleate.test', id: 'member-other' };
  expect((await alma.save({ ...profile, ...smuggled })).status).toBe(200);
  expect(await alma.me()).toMatchObject({ id: before.id, role: 'member', email: before.email });
});

it('shows a member to the others of their chapter, and their email only while they choose', async () => {
  const [alma, anton] = [await signedIn('alpha.member1'), await signedIn('alpha.member2')];
  const { id } = await alma.me();
  await alma.save(profile);
  const { name, line, work, skills, wants } = profile;
  // Her role, as the chapter's people show it since story 2.5; where her membership stands is for
  // leads alone (answer A22), and Anton is no lead.
  const seen = {
    id,
    name,
    role: 'member',
    photo: null,
    line,
    work,
    skills,
    wants,
  };

  // Exactly this, as it arrives: no field more, such as the time zone, her choices or the email.
  expect(await (await anton.person(id)).json()).toEqual(seen);

  await alma.save({ ...profile, showEmail: true });
  expect(await (await anton.person(id)).json()).toEqual({
    ...seen,
    email: 'alpha.member1@nucleate.test',
  });
  await alma.save(profile);
  expect(await (await anton.person(id)).json()).toEqual(seen);
  expect((await anton.person('no-such-member')).status).toBe(404);
});

it('shows nobody who has not said their name yet: a new member is not their email to the others', async () => {
  const asta = await signedIn('alpha.lead');
  const invite = { people: [{ email: 'nora@nucleate.test', role: 'member' }] };
  const headers = asta.headers;
  await ask('/api/c/alpha/invitations', { method: 'POST', headers, body: JSON.stringify(invite) });
  const [email] = (await env.DIRECTORY.prepare('SELECT link FROM outbox').all()).results;
  const token = String(email?.link).split('#')[1];
  const opened = await ask('/api/invitation', { method: 'POST', body: JSON.stringify({ token }) });
  const noraHeaders = { Cookie: cookieOf(opened) };

  const nora = meSchema.parse(
    await (await ask('/api/c/alpha/me', { headers: noraHeaders })).json(),
  );
  expect(nora.member).toMatchObject({ name: '', email: 'nora@nucleate.test', role: 'member' });
  expect((await asta.person(nora.member.id)).status).toBe(404);
});

it('keeps one small JPEG as a member’s photo, shows it to the chapter, and takes it away', async () => {
  const [alma, anton] = [await signedIn('alpha.member1'), await signedIn('alpha.member2')];
  const { id } = await alma.me();
  await alma.save(profile);

  expect((await alma.sendPhoto(jpeg(), 'image/png')).status).toBe(415);
  expect((await alma.sendPhoto(new TextEncoder().encode('<svg/>'))).status).toBe(400);
  expect((await alma.sendPhoto(jpeg(100_001))).status).toBe(413);
  // Sent in pieces, with no length said first: refused all the same, and nothing logged as a fault.
  const reported = vi.spyOn(console, 'error');
  const pieces = new Blob([jpeg(100_001)]).stream();
  expect((await alma.sendPhoto(pieces)).status).toBe(413);
  expect(reported).not.toHaveBeenCalled();
  expect((await alma.me()).photo).toBeNull();

  const first = await alma.sendPhoto(jpeg());
  const { photo } = await first.json<{ photo: string }>();
  const second = await (await alma.sendPhoto(jpeg(2_000))).json<{ photo: string }>();
  expect(second.photo).not.toBe(photo);
  expect((await anton.photo(photo)).status).toBe(404);
  const shown = await anton.photo(second.photo);
  expect([shown.status, shown.headers.get('Content-Type')]).toEqual([200, 'image/jpeg']);
  expect(shown.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect((await shown.arrayBuffer()).byteLength).toBe(2_000);
  expect(await (await anton.person(id)).json()).toMatchObject({ photo: second.photo });

  expect((await alma.removePhoto()).status).toBe(204);
  expect((await anton.photo(second.photo)).status).toBe(404);
  expect((await alma.me()).photo).toBeNull();
});

it('refuses a member of Beta every profile of Alpha, by either chapter’s address, and never reaches Alpha’s store', async () => {
  const alma = await signedIn('alpha.member1');
  const { id } = await alma.me();
  await alma.save({ ...profile, showEmail: true });
  const { photo } = await (await alma.sendPhoto(jpeg())).json<{ photo: string }>();

  const [throughAlpha, throughBeta] = [
    await signedIn('beta.lead', 'alpha'),
    await signedIn('beta.lead', 'beta'),
  ];
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  for (const answer of [
    await throughAlpha.person(id),
    await throughAlpha.photo(photo),
    await throughAlpha.save(profile),
    await throughAlpha.sendPhoto(jpeg()),
    await throughAlpha.removePhoto(),
    await ask('/api/c/alpha/me', { headers: throughAlpha.headers }),
  ]) {
    expect(answer.status).toBe(404);
  }
  expect(reached).not.toHaveBeenCalled();
  // At Beta's own address, Alpha's member and photo are not there: Beta's store is asked, and has neither.
  expect([(await throughBeta.person(id)).status, (await throughBeta.photo(photo)).status]).toEqual([
    404, 404,
  ]);
  expect(reached.mock.calls.every(([store]) => store === 'demo-beta')).toBe(true);
});

it('answers 401 to nobody signed in, and reaches no chapter’s store', async () => {
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  for (const [path, method] of [
    ['/api/c/alpha/me', 'PUT'],
    ['/api/c/alpha/me/photo', 'PUT'],
    ['/api/c/alpha/me/photo', 'DELETE'],
    ['/api/c/alpha/people/member-demo-alpha.member1', 'GET'],
    ['/api/c/alpha/photos/any', 'GET'],
  ] as const) {
    expect((await ask(path, { method })).status, `${method} ${path}`).toBe(401);
  }
  expect(reached).not.toHaveBeenCalled();
});

it('requires the original member for a bound profile or photo operation', async () => {
  const reader = await signedIn('alpha.member1');
  const initial = await reader.me();
  const headers = { ...reader.headers, 'X-Expected-Member': 'a-former-member' };
  const person = '/api/c/alpha/people/member-demo-alpha.member2';
  const refusedPerson = await ask(person, { headers });
  expect(refusedPerson.status).toBe(412);
  expect(await refusedPerson.text()).toBe('');
  expect(refusedPerson.headers.get('Set-Cookie')).toBeNull();
  expect((await ask('/api/c/alpha/me', { headers })).status).toBe(412);
  expect(
    (await ask('/api/c/alpha/me', { headers, method: 'PUT', body: JSON.stringify(profile) }))
      .status,
  ).toBe(412);
  expect(
    (
      await ask('/api/c/alpha/me/photo', {
        headers: { ...headers, 'Content-Type': 'image/jpeg' },
        method: 'PUT',
        body: jpeg(),
      })
    ).status,
  ).toBe(412);
  expect((await ask('/api/c/alpha/me/photo', { headers, method: 'DELETE' })).status).toBe(412);
  expect(await reader.me()).toEqual(initial);
  const own = { ...reader.headers, 'X-Expected-Member': initial.id };
  const acceptedPerson = await ask(person, { headers: own });
  expect(acceptedPerson.status).toBe(200);
  expect(await acceptedPerson.json()).toMatchObject({ name: 'Anton Example' });
  expect(acceptedPerson.headers.get('Set-Cookie')).toBeNull();
  expect(
    (await ask('/api/c/alpha/me', { headers: own, method: 'PUT', body: JSON.stringify(profile) }))
      .status,
  ).toBe(200);
  expect(
    (
      await ask('/api/c/alpha/me/photo', {
        headers: { ...own, 'Content-Type': 'image/jpeg' },
        method: 'PUT',
        body: jpeg(),
      })
    ).status,
  ).toBe(200);
  expect((await reader.me()).photo).toBeTruthy();
  expect((await ask('/api/c/alpha/me/photo', { headers: own, method: 'DELETE' })).status).toBe(204);
  expect((await reader.me()).photo).toBeNull();
});

it('serves a passive photo without renewing or clearing the browser session', async () => {
  const reader = await signedIn('alpha.member1');
  const { photo } = await (await reader.sendPhoto(jpeg())).json<{ photo: string }>();
  const day = 86_400_000;
  const started = Date.now();
  const time = vi.spyOn(clock, 'now').mockReturnValue(new Date(started + 2 * day));
  const returned = await reader.photo(photo);
  expect(returned.status).toBe(200);
  expect(returned.headers.get('Set-Cookie')).toBeNull();
  expect(returned.headers.get('Content-Type')).toBe('image/jpeg');
  expect(new Uint8Array(await returned.arrayBuffer())).toEqual(jpeg());
  const ordinary = await ask('/api/session', { headers: reader.headers });
  expect(ordinary.headers.has('Set-Cookie')).toBe(true);

  time.mockReturnValue(new Date(started + 34 * day));
  const expired = await reader.photo(photo);
  expect(expired.status).toBe(401);
  expect(expired.headers.get('Set-Cookie')).toBeNull();
});
