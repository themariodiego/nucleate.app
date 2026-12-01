import { notificationsSchema, playbooksSchema, versionsSchema } from '@nucleate/shared';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import worker from '../index';

const origin = 'https://nucleate.test';
const at = '/api/c/alpha/playbooks';
const room = at + '/demo-alpha-meetup';
const fields = {
  title: 'Desk setup',
  category: 'Events',
  purpose: 'Open the room.',
  body: '## Start\nUnlock the door.',
};
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
async function as(person: string) {
  const door = await ask('/api/demo/session/alpha.' + person, {
    method: 'POST',
    headers: { Origin: origin },
  });
  const cookie = (door.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';
  return (path: string, method = 'GET', body?: unknown) =>
    ask(path, {
      method,
      headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
}
beforeEach(async () => {
  expect(
    (
      await ask('/api/demo/reset', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + env.SEED_TOKEN },
      })
    ).status,
  ).toBe(204);
});

it('preserves the original snapshot, refuses stale edits and restores every field as a new version', async () => {
  const lead = await as('lead');
  const history = async () => versionsSchema.parse(await (await lead(room + '/versions')).json());
  const [first] = await history();
  if (!first) throw new Error('Missing starting version');
  expect(first).toMatchObject({ version: 1, title: 'Prepare a meetup room' });
  expect((await lead(room, 'PUT', { base: 1, content: fields })).status).toBe(200);
  expect(
    (await lead(room, 'PUT', { base: 1, content: { ...fields, title: 'Stale' } })).status,
  ).toBe(409);
  expect((await lead(room, 'PUT', { base: 2, restore: 5 })).status).toBe(404);
  expect((await lead(room, 'PUT', { base: 2, restore: 1 })).status).toBe(200);
  expect(await history()).toMatchObject([
    first,
    { ...fields, version: 2 },
    { ...first, version: 3 },
  ]);
});

it('enforces authoring roles and refuses bad content before publishing', async () => {
  const member = await as('member1');
  const coord = await as('coordinator');
  const id = crypto.randomUUID();
  expect((await member(at, 'POST', { id, content: fields })).status).toBe(403);
  expect((await member(room, 'PUT', { base: 1, content: fields })).status).toBe(403);
  expect((await member(room + '/versions')).status).toBe(403);
  expect((await coord(at, 'POST', { id, content: { ...fields, body: ' ' } })).status).toBe(400);
  const draft = { id, content: fields };
  expect((await coord(at, 'POST', draft)).status).toBe(200);
  expect((await coord(at, 'POST', draft)).status).toBe(200);
  const guides = playbooksSchema.parse(await (await coord(at)).json());
  expect(guides.filter((g) => g.id === id)).toMatchObject([
    { ...fields, owner: 'Aksel Example', version: 1 },
  ]);
});

it('notifies only the owner, counts a replay once and opens the notice only for its recipient', async () => {
  const [member, owner, other] = await Promise.all([as('member1'), as('coordinator'), as('lead')]);
  const body = { id: crypto.randomUUID(), body: 'Check the seats.' };
  for (let i = 0; i < 2; i++)
    expect((await member(room + '/suggestions', 'PUT', body)).status).toBe(204);
  const notes = '/api/c/alpha/notifications';
  const received = notificationsSchema.parse(await (await owner(notes)).json()).notifications;
  const suggestions = received.filter((n) => n.kind === 'suggestion');
  expect(suggestions).toHaveLength(1);
  const [notice] = suggestions;
  if (!notice) throw new Error('Missing suggestion notification');
  const { id } = notice;
  expect((await other(notes + '/' + id + '/read', 'POST')).status).toBe(404);
  expect(await (await owner(notes + '/count')).json()).toEqual({ count: 1 });
  expect(await (await owner(notes + '/' + id + '/read', 'POST')).json()).toEqual({
    subject: { kind: 'playbook', id: 'demo-alpha-meetup' },
  });
  expect(await (await owner(notes + '/count')).json()).toEqual({ count: 0 });
  expect(await (await owner(room + '/suggestions')).json()).toMatchObject([{ body: body.body }]);
  expect(await (await other(room + '/suggestions')).json()).toEqual([]);
});

it('records each publication actor and restore source, rejects lookalike retries and preserves unknown legacy attribution', async () => {
  const lead = await as('lead');
  const coord = await as('coordinator');
  const id = crypto.randomUUID();
  const guide = at + '/' + id;
  const before = Date.now();
  expect((await lead(at, 'POST', { id, content: fields })).status).toBe(200);
  const revised = { ...fields, body: 'Change the seating.' };
  expect((await coord(guide, 'PUT', { base: 1, content: revised })).status).toBe(200);
  expect((await coord(guide, 'PUT', { base: 1, content: revised })).status).toBe(200);
  expect((await lead(guide, 'PUT', { base: 1, content: revised })).status).toBe(409);
  expect((await lead(guide, 'PUT', { base: 2, restore: 1 })).status).toBe(200);
  expect((await lead(guide, 'PUT', { base: 2, content: fields })).status).toBe(409);
  expect((await lead(guide, 'PUT', { base: 2, restore: 1 })).status).toBe(200);
  const history = (await (await lead(guide + '/versions')).json()) as {
    publication: { at: string };
  }[];
  expect(history).toMatchObject([
    { version: 1, publication: { by: 'member-demo-alpha.lead', restoredFrom: null } },
    { version: 2, publication: { by: 'member-demo-alpha.coordinator', restoredFrom: null } },
    { version: 3, publication: { by: 'member-demo-alpha.lead', restoredFrom: 1 } },
  ]);
  for (const entry of history)
    expect(Date.parse(entry.publication.at)).toBeWithin(before, Date.now() + 1);
  expect(await (await lead(room + '/versions')).json()).toMatchObject([
    { version: 1, publication: null },
  ]);
});
