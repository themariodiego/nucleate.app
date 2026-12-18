import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, vi } from 'vitest';
import { perksSchema, type NewPerk } from '@nucleate/shared/perks';
import { clock } from '../clock';
import worker from '../index';

// Perks (story 8.5). The clock is the server's one clock, which these tests set. Alpha is on UTC;
// its lead, Asta, gives XP here by her corrections, and starts a season where one is needed.

const origin = 'https://nucleate.test';
const thursday = '2037-03-26T09:00:00Z';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
const [alma, aksel] = [idOf('member1'), idOf('coordinator')];
const at = (moment: string | number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(moment));
};
const perk = (name: string, rule: NewPerk['rule']): NewPerk => ({
  id: crypto.randomUUID(),
  name,
  what: `${name}, for good work.`,
  rule,
});

/** A browser signed in as one of Alpha's demo people, and what it asks of Perks. */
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
  const send = (path: string, body: unknown = {}, method = 'POST') =>
    ask('/api/c/alpha' + path, { method, headers, body: JSON.stringify(body) });
  const perks = async () =>
    perksSchema.parse(await (await ask('/api/c/alpha/perks', { headers })).json());
  return {
    send,
    perks,
    list: (asked: unknown) => send('/perks', asked),
    askFor: (id: string) => send(`/perks/${id}/request`, {}, 'PUT'),
    confirm: (id: string) => send(`/perk-requests/${id}/confirm`),
    /** Each perk as it reads to the asker: its name, whether they qualify, and their request. */
    async read() {
      return (await perks()).perks.map(
        ({ name, qualifies, mine }) =>
          `${name} ${qualifies ? 'qualifies' : 'not'} ${mine ? (mine.confirmed ? `confirmed by ${mine.confirmed.by.name}` : 'asked') : '-'}`,
      );
    },
    give: (member: string, xp: number) =>
      send(
        `/people/${member}/xp-corrections/${crypto.randomUUID()}`,
        { xp, reason: 'Ran the stand' },
        'PUT',
      ),
  };
}

/** Alpha's lead Asta, Alma, a member, and Aksel, a coordinator, each signed in. */
const threeOfAlpha = () =>
  Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1'), signedIn('alpha.coordinator')]);

