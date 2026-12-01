import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ChapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import { removeOnboarding } from './migration-fixtures';
import { resetDemoData } from '../demo/demo';
import worker from '../index';

const origin = 'https://nucleate.test';
const recipient = 'demo-alpha.member1';
const member = 'member-' + recipient;
const now = new Date('2099-03-22T10:00:00Z');
const alpha = () => env.CHAPTER.getByName('demo-alpha');
const ask = (bindings: Env, path: string, body?: unknown, cookie = '') =>
  worker.fetch(
    new Request(origin + path, {
      method: path.includes('/people/') ? 'PATCH' : 'POST',
      headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    bindings,
  );
const membership = () =>
  env.DIRECTORY.prepare('SELECT user_id FROM memberships WHERE user_id = ? AND chapter_id = ?')
    .bind(recipient, 'demo-alpha')
    .first();
const mail = async (email = 'alpha.member1@nucleate.test') =>
  (
    await env.DIRECTORY.prepare('SELECT id FROM outbox WHERE "to" = ? AND message IS NOT NULL')
      .bind(email)
      .all<{ id: string }>()
  ).results;
const queued = () =>
  runInDurableObject(alpha(), (_: ChapterStore, { storage }) =>
    storage.sql.exec<{ id: string }>('SELECT id FROM mail_queue').toArray(),
  );
const mention = () =>
  alpha().addComment('demo-alpha.lead', 'demo-alpha-task-1', 'Thanks @[' + member + ']', now);
const attempts = () =>
  runInDurableObject(alpha(), (_: ChapterStore, { storage }) =>
    storage.sql
      .exec<{ retry_at: number | null }>('SELECT retry_at FROM mail_queue ORDER BY id')
      .toArray(),
  );
const alarm = () =>
  runInDurableObject(alpha(), async (_: ChapterStore, { storage }) => storage.getAlarm());
async function leadCookie() {
  const response = await ask(env, '/api/demo/session/alpha.lead');
  return (response.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';
}
const change = (bindings: Env, cookie: string, status: 'active' | 'paused' | 'removed') =>
  ask(bindings, '/api/c/alpha/people/' + member, { status }, cookie);

beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(now);
  await resetDemoData(env, now);
});
afterEach(() => vi.restoreAllMocks());

it('retries mail queued during actual resume reconciliation until directory membership settles, exactly once', async () => {
  const cookie = await leadCookie();
  expect((await change(env, cookie, 'paused')).status).toBe(200);
  expect(await membership()).toBeNull();
  let arrived!: () => void;
  let release!: () => void;
  const requested = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  let held = false;
  const controlled = {
    ...env,
    CHAPTER: new Proxy(env.CHAPTER, {
      get(namespace, property) {
        if (property === 'getByName')
          return (id: string) =>
            new Proxy(namespace.getByName(id), {
              get(store, method) {
                if (method === 'standingOf')
                  return async (memberId: string) => {
                    const standing = await store.standingOf(memberId);
                    if (!held && memberId === member && standing === 'active') {
                      held = true;
                      arrived();
                      await waiting;
                    }
                    return standing;
                  };
                const value: unknown = Reflect.get(store, method);
                return value;
              },
            });
        const value: unknown = Reflect.get(namespace, property);
        return value;
      },
    }),
  };
  // Hold the actual PATCH after the chapter becomes active, before settle restores the directory.
  const resuming = change(controlled, cookie, 'active');
  let response: Response;
  let job: { id: string } | undefined;
  try {
    await requested;
    expect(await membership()).toBeNull();
    expect(await alpha().standingOf(member)).toBe('active');
    await mention();
    [job] = await queued();
    expect(job).toBeDefined();
    await alpha().addComment(
      'demo-alpha.lead',
      'demo-alpha-task-1',
      'Thanks @[member-demo-alpha.member2]',
      new Date(now.getTime() + 1),
    );
    for (let wake = 0; wake < 2; wake++) {
      expect(await runDurableObjectAlarm(alpha())).toBe(true);
      expect(await mail()).toEqual([]);
      expect(await mail('alpha.member2@nucleate.test')).toHaveLength(1);
      expect(await queued()).toEqual([job]);
      await runInDurableObject(alpha(), async (_: ChapterStore, { storage }) => {
        expect(await storage.getAlarm()).toBe(now.getTime() + 60_000);
      });
    }
  } finally {
    release();
    response = await resuming;
  }
  expect(response.status).toBe(200);
  expect(await membership()).not.toBeNull();
  vi.mocked(clock.now).mockReturnValue(new Date(now.getTime() + 60_000));
  expect(await runDurableObjectAlarm(alpha())).toBe(true);
  expect(await mail()).toEqual([job]);
  expect(await queued()).toEqual([]);
  expect(await runDurableObjectAlarm(alpha())).toBe(true);
  expect(await mail()).toEqual([job]);
  const receipts = await env.DIRECTORY.prepare('SELECT id FROM mail_receipts WHERE user_id = ?')
    .bind(recipient)
    .all();
  expect(receipts.results).toEqual([job]);
});

it.each(['paused', 'removed'] as const)(
  'cancels pending mail for an actually %s member and never delivers later mentions',
  async (status) => {
    const cookie = await leadCookie();
    await mention();
    expect(await queued()).toHaveLength(1);
    expect((await change(env, cookie, status)).status).toBe(200);
    expect(await membership()).toBeNull();
    expect(await queued()).toEqual([]);
    await mention();
    await runDurableObjectAlarm(alpha());
    expect(await queued()).toEqual([]);
    expect(await mail()).toEqual([]);
  },
);

it('defers blocked jobs durably within the 25-attempt budget so eligible members cannot starve', async () => {
  const cookie = await leadCookie();
  await env.DIRECTORY.exec(
    "DELETE FROM memberships WHERE chapter_id = 'demo-alpha' AND user_id IN ('demo-alpha.member1', 'demo-alpha.member2')",
  );
  for (let n = 0; n < 27; n++) {
    const person = n === 26 ? 3 : (n % 2) + 1;
    await alpha().addComment(
      'demo-alpha.lead',
      'demo-alpha-task-1',
      'Thanks @[member-demo-alpha.member' + String(person) + ']',
      new Date(now.getTime() + n),
    );
  }
  expect(await queued()).toHaveLength(27);
  expect(await runDurableObjectAlarm(alpha())).toBe(true);
  expect((await attempts()).filter((row) => row.retry_at === now.getTime() + 60_000)).toHaveLength(
    25,
  );
  expect((await attempts()).filter((row) => row.retry_at === null)).toHaveLength(2);
  expect(await alarm()).toBe(now.getTime()); // Eligible work beyond the budget gets an immediate wake.
  expect(await runDurableObjectAlarm(alpha())).toBe(true);
  expect(await mail('alpha.member3@nucleate.test')).toHaveLength(1);
  expect(await queued()).toHaveLength(26);
  expect(await alarm()).toBe(now.getTime() + 60_000);
  const deferred = await attempts();
  await evictDurableObject(alpha());
  for (const elapsed of [10_000, 59_999]) {
    vi.mocked(clock.now).mockReturnValue(new Date(now.getTime() + elapsed));
    expect(await runDurableObjectAlarm(alpha())).toBe(true);
    expect(await attempts()).toEqual(deferred);
    expect(await alarm()).toBe(now.getTime() + 60_000);
    expect(await mail()).toEqual([]);
    expect(await mail('alpha.member2@nucleate.test')).toEqual([]);
  }
  // Actual reconciliation restores both members, but does not erase their durable backoff.
  for (const person of [1, 2]) {
    const response = await ask(
      env,
      '/api/c/alpha/people/member-demo-alpha.member' + String(person),
      { status: 'active' },
      cookie,
    );
    expect(response.status).toBe(200);
  }
  expect(await attempts()).toEqual(deferred);
  vi.mocked(clock.now).mockReturnValue(new Date(now.getTime() + 60_000));
  expect(await runDurableObjectAlarm(alpha())).toBe(true);
  expect(await queued()).toHaveLength(1);
  expect(await alarm()).toBe(now.getTime() + 60_000);
  expect(await runDurableObjectAlarm(alpha())).toBe(true);
  expect(await queued()).toEqual([]);
  expect(await mail()).toHaveLength(13);
  expect(await mail('alpha.member2@nucleate.test')).toHaveLength(13);
  expect(await runDurableObjectAlarm(alpha())).toBe(true);
  expect(await mail()).toHaveLength(13);
  expect(await mail('alpha.member2@nucleate.test')).toHaveLength(13);
});

it('keeps an earlier digest wake ahead of a deferred delivery, including across eviction', async () => {
  await env.DIRECTORY.prepare('DELETE FROM memberships WHERE user_id = ? AND chapter_id = ?')
    .bind(recipient, 'demo-alpha')
    .run();
  await mention();
  await runDurableObjectAlarm(alpha());
  expect(await alarm()).toBe(now.getTime() + 60_000);
  await runInDurableObject(alpha(), (_: ChapterStore, { storage }) => {
    storage.sql.exec(
      'UPDATE digest_schedule SET due_at = ? WHERE member_id = ?',
      now.getTime() + 30_000,
      'member-demo-alpha.member3',
    );
  });
  await runDurableObjectAlarm(alpha());
  expect(await alarm()).toBe(now.getTime() + 30_000);
  await evictDurableObject(alpha());
  expect(await alarm()).toBe(now.getTime() + 30_000);
  vi.mocked(clock.now).mockReturnValue(new Date(now.getTime() + 30_000));
  await runDurableObjectAlarm(alpha());
  expect(await mail('alpha.member3@nucleate.test')).toHaveLength(1);
  expect(await mail()).toEqual([]);
  expect(await queued()).toHaveLength(1);
  expect(await alarm()).toBe(now.getTime() + 60_000);
});

it('upgrades an installed mail queue without losing a pending delivery', async () => {
  await mention();
  const previous = await runInDurableObject(alpha(), (_: ChapterStore, { storage }) => {
    storage.sql.exec('ALTER TABLE mail_queue DROP COLUMN retry_at');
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
    storage.sql.exec('DELETE FROM __drizzle_migrations WHERE created_at > 1796037152793');
    return storage.sql.exec('SELECT * FROM mail_queue').toArray();
  });
  await evictDurableObject(alpha());
  const upgraded = await runInDurableObject(alpha(), (_: ChapterStore, { storage }) =>
    storage.sql
      .exec('SELECT id, member_id, kind, path, message, created_at FROM mail_queue')
      .toArray(),
  );
  expect(upgraded).toEqual(previous);
  expect(await attempts()).toEqual([{ retry_at: null }]);
  await runDurableObjectAlarm(alpha());
  expect(await mail()).toEqual(previous.map((row) => ({ id: row.id })));
  expect(await queued()).toEqual([]);
});

it('puts a deferred job behind earlier eligible work even when a slow pass outlasts its backoff', async () => {
  await env.DIRECTORY.prepare('DELETE FROM memberships WHERE user_id = ? AND chapter_id = ?')
    .bind(recipient, 'demo-alpha')
    .run();
  await mention();
  const waiting = await queued();
  await alpha().addComment(
    'demo-alpha.lead',
    'demo-alpha-task-1',
    'Thanks @[member-demo-alpha.member2]',
    new Date(now.getTime() + 1),
  );
  // Model handoffs taking longer than the retry interval, without real waits or call-count assumptions.
  let elapsed = 0;
  vi.mocked(clock.now).mockImplementation(() => {
    elapsed += 61_000;
    return new Date(now.getTime() + elapsed);
  });
  await runDurableObjectAlarm(alpha());
  expect(await mail('alpha.member2@nucleate.test')).toHaveLength(1);
  expect(await mail()).toEqual([]);
  expect(await queued()).toEqual(waiting);
});
