import { removeProposalDecisions } from './migration-fixtures';
import type { ChapterStore } from '../chapter/chapter-store';
import { runInDurableObject, evictDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { eventsSchema, scheduledEventSchema } from '@nucleate/shared';
import { clock } from '../clock';
import * as reminders from '../chapter/event-reminders';
import worker from '../index';

const origin = 'https://nucleate.test';
const path = '/api/c/alpha/events';
const store = env.CHAPTER.getByName('demo-alpha');
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
let headers: { Cookie: string };
beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2037-03-26T14:00:00Z'));
  expect(
    (
      await ask('/api/demo/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` },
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
      "INSERT INTO signups (event_id,member_id,status,created_at) VALUES ('alpha-welcome', 'member-demo-alpha.member2', 'waiting', 1)",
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

const member = (who: string) => 'member-demo-alpha.' + who;
async function session(who: string) {
  const res = await ask('/api/demo/session/alpha.' + who, {
    method: 'POST',
    headers: { Origin: origin },
  });
  return { Cookie: res.headers.getSetCookie()[0]?.split(';')[0] ?? '', Origin: origin };
}
const route = path + '/alpha-welcome';
it('binds event discovery, publications and calendar reads to the opening member without changing session cookies', async () => {
  const expected = { 'X-Expected-Member': member('member1') };
  const same = { ...headers, ...expected };
  const other = { ...(await session('member2')), ...expected };
  vi.mocked(clock.now).mockReturnValue(new Date('2037-03-28T14:00:00Z'));
  expect(await (await ask(path, { headers: same })).json()).toMatchObject({
    viewerId: member('member1'),
  });
  const publications = ['alpha-welcome', 'alpha-outline'].map(
    (id) => '/api/c/alpha/feed/publications/' + id,
  );
  for (const url of publications) {
    expect(await (await ask(url, { headers: same })).json()).toMatchObject({
      viewerId: member('member1'),
    });
  }
  for (const url of [path, route, route + '/calendar', ...publications]) {
    const read = await ask(url, { headers: same });
    expect(read.status).toBe(200);
    expect(read.headers.get('Set-Cookie')).toBeNull();
    const replaced = await ask(url, { headers: other });
    expect(replaced.status).toBe(412);
    expect(await replaced.text()).toBe('');
  }
  expect(
    (await ask('/api/session', { method: 'DELETE', headers: { ...same, Origin: origin } })).status,
  ).toBe(204);
  for (const url of [path, route, route + '/calendar', ...publications]) {
    const retired = await ask(url, { headers: same });
    expect(retired.status).toBe(401);
    expect(retired.headers.get('Set-Cookie')).toBeNull();
  }
});

async function registration(who: string, joined: boolean, expected = who, event = route) {
  return ask(event + '/signup', {
    method: 'PUT',
    headers: await session(who),
    body: JSON.stringify({ joined, expectedMember: member(expected) }),
  });
}

it('serializes the final place, preserves equal-time queue order across retries, and gives names only to the owner', async () => {
  await runInDurableObject(store, (_, { storage: { sql } }) =>
    sql.exec("UPDATE events SET capacity=2 WHERE id='alpha-welcome'").toArray(),
  );
  const who = ['member1', 'member2'];
  const results = await Promise.all(who.map((person) => registration(person, true)));
  expect(results.map((r) => r.status)).toEqual([200, 200]);
  const details = await Promise.all(
    results.map((r) => r.json<{ signup: string; attendees?: unknown }>()),
  );
  expect(details.map((e) => e.signup).sort()).toEqual(['confirmed', 'waiting']);
  expect(details.every((e) => e.attendees === undefined)).toBe(true);
  const first = who[details.findIndex((e) => e.signup === 'waiting')];
  const holder = who.find((person) => person !== first);
  if (!first || !holder) throw new Error('Expected one confirmed and one waiting member');
  await registration('member3', true);
  await registration(first, true);
  await registration(holder, false);
  await registration(holder, false);
  const status = async (person: string) =>
    (await ask(route, { headers: await session(person) })).json<{
      signup: string;
      attendees?: { id: string }[];
    }>();
  expect((await status(first)).signup).toBe('confirmed');
  expect((await status('member3')).signup).toBe('waiting');
  expect((await status('lead')).attendees?.map((a) => a.id).sort()).toEqual(
    [member('coordinator'), member(first)].sort(),
  );
  expect((await registration('member3', false, first)).status).toBe(412);
  expect((await status('member3')).signup).toBe('waiting');
  expect((await registration('member3', true, 'member3', path + '/alpha-draft')).status).toBe(404);
  expect((await registration('member3', true, 'member3', path + '/alpha-social')).status).toBe(409);
});

it('wakes on the prior local calendar day across DST and delivers one private reminder across eviction and repeated alarms', async () => {
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    sql.exec(
      "UPDATE events SET capacity = 1, starts_at = ?, ends_at = ? WHERE id='alpha-welcome'",
      Date.parse('2037-03-29T22:30:00Z'),
      Date.parse('2037-03-30T00:00:00Z'),
    );
    sql.exec("UPDATE members SET time_zone='Europe/Copenhagen' WHERE id=?", member('coordinator'));
    sql.exec(
      "UPDATE signups SET device_zone='America/Los_Angeles' WHERE event_id='alpha-welcome' AND member_id=?",
      member('coordinator'),
    );
  });
  await registration('member1', true);
  const due = Date.parse('2037-03-29T07:00:00Z');
  expect(await runInDurableObject(store, (_, { storage }) => storage.getAlarm())).toBe(due);
  const notices = async (who: string) =>
    (
      await (
        await ask('/api/c/alpha/notifications', { headers: await session(who) })
      ).json<{ notifications: { kind: string; id: string }[] }>()
    ).notifications.filter((n) => n.kind === 'event-reminder');
  vi.mocked(clock.now).mockReturnValue(new Date(due - 1));
  await runInDurableObject(store, (chapter: ChapterStore) => chapter.alarm());
  expect(await notices('coordinator')).toHaveLength(0);
  vi.mocked(clock.now).mockReturnValue(new Date(due));
  await evictDurableObject(store);
  await runInDurableObject(store, (chapter: ChapterStore) => chapter.alarm());
  await runInDurableObject(store, (chapter: ChapterStore) => chapter.alarm());
  const kept = await notices('coordinator');
  expect(kept).toHaveLength(1);
  const reminder = kept[0];
  if (!reminder) throw new Error('Expected the reminder');
  expect(await notices('member1')).toHaveLength(0);
  expect(
    await store.openNotification('demo-alpha.member1', reminder.id, member('member1')),
  ).toBeUndefined();
  expect(await store.unreadCount('demo-alpha.coordinator')).toBe(1);
  expect(
    await store.openNotification('demo-alpha.coordinator', reminder.id, member('coordinator')),
  ).toEqual({ kind: 'scheduled-event', id: 'alpha-welcome' });
  expect(await store.unreadCount('demo-alpha.coordinator')).toBe(0);
});

it('retains the next reminder across unrelated writes and recalculates it when due', async () => {
  const scans = vi.spyOn(reminders, 'remindAboutEvents');
  await registration('member1', true);
  expect(scans).toHaveBeenCalled();
  scans.mockClear();
  const preference = (generation: number) =>
    store.applyMailPreference('demo-alpha.member1', 'mention', false, generation);
  await preference(1);
  expect(scans).not.toHaveBeenCalled();

  vi.mocked(clock.now).mockReturnValue(new Date('2037-03-30T09:00:00Z'));
  await preference(2);
  expect(scans).toHaveBeenCalledOnce();
  expect(await store.unreadCount('demo-alpha.coordinator')).toBe(1);
  await preference(3);
  expect(scans).toHaveBeenCalledOnce();
});

it('expires read and unread event reminder receipts at 90 days even when the alarm is late', async () => {
  const due = Date.parse('2037-03-30T09:00:00Z');
  const expires = due + 90 * 86_400_000;
  // This chapter has no other time-based work. Its persisted alarm must name the receipt cutoff.
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    sql.exec("INSERT OR IGNORE INTO mail_off(member_id, kind) SELECT id, 'digest' FROM members");
    sql.exec("UPDATE tasks SET state = 'open', holder_id = NULL WHERE state = 'in progress'");
  });
  await registration('member1', true);
  const notices = async (who: string, unread = false) => {
    const { notifications } = await (
      await ask('/api/c/alpha/notifications' + (unread ? '?unread=1' : ''), {
        headers: await session(who),
      })
    ).json<{ notifications: { kind: string; id: string }[] }>();
    return notifications.filter((n) => n.kind === 'event-reminder').map((n) => n.id);
  };
  const count = async () =>
    (
      await ask('/api/c/alpha/notifications/count', { headers: await session('coordinator') })
    ).json();
  const wake = () => runInDurableObject(store, (chapter: ChapterStore) => chapter.alarm());
  vi.mocked(clock.now).mockReturnValue(new Date(due));
  await wake();
  expect(await runInDurableObject(store, (_, { storage }) => storage.getAlarm())).toBe(expires);
  const [unread] = await notices('coordinator');
  const [read] = await notices('member1');
  if (!unread || !read) throw new Error('Expected both reminders');
  expect(unread).not.toBe(read);
  expect(
    await store.openNotification('demo-alpha.member1', unread, member('member1')),
  ).toBeUndefined();
  expect(await store.openNotification('demo-alpha.member1', read, member('member1'))).toMatchObject(
    {
      kind: 'scheduled-event',
    },
  );

  vi.mocked(clock.now).mockReturnValue(new Date(expires - 1));
  expect(await notices('coordinator', true)).toEqual([unread]);
  expect(await count()).toEqual({ count: 1 });
  expect(await notices('member1')).toEqual([read]);
  expect(await notices('member1', true)).toEqual([]);

  vi.mocked(clock.now).mockReturnValue(new Date(expires));
  const receipts = () =>
    runInDurableObject(store, (_, { storage: { sql } }) =>
      sql.exec('SELECT id FROM event_reminders').toArray(),
    );
  expect(await receipts()).toHaveLength(2);
  expect(await notices('coordinator')).toEqual([]);
  expect(await notices('coordinator', true)).toEqual([]);
  expect(await notices('member1')).toEqual([]);
  expect(await count()).toEqual({ count: 0 });
  expect(
    await store.openNotification('demo-alpha.coordinator', unread, member('coordinator')),
  ).toBeUndefined();
  await wake();
  await evictDurableObject(store);
  await wake();
  expect(await receipts()).toEqual([]);
  expect(await notices('coordinator')).toEqual([]);
});