beforeEach(async () => {
  vi.restoreAllMocks();
  at(thursday);
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('lets a lead list a perk by role or by season XP, once under its id, and nobody else', async () => {
  const [asta, one, aksels] = await threeOfAlpha();
  const summit = perk('Summit ticket', { by: 'role', role: 'coordinator' });
  expect((await asta.list(summit)).status).toBe(200);
  // Sent again, it is the one perk; other words under its id are refused, and say why.
  expect((await asta.list(summit)).status).toBe(200);
  const changed = await asta.list({ ...summit, name: 'Summit pass' });
  expect([changed.status, await changed.json()]).toEqual([409, { refused: 'changed' }]);
  at(Date.parse(thursday) + 60_000);
  expect((await asta.list(perk('Lab tour', { by: 'xp', xp: 50 }))).status).toBe(200);
  for (const nobody of [one, aksels])
    expect((await nobody.list(perk('Mine', { by: 'xp', xp: 1 }))).status).toBe(403);
  for (const wrong of [{ ...summit, rule: { by: 'xp', xp: 0 } }, { ...summit, name: '' }, {}])
    expect((await asta.list({ ...wrong, id: crypto.randomUUID() })).status).toBe(400);
  // Everyone reads every perk, newest first, with its rule.
  expect((await one.perks()).perks.map(({ name, rule }) => [name, rule])).toEqual([
    ['Lab tour', { by: 'xp', xp: 50 }],
    ['Summit ticket', { by: 'role', role: 'coordinator' }],
  ]);
});

it('qualifies a member by the very role a perk names, and by XP in the season that runs alone', async () => {
  const [asta, one, aksels] = await threeOfAlpha();
  await asta.list(perk('Summit ticket', { by: 'role', role: 'coordinator' }));
  const tour = perk('Lab tour', { by: 'xp', xp: 50 });
  await asta.list(tour);
  // Listed at the one moment, they read by name.
  // XP before any season counts for none.
  await asta.give(alma, 80);
  expect(await one.read()).toEqual(['Lab tour not -', 'Summit ticket not -']);
  expect((await one.perks()).season).toBeNull();
  const refused = await one.askFor(tour.id);
  expect([refused.status, await refused.json()]).toEqual([409, { refused: 'not-qualified' }]);
  // A season to come counts nothing yet; once it runs, only what is earned in it.
  const spring = { id: crypto.randomUUID(), name: 'Spring push', last: '2037-04-25' };
  await asta.send('/rank/seasons', { ...spring, first: '2037-03-27' });
  expect((await one.perks()).season).toBeNull();
  at('2037-03-27T10:00:00Z');
  await asta.give(alma, 49);
  expect((await one.perks()).season).toEqual({ xp: 49 });
  expect(await one.read()).toEqual(['Lab tour not -', 'Summit ticket not -']);
  await asta.give(alma, 1);
  expect(await one.read()).toEqual(['Lab tour qualifies -', 'Summit ticket not -']);
  // The coordinator's role is the one Summit ticket names; a lead's is not.
  expect(await aksels.read()).toEqual(['Lab tour not -', 'Summit ticket qualifies -']);
  expect(await asta.read()).toEqual(['Lab tour not -', 'Summit ticket not -']);
});

it('takes a request once, shows it to the leads who may confirm it, and keeps the first confirmation', async () => {
  const [asta, one, aksels] = await threeOfAlpha();
  const summit = perk('Summit ticket', { by: 'role', role: 'coordinator' });
  await asta.list(summit);
  expect((await aksels.askFor(summit.id)).status).toBe(200);
  expect((await aksels.askFor(summit.id)).status).toBe(200);
  expect((await one.askFor(crypto.randomUUID())).status).toBe(404);
  expect(await aksels.read()).toEqual(['Summit ticket qualifies asked']);
  // Only a lead is told the requests; a member and the coordinator who asked are not.
  for (const member of [one, aksels]) expect((await member.perks()).requests).toEqual([]);
  const [request] = (await asta.perks()).requests;
  expect(request).toMatchObject({ perk: 'Summit ticket', member: { id: aksel }, confirmed: null });
  const id = request?.id ?? '';
  for (const nobody of [one, aksels]) expect((await nobody.confirm(id)).status).toBe(403);
  expect((await asta.confirm(crypto.randomUUID())).status).toBe(404);
  at('2037-03-26T10:00:00Z');
  expect((await asta.confirm(id)).status).toBe(200);
  at('2037-03-26T11:00:00Z');
  expect((await asta.confirm(id)).status).toBe(200);
  expect((await asta.perks()).requests[0]?.confirmed).toEqual({
    at: '2037-03-26T10:00:00.000Z',
    by: { id: idOf('lead'), name: 'Asta Example', photo: null },
  });
  expect(await aksels.read()).toEqual(['Summit ticket qualifies confirmed by Asta Example']);
});

it('never lets a lead confirm their own request, which another lead is told', async () => {
  const asta = await signedIn('alpha.lead');
  const leads = perk('Lead lunch', { by: 'role', role: 'lead' });
  await asta.list(leads);
  await asta.askFor(leads.id);
  expect((await asta.perks()).requests).toEqual([]);
  // A second lead of Alpha, made so by Asta, is told it and may confirm it.
  expect((await asta.send(`/people/${alma}`, { role: 'lead' }, 'PATCH')).status).toBe(200);
  const almas = await signedIn('alpha.member1');
  const [request] = (await almas.perks()).requests;
  expect(request?.member.name).toBe('Asta Example');
  expect((await asta.confirm(request?.id ?? '')).status).toBe(403);
  expect((await almas.confirm(request?.id ?? '')).status).toBe(200);
});

it('answers only the member the tab was opened as', async () => {
  const asta = await signedIn('alpha.lead');
  const headers = { 'X-Expected-Member': alma };
  const cookie = await ask('/api/demo/session/alpha.lead', {
    method: 'POST',
    headers: { Origin: origin },
  });
  const sent = await ask('/api/c/alpha/perks', {
    headers: {
      ...headers,
      Origin: origin,
      Cookie: cookie.headers.getSetCookie()[0]?.split(';')[0] ?? '',
    },
  });
  expect(sent.status).toBe(412);
  expect((await asta.perks()).perks).toEqual([]);
});
