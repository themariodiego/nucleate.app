import { env } from 'cloudflare:workers';
import { opportunitiesSchema, type NewOpportunity } from '@nucleate/shared/opportunities';
import { beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const thursday = '2037-03-26T12:00:00Z';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
const at = (moment: string | number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(moment));
};

const sample = (overrides: Partial<NewOpportunity> = {}): NewOpportunity => ({
  id: crypto.randomUUID(),
  title: 'Summer Biotech Intern',
  kind: 'internship',
  link: 'https://example.com/internship',
  closingDate: '2037-04-10',
  ...overrides,
});

async function signedIn(person: string) {
  const door = await ask('/api/demo/session/' + person, {
    method: 'POST',
    headers: { Origin: origin },
  });
  expect(door.status).toBe(204);
  const headers = {
    Origin: origin,
    Cookie: door.headers.getSetCookie()[0]?.split(';')[0] ?? '',
    'Content-Type': 'application/json',
  };
  const send = (
    path: string,
    body: unknown = {},
    method = 'POST',
    extra?: Record<string, string>,
  ) =>
    ask('/api/c/alpha' + path, {
      method,
      headers: { ...headers, ...extra },
      body: JSON.stringify(body),
    });
  const read = async (extra?: Record<string, string>) => {
    const res = await ask('/api/c/alpha/opportunities', { headers: { ...headers, ...extra } });
    return {
      status: res.status,
      data: res.ok ? opportunitiesSchema.parse(await res.json()) : undefined,
    };
  };
  return {
    headers,
    send,
    read,
    post: (asked: unknown, extra?: Record<string, string>) =>
      send('/opportunities', asked, 'POST', extra),
    save: (id: string, saved: boolean, extra?: Record<string, string>) =>
      send(`/opportunities/${id}/save`, { saved }, 'PUT', extra),
  };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  at(thursday);
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('lets any active role post opportunities, deduplicates retries, and rejects bad inputs', async () => {
  const [lead, coord, member] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.coordinator'),
    signedIn('alpha.member1'),
  ]);
  const intern = sample({ title: 'Summer Biotech Intern', kind: 'internship' });
  expect((await member.post(intern)).status).toBe(200);
  // Idempotent retry by the same member with the same words succeeds.
  expect((await member.post(intern)).status).toBe(200);
  // Reusing the same id with changed words or by another member is refused (409 changed).
  const changed = await member.post({ ...intern, title: 'Different Title' });
  expect([changed.status, await changed.json()]).toEqual([409, { refused: 'changed' }]);
  const stolen = await lead.post(intern);
  expect([stolen.status, await stolen.json()]).toEqual([409, { refused: 'changed' }]);

  at(Date.parse(thursday) + 60_000);
  expect((await coord.post(sample({ title: 'Nordic Grant', kind: 'grant' }))).status).toBe(200);
  at(Date.parse(thursday) + 120_000);
  expect((await lead.post(sample({ title: 'Lab Job', kind: 'job' }))).status).toBe(200);

  // Malformed or unsafe inputs return 400.
  for (const bad of [
    sample({ title: '   ' }),
    sample({ link: 'javascript:alert(1)' }),
    sample({ link: 'data:text/html,hi' }),
    sample({ closingDate: '2037-02-30' }),
    { ...sample(), kind: 'other' },
    {},
  ]) {
    expect((await member.post(bad)).status).toBe(400);
  }

  // Closing date strictly before today is refused (409 past).
  const past = await member.post(sample({ closingDate: '2037-03-25' }));
  expect([past.status, await past.json()]).toEqual([409, { refused: 'past' }]);

  // Newest first, visible to everyone in the chapter.
  const listed = (await member.read()).data;
  expect(
    listed?.opportunities.map(({ title, kind, postedBy }) => [title, kind, postedBy.name]),
  ).toEqual([
    ['Lab Job', 'job', 'Asta Example'],
    ['Nordic Grant', 'grant', 'Aksel Example'],
    ['Summer Biotech Intern', 'internship', 'Alma Example'],
  ]);
});