it('releases future places after a pause and excludes cancelled and inactive members at reminder time', async () => {
  await runInDurableObject(store, (_, { storage: { sql } }) =>
    sql.exec("UPDATE events SET capacity=1 WHERE id='alpha-welcome'").toArray(),
  );
  await registration('member1', true);
  await registration('member2', true);
  await registration('member1', false);
  const paused = await ask('/api/c/alpha/people/' + member('coordinator'), {
    method: 'PATCH',
    headers: await session('lead'),
    body: JSON.stringify({ status: 'paused' }),
  });
  expect(paused.status).toBe(200);
  const detail = await (
    await ask(route, { headers: await session('member2') })
  ).json<{ signup: string }>();
  expect(detail.signup).toBe('confirmed');
  const oldView = await ask(route, {
    headers: { ...(await session('member2')), 'X-Expected-Member': member('lead') },
  });
  expect(oldView.status).toBe(412);
  expect(await oldView.text()).toBe('');
  vi.mocked(clock.now).mockReturnValue(new Date('2037-03-30T12:00:00Z'));
  await runInDurableObject(store, (chapter: ChapterStore) => chapter.alarm());
  expect(
    await runInDurableObject(store, (_, { storage: { sql } }) =>
      sql.exec<{ member_id: string }>('SELECT member_id FROM event_reminders').toArray(),
    ),
  ).toEqual([{ member_id: member('member2') }]);
});

