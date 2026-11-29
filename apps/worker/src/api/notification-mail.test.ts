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
  expect(await alpha().openNotification(lead, notice?.id ?? '')).toBeUndefined();
  expect(await beta().openNotification(recipient, notice?.id ?? '')).toBeUndefined();
  expect(await alpha().unreadCount(recipient)).toBe(2);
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
