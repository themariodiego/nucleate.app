import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ChapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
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
const mail = async () =>
  (
    await env.DIRECTORY.prepare('SELECT id FROM outbox WHERE "to" = ? AND message IS NOT NULL')
      .bind('alpha.member1@nucleate.test')
      .all<{ id: string }>()
  ).results;
const queued = () =>
  runInDurableObject(alpha(), (_: ChapterStore, { storage }) =>
    storage.sql.exec<{ id: string }>('SELECT id FROM mail_queue').toArray(),
  );
const mention = () =>
  alpha().addComment('demo-alpha.lead', 'demo-alpha-task-1', 'Thanks @[' + member + ']', now);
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
    for (let wake = 0; wake < 2; wake++) {
      expect(await runDurableObjectAlarm(alpha())).toBe(true);
      expect(await mail()).toEqual([]);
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