it('keeps the signup device clock through retry and promotion, and uses the chapter clock for older rows', async () => {
  const zone = 'America/Los_Angeles';
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    sql.exec(
      "UPDATE events SET capacity=1,starts_at=?,ends_at=? WHERE id='alpha-welcome'",
      Date.parse('2037-03-30T00:30:00Z'),
      Date.parse('2037-03-30T02:00:00Z'),
    );
  });
  const changed = await ask('/api/c/alpha/settings', {
    method: 'PATCH',
    headers: await session('lead'),
    body: JSON.stringify({ timeZone: 'Europe/Copenhagen' }),
  });
  expect(changed.status).toBe(200);
  const detail = async (who: string) =>
    (await ask(route, { headers: await session(who) })).json<{
      signup: string | null;
      signupZone?: string;
    }>();
  const alarm = () => runInDurableObject(store, (_, { storage }) => storage.getAlarm());
  expect(await alarm()).toBe(Date.parse('2037-03-29T07:00:00Z'));
  const register = async (deviceZone: string) =>
    ask(route + '/signup', {
      method: 'PUT',
      headers: await session('member1'),
      body: JSON.stringify({ expectedMember: member('member1'), joined: true, deviceZone }),
    });
  expect((await register('Unknown/Zone')).status).toBe(400);
  expect((await register(zone)).status).toBe(200);
  expect((await register('Asia/Tokyo')).status).toBe(200);
  expect((await detail('member1')).signup).toBe('waiting');
  await registration('coordinator', false);
  const promoted = await detail('member1');
  expect(promoted.signup).toBe('confirmed');
  expect(promoted).not.toHaveProperty('signupZone');
  const listed = await (
    await ask(path, { headers: await session('member1') })
  ).json<{ upcoming: { id: string; signupZone?: string }[] }>();
  expect(listed.upcoming.find((e) => e.id === 'alpha-welcome')).not.toHaveProperty('signupZone');
  const due = Date.parse('2037-03-28T16:00:00Z');
  expect(await runInDurableObject(store, (_, { storage }) => storage.getAlarm())).toBe(due);
  vi.mocked(clock.now).mockReturnValue(new Date(due));
  await runInDurableObject(store, (chapter: ChapterStore) => chapter.alarm());
  expect(await store.unreadCount('demo-alpha.member1')).toBe(1);
});

