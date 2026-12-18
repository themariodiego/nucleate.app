import type { MailKind } from '@nucleate/shared';
import worker from '../index';
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ChapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import { resetDemoData } from '../demo/demo';

const alpha = () => env.CHAPTER.getByName('demo-alpha');
const beta = () => env.CHAPTER.getByName('demo-beta');
const recipient = 'demo-alpha.member1';
const member = 'member-' + recipient;
const lead = 'demo-alpha.lead';
const task = 'demo-alpha-task-1';
const sunday = new Date('2099-03-22T10:00:00Z');
const monday = new Date('2099-03-23T09:00:00Z');
const mail = async () =>
  (
    await env.DIRECTORY.prepare(
      'SELECT id, message FROM outbox WHERE "to" = ? AND message IS NOT NULL ORDER BY rowid',
    )
      .bind('alpha.member1@nucleate.test')
      .all<{ id: string; message: string }>()
  ).results;
const mention = () => alpha().addComment(lead, task, 'Thanks @[' + member + ']', clock.now());

beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(sunday);
  await env.DIRECTORY.exec('DELETE FROM outbox');
  await resetDemoData(env, sunday);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('persists pending mail across eviction, retries a transport failure, and acknowledges a delivery exactly once', async () => {
  await mention();
  await evictDurableObject(alpha());
  expect(await alpha().unreadCount(recipient)).toBe(1);
  // A directory outage at handoff. The active member's chapter still has the committed mention.
  await env.DIRECTORY.exec(
    "CREATE TRIGGER mail_down BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT, 'outbox unavailable'); END",
  );
  try {
    expect(await runDurableObjectAlarm(alpha())).toBe(true);
    expect(await mail()).toHaveLength(0);
  } finally {
    await env.DIRECTORY.exec('DROP TRIGGER mail_down');
  }
  const snapshot = () =>
    runInDurableObject(alpha(), (_: ChapterStore, { storage }) =>
      storage.sql
        .exec<{
          id: string;
          member_id: string;
          kind: string;
          path: string;
          message: string;
          created_at: number;
        }>('SELECT * FROM mail_queue')
        .one(),
    );
  const pending = await snapshot();
  vi.mocked(clock.now).mockReturnValue(new Date(sunday.getTime() + 60_000));
  expect(await runDurableObjectAlarm(alpha())).toBe(true);
  expect(await mail()).toHaveLength(1);
  // Simulate a lost reply after the directory committed, then expiry of the visible inbox row.
  await env.DIRECTORY.exec('DELETE FROM outbox');
  await runInDurableObject(alpha(), (_: ChapterStore, { storage }) =>
    storage.sql
      .exec(
        'INSERT INTO mail_queue (id,member_id,kind,path,message,created_at) VALUES (?,?,?,?,?,?)',
        pending.id,
        pending.member_id,
        pending.kind,
        pending.path,
        pending.message,
        pending.created_at,
      )
      .toArray(),
  );
  expect(await runDurableObjectAlarm(alpha())).toBe(true);
  expect(await mail()).toHaveLength(0);
});

it('drops pending mail when a member unsubscribes or is paused, even if they later resume', async () => {
  await mention();
  await alpha().changeMailPreference(recipient, 'mention', false);
  await alpha().changeMailPreference(recipient, 'mention', true);
  await runDurableObjectAlarm(alpha());
  expect(await mail()).toHaveLength(0);
  await mention();
  await alpha().changeMember(lead, member, { status: 'paused' }, sunday);
  await alpha().changeMember(lead, member, { status: 'active' }, sunday);
  await runDurableObjectAlarm(alpha());
  expect(await mail()).toHaveLength(0);
  expect(await alpha().unreadCount(recipient)).toBe(2);
  const [notice] = (await alpha().notificationsFor(recipient))?.notifications ?? [];
  expect(await alpha().openNotification(lead, notice?.id ?? '', 'member-' + lead)).toBeUndefined();
  expect(
    await beta().openNotification(recipient, notice?.id ?? '', 'member-' + recipient),
  ).toBeUndefined();
  expect(await alpha().unreadCount(recipient)).toBe(2);
});

it('on upgrade schedules existing members before a later nudge and keeps an earlier outstanding wake', async () => {
  const profile = await alpha().profileOf(recipient);
  if (!profile) throw new Error('Missing demo member');
  await alpha().saveProfile(recipient, { ...profile, timeZone: 'Asia/Kathmandu' }, sunday);
  // Recreate the previous version's single alarm from an actual held task. The Thursday
  // deadline makes its first nudge due on Tuesday; the member's digest is due on Monday.
  for (const person of await alpha().listMembers()) {
    await alpha().changeMailPreference(person.userId, 'digest', false);
  }
  const held = await alpha().startTask(
    lead,
    {
      title: 'Prepare the demo hall',
      why: 'Welcome the chapter.',
      done: 'The hall is ready.',
      state: 'open',
      size: 'small',
      due: '2099-03-26',
      teamId: null,
      playbookId: null,
    },
    sunday,
  );
  if (!held || 'refused' in held) throw new Error('Missing task for the nudge');
  await alpha().claimTask(recipient, held.id, sunday);
  const tuesday = Date.parse('2099-03-24T09:00:00Z');
  await runInDurableObject(alpha(), async (_: ChapterStore, { storage }) => {
    expect(await storage.getAlarm()).toBe(tuesday);
    storage.sql.exec("DELETE FROM mail_off WHERE kind = 'digest'");
  });
  const morning = Date.parse('2099-03-23T03:15:00Z');
  for (const previous of [tuesday, morning - 60_000]) {
    await runInDurableObject(alpha(), async (_: ChapterStore, { storage }) => {
      storage.sql.exec('DELETE FROM digest_schedule');
      await storage.setAlarm(previous);
    });
    await evictDurableObject(alpha());
    await runInDurableObject(alpha(), async (_: ChapterStore, { storage }) => {
      expect(
        storage.sql
          .exec('SELECT due_at FROM digest_schedule WHERE member_id = ?', member)
          .toArray(),
      ).toEqual([{ due_at: morning }]);
      expect(await storage.getAlarm()).toBe(Math.min(morning, previous));
    });
  }
  vi.mocked(clock.now).mockReturnValue(new Date(morning - 1));
  await runDurableObjectAlarm(alpha());
  expect(await mail()).toHaveLength(0);
  vi.mocked(clock.now).mockReturnValue(new Date(morning));
  await runDurableObjectAlarm(alpha());
  expect((await mail()).map(({ message }) => JSON.parse(message) as unknown)).toMatchObject([
    { kind: 'digest', summary: 'Week of Mon 23 Mar · 09:00 Asia/Kathmandu' },
  ]);
});

