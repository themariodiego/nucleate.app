import { runDurableObjectAlarm } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import orderedMigration from '../../migrations/directory/0011_ordered_mail_preferences.sql';
import { clock } from '../clock';
import { resetDemoData } from '../demo/demo';
import {
  acknowledgeMailPreference,
  latestMailPreference,
  requestMailPreference,
} from '../directory/mail-preference-intents';
import worker from '../index';

const origin = 'https://nucleate.test';
const recipient = 'demo-alpha.member1';
const member = 'member-' + recipient;
const alpha = () => env.CHAPTER.getByName('demo-alpha');
const now = new Date('2099-03-22T10:00:00Z');
const ask = (bindings: Env, path: string, method: string, body?: unknown, cookie = '') =>
  worker.fetch(
    new Request(origin + path, {
      method,
      headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    bindings,
  );
function gate() {
  let arrived!: () => void;
  const requested = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { arrived, requested, release, waiting };
}
const mention = () =>
  alpha().addComment('demo-alpha.lead', 'demo-alpha-task-1', 'Thanks @[' + member + ']', now);
const inbox = async () =>
  (
    await env.DIRECTORY.prepare('SELECT message FROM outbox WHERE "to" = ? AND message IS NOT NULL')
      .bind('alpha.member1@nucleate.test')
      .all<{ message: string }>()
  ).results;

beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(now);
  await resetDemoData(env, now);
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function pausedRecipient() {
  const cookie = async (person: string) =>
    ((await ask(env, '/api/demo/session/' + person, 'POST')).headers.get('Set-Cookie') ?? '').split(
      ';',
    )[0] ?? '';
  const lead = await cookie('alpha.lead');
  const mine = await cookie('alpha.member1');
  await mention();
  await runDurableObjectAlarm(alpha());
  const message = JSON.parse((await inbox())[0]?.message ?? '{}') as { stop: string };
  const token = new URL(message.stop, origin).hash.slice(1);
  const change = (bindings: Env, status: 'paused' | 'active') =>
    ask(bindings, '/api/c/alpha/people/' + member, 'PATCH', { status }, lead);
  expect((await change(env, 'paused')).status).toBe(200);
  expect((await ask(env, '/api/unsubscribe', 'POST', { token })).status).toBe(204);
  const enable = () =>
    ask(
      env,
      '/api/c/alpha/notifications/preferences',
      'PUT',
      { kind: 'mention', enabled: true },
      mine,
    );
  return { token, change, enable };
}

function holdReconciliation() {
  const held = gate();
  const controlled = {
    ...env,
    CHAPTER: new Proxy(env.CHAPTER, {
      get(namespace, property) {
        if (property === 'getByName')
          return (id: string) =>
            new Proxy(namespace.getByName(id), {
              get(store, method) {
                const remote: unknown = Reflect.get(store, method);
                if (method === 'applyMailPreference')
                  return async (...args: unknown[]) => {
                    held.arrived();
                    await held.waiting;
                    if (typeof remote !== 'function') throw new Error('Missing preference method');
                    return (remote as (...args: unknown[]) => Promise<unknown>)(...args);
                  };
                return remote;
              },
            });
        const value: unknown = Reflect.get(namespace, property);
        return value;
      },
    }),
  };
  return { controlled, held };
}

it('ignores an older held reconciliation write after an explicit enable has succeeded', async () => {
  const { change, enable } = await pausedRecipient();
  const { controlled, held } = holdReconciliation();
  const resuming = change(controlled, 'active');
  try {
    await held.requested;
    const enabled = await enable();
    expect(enabled.status).toBe(200);
    expect(await enabled.json()).toMatchObject({ mention: true });
  } finally {
    held.release();
  }
  expect((await resuming).status).toBe(200);
  expect((await alpha().mailPreferences(recipient))?.mention).toBe(true);
  await env.DIRECTORY.exec('DELETE FROM outbox');
  await mention();
  await runDurableObjectAlarm(alpha());
  expect(await inbox()).toHaveLength(1);
});

it('cannot acknowledge a newer accepted stop with an older held acknowledgement', async () => {
  const { token, change, enable } = await pausedRecipient();
  const held = gate();
  let intercepted = false;
  const raw = new WeakMap<D1PreparedStatement, D1PreparedStatement>();
  const statement = (
    real: D1PreparedStatement,
    sql: string,
    args: unknown[] = [],
  ): D1PreparedStatement => {
    const proxy = new Proxy(real, {
      get(query, property) {
        if (property === 'bind')
          return (...values: unknown[]) => statement(query.bind(...values), sql, values);
        if (property === 'raw') return () => query.raw();
        if (property === 'all') return () => query.all();
        if (property === 'first') return () => query.first();
        if (property === 'run')
          return async () => {
            const acknowledgement =
              /delete.*mail_preference_intents/i.test(sql) && typeof args[0] === 'number';
            if (!intercepted && acknowledgement) {
              intercepted = true;
              held.arrived();
              await held.waiting;
            }
            return query.run();
          };
        const value: unknown = Reflect.get(query, property);
        return value;
      },
    });
    raw.set(proxy, real);
    return proxy;
  };
  const controlled = {
    ...env,
    DIRECTORY: new Proxy(env.DIRECTORY, {
      get(directory, property) {
        if (property === 'prepare') return (sql: string) => statement(directory.prepare(sql), sql);
        if (property === 'batch')
          return (statements: D1PreparedStatement[]) =>
            directory.batch(statements.map((one) => raw.get(one) ?? one));
        const value: unknown = Reflect.get(directory, property);
        return typeof value === 'function'
          ? (value as (...a: unknown[]) => unknown).bind(directory)
          : value;
      },
    }),
  };
  const resuming = change(controlled, 'active');
  try {
    await held.requested;
    const enabled = await enable();
    expect(enabled.status).toBe(200);
    expect(await enabled.json()).toMatchObject({ mention: true });
    expect((await change(env, 'paused')).status).toBe(200);
    expect((await ask(env, '/api/unsubscribe', 'POST', { token })).status).toBe(204);
  } finally {
    held.release();
  }
  expect((await resuming).status).toBe(200);
  expect((await change(env, 'active')).status).toBe(200);
  expect((await alpha().mailPreferences(recipient))?.mention).toBe(false);
  await env.DIRECTORY.exec('DELETE FROM outbox');
  await mention();
  await runDurableObjectAlarm(alpha());
  expect(await inbox()).toHaveLength(0);
});

it('never reuses an acknowledged generation and retains only the latest scoped pending choice', async () => {
  const first = await requestMailPreference(env, 'demo-alpha', recipient, 'mention', false);
  await env.DIRECTORY.exec(
    "CREATE TRIGGER intent_replace_down BEFORE DELETE ON mail_preference_intents BEGIN SELECT RAISE(ABORT, 'intent cleanup unavailable'); END",
  );
  try {
    await expect(
      requestMailPreference(env, 'demo-alpha', recipient, 'mention', true),
    ).rejects.toThrow();
    expect(await latestMailPreference(env, 'demo-alpha', recipient, 'mention')).toEqual(first);
  } finally {
    await env.DIRECTORY.exec('DROP TRIGGER intent_replace_down');
  }
  await acknowledgeMailPreference(env, first);
  const second = await requestMailPreference(env, 'demo-alpha', recipient, 'mention', true);
  expect(second.id).toBeGreaterThan(first.id);
  await acknowledgeMailPreference(env, second);
  const beta = await requestMailPreference(env, 'demo-beta', 'demo-beta.member1', 'mention', false);
  let latest = second;
  for (let i = 0; i < 12; i++)
    latest = await requestMailPreference(env, 'demo-alpha', recipient, 'mention', i % 2 === 0);
  expect(latest.id).toBeGreaterThan(second.id);
  await acknowledgeMailPreference(env, first);
  expect(await latestMailPreference(env, 'demo-alpha', recipient, 'mention')).toEqual(latest);
  expect(
    (
      await env.DIRECTORY.prepare(
        'SELECT id FROM mail_preference_intents WHERE chapter_id = ? AND user_id = ? AND kind = ?',
      )
        .bind('demo-alpha', recipient, 'mention')
        .all()
    ).results,
  ).toEqual([{ id: latest.id }]);
  expect(await latestMailPreference(env, 'demo-beta', 'demo-beta.member1', 'mention')).toEqual(
    beta,
  );
});

it('blocks a newly queued delivery after a stop intent is accepted but before chapter application', async () => {
  const { token, change, enable } = await pausedRecipient();
  expect((await change(env, 'active')).status).toBe(200);
  expect((await enable()).status).toBe(200);
  const { controlled, held } = holdReconciliation();
  const stopping = ask(controlled, '/api/unsubscribe', 'POST', { token });
  try {
    await held.requested;
    expect((await alpha().mailPreferences(recipient))?.mention).toBe(true);
    await env.DIRECTORY.exec('DELETE FROM outbox');
    await mention();
    await runDurableObjectAlarm(alpha());
    expect(await inbox()).toHaveLength(0);
  } finally {
    held.release();
  }
  expect((await stopping).status).toBe(204);
  expect((await alpha().mailPreferences(recipient))?.mention).toBe(false);
});

it('upgrades a populated pending-stop receipt and applies the preserved choice on resume', async () => {
  const { change } = await pausedRecipient();
  // Restore the preceding directory schema with a real emitted receipt and accepted paused stop.
  await env.DIRECTORY.batch([
    env.DIRECTORY.prepare('DROP TABLE mail_preference_intents'),
    env.DIRECTORY.prepare(
      'ALTER TABLE mail_receipts ADD stop_pending integer NOT NULL DEFAULT false',
    ),
    env.DIRECTORY.prepare(
      'CREATE INDEX mail_receipts_stops ON mail_receipts (chapter_id, user_id, stop_pending, kind)',
    ),
    env.DIRECTORY.prepare('UPDATE mail_receipts SET stop_pending = true WHERE user_id = ?').bind(
      recipient,
    ),
  ]);
  await env.DIRECTORY.batch(
    orderedMigration
      .split('--> statement-breakpoint')
      .map((statement) => env.DIRECTORY.prepare(statement.trim())),
  );
  expect(await latestMailPreference(env, 'demo-alpha', recipient, 'mention')).toMatchObject({
    enabled: false,
  });
  expect((await change(env, 'active')).status).toBe(200);
  expect((await alpha().mailPreferences(recipient))?.mention).toBe(false);
  await env.DIRECTORY.exec('DELETE FROM outbox');
  await mention();
  await runDurableObjectAlarm(alpha());
  expect(await inbox()).toHaveLength(0);
});
