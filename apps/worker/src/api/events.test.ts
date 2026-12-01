import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { eventsSchema, scheduledEventSchema } from '@nucleate/shared';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const path = '/api/c/alpha/events';
const store = env.CHAPTER.getByName('demo-alpha');
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
let headers: HeadersInit;
beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-03-26T14:00:00Z'));
  expect(
    (
      await ask('/api/demo/reset', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + env.SEED_TOKEN },
      })
    ).status,
  ).toBe(204);
  const door = await ask('/api/demo/session/alpha.member1', {
    method: 'POST',
    headers: { Origin: origin },
  });
  headers = { Cookie: door.headers.getSetCookie()[0]?.split(';')[0] ?? '' };
});

afterEach(() => vi.restoreAllMocks());

it('lists published events through their end, with confirmed places only', async () => {
  const events = async () => eventsSchema.parse(await (await ask(path, { headers })).json());
  const detail = async () =>
    scheduledEventSchema.parse(await (await ask(path + '/alpha-welcome', { headers })).json());
  const { upcoming, past } = await events();
  expect(upcoming.map((event) => event.id)).toEqual(['alpha-welcome', 'alpha-poster']);
  expect(past.map((event) => event.id)).toEqual(['alpha-social']);
  const welcome = await detail();
  expect(welcome.placesLeft).toBe(3);
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    sql.exec(
      "INSERT INTO signups VALUES ('alpha-welcome', 'member-demo-alpha.member2', 'waiting', 1)",
    );
  });
  expect((await detail()).placesLeft).toBe(3);
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    sql.exec("UPDATE events SET capacity = 1 WHERE id = 'alpha-welcome'");
  });
  expect((await detail()).placesLeft).toBe(0);
  vi.mocked(clock.now).mockReturnValue(new Date(new Date(welcome.endsAt).getTime() - 1));
  expect((await events()).upcoming[0]?.id).toBe('alpha-welcome');
  vi.mocked(clock.now).mockReturnValue(new Date(welcome.endsAt));
  expect((await events()).past[0]?.id).toBe('alpha-welcome');
});

it('serves the same UTC event as a calendar attachment and withholds unpublished events', async () => {
  const file = await ask(path + '/alpha-welcome/calendar', { headers });
  expect(file.headers.get('Content-Type')).toMatch(/^text\/calendar; charset=utf-8/i);
  expect(file.headers.get('Content-Disposition')).toMatch(/^attachment; filename="[^"]+\.ics"$/);
  for (const id of ['alpha-draft', 'missing', 'beta-welcome']) {
    for (const suffix of ['', '/calendar'])
      expect((await ask(path + '/' + id + suffix, { headers })).status).toBe(404);
  }
  for (const suffix of ['', '/alpha-welcome', '/alpha-welcome/calendar'])
    expect((await ask(path + suffix)).status).toBe(401);
});
