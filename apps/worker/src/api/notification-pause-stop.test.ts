import type { MailKind } from '@nucleate/shared';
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
const task = 'demo-alpha-task-1';
const alpha = () => env.CHAPTER.getByName('demo-alpha');
const now = new Date('2099-03-22T10:00:00Z');
const ask = (path: string, method = 'GET', body?: unknown, cookie = '') =>
  worker.fetch(
    new Request(origin + path, {
      method,
      headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    env,
  );
const inbox = async (email = 'alpha.member1@nucleate.test') =>
  (
    await env.DIRECTORY.prepare('SELECT message FROM outbox WHERE "to" = ? AND message IS NOT NULL')
      .bind(email)
      .all<{ message: string }>()
  ).results.map(({ message }) => JSON.parse(message) as { kind: MailKind; stop: string });
const mention = (body = 'Thanks @[' + member + ']') =>
  alpha().addComment('demo-alpha.lead', task, body, now);

beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(now);
  await resetDemoData(env, now);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('keeps a signed-out stop accepted while paused through resume and suppresses only that recipient and category', async () => {
  await mention();
  await runDurableObjectAlarm(alpha());
  const stop = (await inbox())[0]?.stop;
  if (!stop) throw new Error('Missing emitted stop link');
  const login = await ask('/api/demo/session/alpha.lead', 'POST');
  const cookie = (login.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';
  const change = (status: 'paused' | 'active') =>
    ask('/api/c/alpha/people/' + member, 'PATCH', { status }, cookie);
  const otherChapter = () =>
    runInDurableObject(env.CHAPTER.getByName('demo-beta'), (_: ChapterStore, { storage }) =>
      storage.sql.exec('SELECT * FROM mail_off').toArray(),
    );
  const beta = await otherChapter();
  expect((await change('paused')).status).toBe(200);
  expect(
    (
      await env.DIRECTORY.prepare('SELECT * FROM memberships WHERE user_id = ? AND chapter_id = ?')
        .bind(recipient, 'demo-alpha')
        .all()
    ).results,
  ).toHaveLength(0);
  expect(
    (
      await ask('/api/unsubscribe', 'POST', {
        token: new URL(stop, origin).hash.slice(1),
        userId: 'demo-alpha.lead',
        chapterId: 'demo-beta',
        kind: 'review',
      })
    ).status,
  ).toBe(204);
  expect((await change('active')).status).toBe(200);
  expect(await alpha().mailPreferences(recipient)).toEqual({
    mention: false,
    review: true,
    digest: true,
  });
  expect(await alpha().mailPreferences('demo-alpha.lead')).toEqual({
    mention: true,
    review: true,
    digest: true,
  });
  expect(await otherChapter()).toEqual(beta);
  await env.DIRECTORY.exec('DELETE FROM outbox');
  await mention('Thanks @[' + member + '] and @[member-demo-alpha.member2]');
  await runDurableObjectAlarm(alpha());
  expect(await inbox()).toEqual([]);
  expect((await inbox('alpha.member2@nucleate.test')).map((m) => m.kind)).toEqual(['mention']);
  await alpha().claimTask(recipient, task, now);
  await alpha().submitTask(
    recipient,
    task,
    { note: 'The hall is ready.', links: ['https://example.com/receipt'] },
    now,
  );
  await alpha().approveTask('demo-alpha.lead', task, now);
  await runDurableObjectAlarm(alpha());
  expect((await inbox()).map((m) => m.kind)).toEqual(['review']);
  const signedIn = await ask('/api/demo/session/alpha.member1', 'POST');
  const ownCookie = (signedIn.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';
  expect(
    (
      await ask(
        '/api/c/alpha/notifications/preferences',
        'PUT',
        { kind: 'mention', enabled: true },
        ownCookie,
      )
    ).status,
  ).toBe(200);
  await env.DIRECTORY.exec('DELETE FROM outbox');
  await mention();
  await runDurableObjectAlarm(alpha());
  expect((await inbox()).map((m) => m.kind)).toEqual(['mention']);
});

it.each(['active', 'paused'] as const)(
  'retains the %s recipient’s stop after a failed chapter write and blocks delivery until retry',
  async (standing) => {
    await mention();
    await runDurableObjectAlarm(alpha());
    const stop = (await inbox())[0]?.stop;
    if (!stop) throw new Error('Missing emitted stop link');
    const token = new URL(stop, origin).hash.slice(1);
    const login = await ask('/api/demo/session/alpha.lead', 'POST');
    const cookie = (login.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';
    const change = (status: 'paused' | 'active') =>
      ask('/api/c/alpha/people/' + member, 'PATCH', { status }, cookie);
    if (standing === 'paused') {
      expect((await change('paused')).status).toBe(200);
      expect((await ask('/api/unsubscribe', 'POST', { token })).status).toBe(204);
    }
    await runInDurableObject(alpha(), (_: ChapterStore, { storage }) => {
      storage.sql.exec(
        "CREATE TRIGGER stop_write_down BEFORE INSERT ON mail_off BEGIN SELECT RAISE(ABORT, 'preference unavailable'); END",
      );
    });
    try {
      const failed =
        standing === 'paused'
          ? await change('active')
          : await ask('/api/unsubscribe', 'POST', { token });
      expect(failed.status).toBe(500);
      const pending = await env.DIRECTORY.prepare(
        'SELECT count(*) AS pending FROM mail_preference_intents WHERE user_id = ?',
      )
        .bind(recipient)
        .first<{ pending: number }>();
      expect(pending?.pending).toBe(1);
      // Even though resume already restored directory membership, handoff must honor the intent.
      await env.DIRECTORY.exec('DELETE FROM outbox');
      await mention();
      await runDurableObjectAlarm(alpha());
      expect(await inbox()).toEqual([]);
    } finally {
      await runInDurableObject(alpha(), (_: ChapterStore, { storage }) => {
        storage.sql.exec('DROP TRIGGER stop_write_down');
      });
    }
    if (standing === 'paused') expect((await change('active')).status).toBe(200);
    else expect((await ask('/api/unsubscribe', 'POST', { token })).status).toBe(204);
    expect((await alpha().mailPreferences(recipient))?.mention).toBe(false);
    expect(
      (
        await env.DIRECTORY.prepare(
          'SELECT count(*) AS pending FROM mail_preference_intents WHERE user_id = ?',
        )
          .bind(recipient)
          .first<{ pending: number }>()
      )?.pending,
    ).toBe(0);
    await mention();
    await runDurableObjectAlarm(alpha());
    expect(await inbox()).toEqual([]);
  },
);