it('an idle chapter wakes without a visit on Monday and never sends a digest to an opted-out member', async () => {
  await alpha().changeMailPreference(recipient, 'digest', false);
  await evictDurableObject(alpha());
  vi.mocked(clock.now).mockReturnValue(monday);
  expect(await runDurableObjectAlarm(alpha())).toBe(true);
  expect(await mail()).toHaveLength(0);
  const delivered = () =>
    env.DIRECTORY.prepare(
      "SELECT count(*) AS n FROM outbox WHERE json_extract(message, '$.kind') = 'digest'",
    ).first<number>('n');
  const count = await delivered();
  expect(count).toBeGreaterThan(0);
  expect(await runDurableObjectAlarm(alpha())).toBe(true);
  expect(await delivered()).toBe(count);
});

it('a local seed can replay a demo Monday without an old inbox row blocking delivery', async () => {
  vi.mocked(clock.now).mockReturnValue(monday);
  await runDurableObjectAlarm(alpha());
  expect(await mail()).toHaveLength(1);
  vi.mocked(clock.now).mockReturnValue(sunday);
  await resetDemoData(env, sunday);
  vi.mocked(clock.now).mockReturnValue(monday);
  await runDurableObjectAlarm(alpha());
  const receipts = await env.DIRECTORY.prepare('SELECT id FROM mail_receipts WHERE user_id = ?')
    .bind(recipient)
    .all();
  expect(receipts.results).toHaveLength(1);
  expect(await mail()).toHaveLength(1);
});

it('each emitted stop link grants only its recipient’s category even after the visible email expires', async () => {
  await mention();
  await alpha().claimTask(recipient, task, sunday);
  await alpha().submitTask(
    recipient,
    task,
    { note: 'The hall is ready.', links: ['https://example.com/receipt'] },
    sunday,
  );
  await alpha().approveTask(lead, task, sunday);
  vi.mocked(clock.now).mockReturnValue(monday);
  await runDurableObjectAlarm(alpha());
  const messages = (await mail()).map(
    ({ message }) => JSON.parse(message) as { kind: MailKind; stop: string },
  );
  expect(messages.map((m) => m.kind).sort()).toEqual(['digest', 'mention', 'review']);
  await env.DIRECTORY.exec('DELETE FROM outbox');
  const prefs = { mention: true, review: true, digest: true };
  for (const { kind, stop } of messages) {
    const url = new URL(stop, 'https://nucleate.test');
    expect(url.pathname).toBe('/settings/unsubscribe');
    const result = await worker.fetch(
      new Request(url.origin + '/api/unsubscribe', {
        method: 'POST',
        headers: { Origin: url.origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: url.hash.slice(1),
          kind: 'invented',
          userId: lead,
          chapterId: 'demo-beta',
        }),
      }),
      env,
    );
    expect(result.status).toBe(204);
    prefs[kind] = false;
    expect(await alpha().mailPreferences(recipient)).toEqual(prefs);
    expect(await alpha().mailPreferences(lead)).toEqual({
      mention: true,
      review: true,
      digest: true,
    });
  }
});

it('backs off mail_queue retries exponentially (1m, 2m, 4m, 8m, 16m) and drops the job after 5 retries', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await mention();
  // Remove recipient's D1 membership temporarily so deliver() returns 'retry' every time.
  await env.DIRECTORY.exec(`DELETE FROM memberships WHERE user_id = '${recipient}'`);
  const readRetryAt = () =>
    runInDurableObject(alpha(), (_, state) =>
      state.storage.sql
        .exec<{ retry_at: number | null }>('SELECT retry_at FROM mail_queue')
        .toArray(),
    );

  const expectedDelaysMs = [60_000, 120_000, 240_000, 480_000, 960_000];
  let nowMs = sunday.getTime();
  for (const expectedDelay of expectedDelaysMs) {
    vi.mocked(clock.now).mockReturnValue(new Date(nowMs));
    await runDurableObjectAlarm(alpha());
    const rows = await readRetryAt();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.retry_at).toBe(nowMs + expectedDelay);
    nowMs += expectedDelay;
  }

  // Sixth attempt exhausts the 5-retry budget and drops the job cleanly from mail_queue.
  vi.mocked(clock.now).mockReturnValue(new Date(nowMs));
  await runDurableObjectAlarm(alpha());
  expect(await readRetryAt()).toEqual([]);
});
