import { liveEvents } from '@nucleate/shared';
import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ChapterStore } from '../chapter/chapter-store';
import { askerHeader } from '../chapter/doors';
import { clock } from '../clock';
import { removeOnboarding } from './migration-fixtures';
import { resetDemoData } from '../demo/demo';

const alpha = () => env.CHAPTER.getByName('demo-alpha');
const recipient = 'demo-alpha.member1';
const member = 'member-' + recipient;
const lead = 'demo-alpha.lead';
const now = new Date('2099-03-22T10:00:00Z');
const item = 'publication-alpha-outline';
const task = 'demo-alpha-task-1';
const mention = () => alpha().addComment(lead, task, 'Thanks @[' + member + ']', now);

beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(now);
  await resetDemoData(env, now);
});
afterEach(() => vi.restoreAllMocks());

it('combines task notices and grouped feedback, keeps read history, and revives only genuinely new feedback', async () => {
  await mention();
  await alpha().feedbackFor(recipient, item, { on: true });
  expect(await alpha().unreadCount(recipient)).toBe(1); // Self-feedback never notifies.
  await alpha().feedbackFor(lead, item, { on: true });
  const comment = { id: crypto.randomUUID(), body: 'The outline is clear.' };
  await alpha().feedbackFor(lead, item, comment);
  expect(await alpha().unreadCount(recipient)).toBe(2);
  const unread = (await alpha().notificationsFor(recipient, true))?.notifications ?? [];
  expect(unread).toHaveLength(2);
  expect(unread.find((n) => n.kind === 'feed')).toMatchObject({
    id: 'feed:' + item,
    cheers: 1,
    comments: 1,
  });
  expect(await alpha().openNotification(lead, 'feed:' + item, 'member-' + lead)).toBeUndefined();
  expect(
    await env.CHAPTER.getByName('demo-beta').openNotification(
      recipient,
      'feed:' + item,
      'member-' + recipient,
    ),
  ).toBeUndefined();
  expect(await alpha().openNotification(recipient, 'feed:' + item, 'member-' + recipient)).toEqual({
    kind: 'session',
    id: 'alpha-outline',
  });
  expect(await alpha().unreadCount(recipient)).toBe(1);
  expect((await alpha().notificationsFor(recipient, true))?.notifications).toHaveLength(1);
  expect((await alpha().notificationsFor(recipient))?.notifications).toHaveLength(2);
  await evictDurableObject(alpha());
  expect(await alpha().unreadCount(recipient)).toBe(1);
  await alpha().feedbackFor(lead, item, comment); // A lost reply retried is already read.
  await alpha().feedbackFor(lead, item, { on: false }); // Withdrawing read feedback stays read.
  expect(await alpha().unreadCount(recipient)).toBe(1);
  await alpha().feedbackFor(lead, item, { on: true }); // Same timestamp, new contribution.
  expect(await alpha().unreadCount(recipient)).toBe(2);
  await alpha().feedbackFor(lead, item, { on: false }); // Only the new contribution is withdrawn.
  expect(await alpha().unreadCount(recipient)).toBe(1);
  const taskNotice = unread.find((n) => n.kind === 'mentioned');
  expect(
    await alpha().openNotification(recipient, taskNotice?.id ?? '', 'member-' + recipient),
  ).toEqual({
    kind: 'task',
    id: task,
  });
  expect(await alpha().unreadCount(recipient)).toBe(0);
  await alpha().changeMember(lead, member, { status: 'paused' }, now);
  expect(
    await alpha().openNotification(recipient, 'feed:' + item, 'member-' + recipient),
  ).toBeUndefined();
});

it('opens each grouped subject and counts groups beyond the first hundred unread rows', async () => {
  for (const [id, owner, subject] of [
    ['member-' + member, recipient, { kind: 'member', id: member }],
    ['publication-alpha-welcome', lead, { kind: 'event', id: 'alpha-welcome' }],
    [
      'task-demo-alpha-finished-award',
      'demo-alpha.member2',
      { kind: 'task', id: 'demo-alpha-finished' },
    ],
  ] as const) {
    await alpha().feedbackFor(owner === lead ? recipient : lead, id, { on: true });
    expect(await alpha().openNotification(owner, 'feed:' + id, 'member-' + owner)).toEqual(subject);
  }
  for (let n = 0; n < 101; n++) await mention();
  await alpha().feedbackFor(lead, item, { on: true });
  expect(await alpha().unreadCount(recipient)).toBe(102);
  expect((await alpha().notificationsFor(recipient, true))?.notifications).toHaveLength(100);
});