it.each(['removal', 'upgrade'])(
  'erases every retained signup zone on %s and preserves attendance',
  async (when) => {
    await runInDurableObject(store, (_, { storage: { sql } }) => {
      // A data migration uses the database clock. Make these retained rows historical for both clocks.
      const cutoff = Math.min(Date.now(), clock.now().getTime());
      sql.exec("UPDATE events SET starts_at=? WHERE id='alpha-welcome'", cutoff);
      sql.exec(
        "UPDATE events SET starts_at=?,ends_at=? WHERE id='alpha-social'",
        cutoff - 7_200_000,
        cutoff - 3_600_000,
      );
      for (const [event, status] of [
        ['alpha-welcome', 'waiting'],
        ['alpha-social', 'confirmed'],
      ] as const) {
        sql.exec(
          'INSERT INTO signups(event_id,member_id,status,created_at,device_zone) VALUES(?,?,?,1,?)',
          event,
          member('member1'),
          status,
          'America/Los_Angeles',
        );
      }
      sql.exec(
        "UPDATE signups SET device_zone='Europe/Copenhagen' WHERE member_id=?",
        member('coordinator'),
      );
      if (when === 'upgrade') {
        sql.exec("UPDATE members SET status='removed' WHERE id=?", member('member1'));
        // Replay migrations following 0029, the last schema before erasure applied to historical signups.
        removeProposalDecisions(sql);
        sql.exec('DELETE FROM __drizzle_migrations WHERE created_at > ?', 1796193434620);
      }
    });
    if (when === 'upgrade') await evictDurableObject(store);
    else {
      const removed = await ask('/api/c/alpha/people/' + member('member1'), {
        method: 'PATCH',
        headers: await session('lead'),
        body: JSON.stringify({ status: 'removed' }),
      });
      expect(removed.status).toBe(200);
    }
    const rows = await runInDurableObject(store, (_, { storage: { sql } }) => ({
      kept: sql
        .exec(
          'SELECT event_id,status,created_at,device_zone FROM signups WHERE member_id=? ORDER BY event_id',
          member('member1'),
        )
        .toArray(),
      other: sql
        .exec(
          "SELECT device_zone FROM signups WHERE event_id='alpha-welcome' AND member_id=?",
          member('coordinator'),
        )
        .one(),
    }));
    expect(rows.kept).toEqual([
      { event_id: 'alpha-social', status: 'confirmed', created_at: 1, device_zone: null },
      { event_id: 'alpha-welcome', status: 'waiting', created_at: 1, device_zone: null },
    ]);
    expect(rows.other.device_zone).toBe('Europe/Copenhagen');
  },
);

