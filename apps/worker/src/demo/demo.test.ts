import { rosterSchema } from '@nucleate/shared';
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import worker from '../index';

const seedToken = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const demo = (path: string, init?: RequestInit) =>
  exports.default.fetch(`https://nucleate.test/api/demo${path}`, init);

async function resetAndReadRoster() {
  const reset = await demo('/reset', { method: 'POST', headers: seedToken });
  expect(reset.status).toBe(204);
  return rosterSchema.parse(await (await demo('/roster', { headers: seedToken })).json());
}

it('loads Alpha and Beta, each with a lead, a coordinator and three members', async () => {
  const roster = await resetAndReadRoster();

  expect(roster.map((chapter) => chapter.name)).toEqual(['Alpha', 'Beta']);
  for (const chapter of roster) {
    const roles = chapter.members.map((member) => member.role).sort();
    expect(roles).toEqual(['coordinator', 'lead', 'member', 'member', 'member']);
  }
});

it('keeps each chapter’s people in that chapter’s store', async () => {
  const [alpha, beta] = await resetAndReadRoster();

  expect(alpha?.members.every((member) => member.name.endsWith(' Example'))).toBe(true);
  expect(beta?.members.every((member) => member.name.endsWith(' Sample'))).toBe(true);
});

it('gives the same demo data when it is reset twice', async () => {
  const first = await resetAndReadRoster();

  expect(await resetAndReadRoster()).toEqual(first);
});

it('holds only invented people on a reserved test domain', async () => {
  await resetAndReadRoster();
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
    expect((await demo('/roster', init)).status).toBe(401);
    expect((await demo('/reset', { method: 'POST', ...init })).status).toBe(401);
  },
);

it('does not exist outside the local environment', async () => {
  const request = new Request('https://nucleate.test/api/demo/roster', { headers: seedToken });

  expect((await worker.fetch(request, { ...env, ENVIRONMENT: 'production' })).status).toBe(404);
  expect((await worker.fetch(request, { ...env, SEED_TOKEN: '' })).status).toBe(404);
});