it('invalidates the recipient bell for feedback writes, withdrawals and reads without a task event', async () => {
  const opened = await alpha().fetch('https://chapter?notifications=1', {
    headers: { Upgrade: 'websocket', [askerHeader]: recipient },
  });
  const socket = opened.webSocket;
  if (!socket) throw new Error('Missing notification socket');
  socket.accept();
  const messages: unknown[] = [];
  socket.addEventListener('message', (event) => {
    messages.push(event.data);
  });
  const notified = async (change: () => Promise<unknown>) => {
    const next = new Promise<unknown>((resolve) => {
      socket.addEventListener(
        'message',
        (event) => {
          resolve(event.data);
        },
        { once: true },
      );
    });
    await change();
    expect(await next).toBe(liveEvents.notifications);
  };
  await notified(() => alpha().feedbackFor(lead, item, { on: true }));
  await notified(() => alpha().openNotification(recipient, 'feed:' + item, 'member-' + recipient));
  await notified(() =>
    alpha().feedbackFor(lead, item, { id: crypto.randomUUID(), body: 'A second thought.' }),
  );
  await notified(() => alpha().feedbackFor(lead, item, { on: false }));
  expect(messages).toEqual(Array.from({ length: 4 }, () => liveEvents.notifications));
  socket.close();
});

it('upgrades a populated NA-37 chapter without replaying installed feed migrations or losing feedback and task comments', async () => {
  await mention();
  await alpha().feedbackFor(lead, item, { on: true });
  await alpha().feedbackFor(lead, item, { id: crypto.randomUUID(), body: 'Keep this discussion.' });
  const feed = await alpha().feedFor(recipient);
  const before = await runInDurableObject(alpha(), (_: ChapterStore, { storage }) => {
    // Reconstruct the exact pre-NA-39 schema, retaining its installed migration ledger and data.
    removeOnboarding(storage.sql);
    storage.sql.exec('DROP TABLE playbook_suggestions');
    storage.sql.exec('DROP TABLE playbook_versions');
    for (const column of [
      'publication',
      'version',
      'owner_id',
      'reviewed_at',
      'category',
      'purpose',
    ])
      storage.sql.exec('ALTER TABLE playbooks DROP COLUMN ' + column);
    for (const table of ['mail_queue', 'mail_off', 'digest_schedule', 'mail_preference_revisions'])
      storage.sql.exec('DROP TABLE ' + table);
    for (const table of ['notifications', 'feed_feedback'])
      storage.sql.exec('ALTER TABLE ' + table + ' DROP COLUMN read');
    storage.sql.exec('DELETE FROM __drizzle_migrations WHERE created_at > 1795985063872');
    return [
      'feed_feedback',
      'comments',
      'notifications',
      'xp_ledger',
      'publications',
      '__drizzle_migrations',
    ].map((table) => {
      // Every historical award must retain its original fields and have no event attribution,
      // and nobody who corrected it (story 8.1); historical comments keep via_claude = 0 (story 11.2).
      const columns =
        table === 'xp_ledger'
          ? '*, NULL AS event_id, NULL AS by_id'
          : table === 'comments'
            ? '*, 0 AS via_claude'
            : '*';
      return storage.sql.exec('SELECT ' + columns + ' FROM ' + table).toArray();
    });
  });
  await evictDurableObject(alpha());
  expect(await alpha().unreadCount(recipient)).toBe(2);
  const after = await runInDurableObject(alpha(), (_: ChapterStore, { storage }) => [
    storage.sql
      .exec('SELECT item_id, member_id, key, body, created_at FROM feed_feedback')
      .toArray(),
    storage.sql.exec('SELECT * FROM comments').toArray(),
    storage.sql
      .exec('SELECT id, member_id, kind, task_id, by_id, to_id, day, created_at FROM notifications')
      .toArray(),
    storage.sql.exec('SELECT * FROM xp_ledger').toArray(),
    storage.sql.exec('SELECT * FROM publications').toArray(),
    storage.sql.exec('SELECT * FROM __drizzle_migrations ORDER BY created_at LIMIT 17').toArray(),
  ]);
  expect(after).toEqual(before);
  expect(await alpha().feedFor(recipient)).toEqual(feed);
  expect(await alpha().feedbackFor(recipient, item, 'read')).toMatchObject([
    { body: 'Keep this discussion.' },
  ]);
  expect(await alpha().openNotification(recipient, 'feed:' + item, 'member-' + recipient)).toEqual({
    kind: 'session',
    id: 'alpha-outline',
  });
  expect(await alpha().unreadCount(recipient)).toBe(1);
});