it('releases future places left by inactive members on upgrade, promotes in FIFO order and leaves history intact', async () => {
  const now = Date.now();
  vi.mocked(clock.now).mockReturnValue(new Date(now));
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    sql.exec(
      "UPDATE events SET capacity=2,starts_at=?,ends_at=? WHERE id='alpha-welcome'",
      now + 172_800_000,
      now + 176_400_000,
    );
    sql.exec(
      "UPDATE events SET starts_at=?,ends_at=? WHERE id='alpha-social'",
      now - 172_800_000,
      now - 169_200_000,
    );
    sql.exec(
      "UPDATE events SET starts_at=?,ends_at=? WHERE id='alpha-poster'",
      now + 432_000_000,
      now + 435_600_000,
    );
    sql.exec("UPDATE members SET status='removed' WHERE id=?", member('coordinator'));
    sql.exec("UPDATE members SET status='paused' WHERE id=?", member('member1'));
    const add = (event: string, who: string, status: string, at: number) =>
      sql.exec(
        'INSERT INTO signups(event_id,member_id,status,created_at) VALUES(?,?,?,?)',
        event,
        member(who),
        status,
        at,
      );
    add('alpha-welcome', 'member1', 'confirmed', 1);
    add('alpha-welcome', 'member3', 'waiting', 11);
    add('alpha-welcome', 'lead', 'waiting', 11);
    add('alpha-welcome', 'member2', 'waiting', 10);
    add('alpha-poster', 'member1', 'waiting', 1);
    add('alpha-social', 'coordinator', 'confirmed', 1);
    add('alpha-social', 'member1', 'waiting', 2);
    // This store last woke on 0030, before inactive future registrations were reconciled.
    removeProposalDecisions(sql);
    sql.exec('DELETE FROM __drizzle_migrations WHERE created_at > ?', 1796198527355);
  });
  const readRows = () =>
    runInDurableObject(store, (_, { storage: { sql } }) =>
      sql
        .exec(
          'SELECT event_id,member_id,status,created_at FROM signups ORDER BY event_id,created_at,rowid',
        )
        .toArray(),
    );
  const before = await readRows();
  const history = before.filter((row) => row.event_id === 'alpha-social');
  await evictDurableObject(store);
  const owner = await (
    await ask(route, { headers: await session('lead') })
  ).json<{ placesLeft: number; attendees: { id: string }[] }>();
  expect(owner.placesLeft).toBe(0);
  expect(owner.attendees.map((p) => p.id).sort()).toEqual([member('member2'), member('member3')]);
  const after = await readRows();
  expect(after.filter((row) => row.event_id === 'alpha-social')).toEqual(history);
  expect(
    after
      .filter((row) => row.event_id !== 'alpha-social')
      .some(
        (row) => row.member_id === member('member1') || row.member_id === member('coordinator'),
      ),
  ).toBe(false);
  expect(
    after.find((row) => row.event_id === 'alpha-welcome' && row.member_id === member('lead'))
      ?.status,
  ).toBe('waiting');
  await evictDurableObject(store);
  expect(await readRows()).toEqual(after);
});
