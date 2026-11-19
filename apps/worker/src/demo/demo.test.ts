import { chapterListSchema, rosterSchema } from '@nucleate/shared';
import { env, exports } from 'cloudflare:workers';
import { afterEach, expect, it, vi } from 'vitest';
import worker from '../index';
import { demoChapters } from './demo-data';

const seedToken = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const address = (path: string) => `https://nucleate.test/api/demo${path}`;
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

it('signs in demo people only, and nobody before the demo data is loaded', async () => {
  const door = (person: string) =>
    demo(`/session/${person}`, { method: 'POST', headers: seedToken });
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

it.each([undefined, { Authorization: 'Bearer wrong' }])(
  'refuses a caller without the seed token',
  async (headers) => {
    const init = headers ? { headers } : {};
    expect((await demo('/chapters', init)).status).toBe(401);
    expect((await rosterOf('alpha', init)).status).toBe(401);
    expect((await demo('/reset', { method: 'POST', ...init })).status).toBe(401);
    expect((await demo('/session/alpha.lead', { method: 'POST', ...init })).status).toBe(401);
  },
);

it('does not exist outside the local environment', async () => {
  const requests = [
    new Request(address('/chapters'), { headers: seedToken }),
    new Request(address('/chapters/alpha/roster'), { headers: seedToken }),
    new Request(address('/reset'), { method: 'POST', headers: seedToken }),
    new Request(address('/session/alpha.lead'), { method: 'POST', headers: seedToken }),
  ];

  for (const request of requests) {
    expect((await worker.fetch(request, { ...env, ENVIRONMENT: 'production' })).status).toBe(404);
    expect((await worker.fetch(request, { ...env, SEED_TOKEN: '' })).status).toBe(404);
  }
});