it('keeps saved bookmarks private per member and cleans them up when a member is removed', async () => {
  const [lead, alma, aksel] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.member1'),
    signedIn('alpha.coordinator'),
  ]);
  const grant = sample({ title: 'Nordic Grant', kind: 'grant' });
  expect((await lead.post(grant)).status).toBe(200);

  // Saving is idempotent and private to Alma.
  expect((await alma.save(grant.id, true)).status).toBe(200);
  expect((await alma.save(grant.id, true)).status).toBe(200);
  expect((await alma.read()).data?.opportunities[0]?.saved).toBe(true);
  expect((await aksel.read()).data?.opportunities[0]?.saved).toBe(false);
  expect((await lead.read()).data?.opportunities[0]?.saved).toBe(false);

  // Unsaving removes only Alma's bookmark.
  expect((await aksel.save(grant.id, true)).status).toBe(200);
  expect((await alma.save(grant.id, false)).status).toBe(200);
  expect((await alma.read()).data?.opportunities[0]?.saved).toBe(false);
  expect((await aksel.read()).data?.opportunities[0]?.saved).toBe(true);

  // Unknown opportunity returns 404; invalid body returns 400.
  expect((await alma.save(crypto.randomUUID(), true)).status).toBe(404);
  expect((await alma.send(`/opportunities/${grant.id}/save`, { saved: 'yes' }, 'PUT')).status).toBe(
    400,
  );

  // Re-save for Alma, then remove Alma: her private saves are deleted, while posts stay.
  at(Date.parse(thursday) + 60_000);
  const almasPost = sample({ title: 'Alma’s Course', kind: 'course' });
  expect((await alma.post(almasPost)).status).toBe(200);
  expect((await alma.save(grant.id, true)).status).toBe(200);
  expect(
    (await lead.send(`/people/${idOf('member1')}`, { status: 'removed' }, 'PATCH')).status,
  ).toBe(200);
  // Alma's post stays listed under her name for the chapter; Aksel's save stays intact.
  const after = (await aksel.read()).data?.opportunities ?? [];
  expect(after.map((item) => [item.title, item.postedBy.name, item.saved])).toEqual([
    ['Alma’s Course', 'Alma Example', false],
    ['Nordic Grant', 'Asta Example', true],
  ]);
  // Removed Alma cannot read, post, or save in the chapter anymore.
  expect((await alma.read()).status).toBe(404);
  expect((await alma.post(sample())).status).toBe(404);
  expect((await alma.save(grant.id, true)).status).toBe(404);
});

it('keeps a post listed through its closing date in the chapter time zone and drops it after', async () => {
  const [lead, alma] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);
  // Put Alpha on Europe/Copenhagen (UTC+1 in March before DST on 29 Mar 2037).
  expect((await lead.send('/settings', { timeZone: 'Europe/Copenhagen' }, 'PATCH')).status).toBe(
    200,
  );
  const closingToday = sample({ title: 'Closing Today', closingDate: '2037-03-26' });
  const closingLater = sample({ title: 'Closing Later', closingDate: '2037-03-28' });
  expect((await alma.post(closingToday)).status).toBe(200);
  at(Date.parse(thursday) + 60_000);
  expect((await alma.post(closingLater)).status).toBe(200);

  // At 22:59 UTC (23:59 Copenhagen on 26 Mar), Closing Today is still open and saveable.
  at('2037-03-26T22:59:00Z');
  expect((await alma.read()).data?.opportunities.map((o) => o.title)).toEqual([
    'Closing Later',
    'Closing Today',
  ]);
  expect((await alma.save(closingToday.id, true)).status).toBe(200);

  // At 23:00 UTC (00:00 Copenhagen on 27 Mar), Closing Today leaves the list and cannot be saved.
  at('2037-03-26T23:00:00Z');
  expect((await alma.read()).data?.opportunities.map((o) => o.title)).toEqual(['Closing Later']);
  expect((await alma.save(closingToday.id, true)).status).toBe(404);
});

it('enforces X-Expected-Member binding (412 on mismatch) and ages closing dates with days-pass', async () => {
  const [lead, alma] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);
  const todayPost = sample({ title: 'Expires Tomorrow', closingDate: '2037-03-26' });
  expect((await lead.post(todayPost)).status).toBe(200);

  // Wrong expected member gets 412 on GET, POST, and PUT.
  const wrong = { 'X-Expected-Member': idOf('coordinator') };
  expect((await alma.read(wrong)).status).toBe(412);
  expect((await alma.post(sample(), wrong)).status).toBe(412);
  expect((await alma.save(todayPost.id, true, wrong)).status).toBe(412);

  // One day passes via demo helper -> closingDate moves back 1 day -> post leaves the list.
  const pass = await ask('/api/demo/c/alpha/days-pass', {
    method: 'POST',
    headers: { ...lead.headers, ...seed },
    body: JSON.stringify({ days: 1 }),
  });
  expect(pass.status).toBe(204);
  expect((await alma.read()).data?.opportunities).toEqual([]);
});
