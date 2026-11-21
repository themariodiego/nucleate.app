import { demoPeopleSchema } from '@nucleate/shared';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import { connectorRecords } from '../connector/records';
import worker from '../index';

const origin = 'https://nucleate.test';
/** What a browser sends with a request that a page of the app itself made. */
const ownPage = { Origin: origin };
/** A code as a deploy makes one (scripts/lib/demo-code.mjs). This one opens nothing anywhere. */
const code = 'k7mq-x2vd-9hpn';
/**
 * The tests' Worker as the preview runs it, with a code as a deploy hands it over. The local
 * runtime has no jurisdictions, so the EU's stores are stood in for by its own.
 */
const preview: Env = {
  ...env,
  ENVIRONMENT: 'preview',
  DEMO_CODE: code,
  CHAPTER: { jurisdiction: () => env.CHAPTER } as unknown as Env['CHAPTER'],
};
const ask = (path: string, init: RequestInit = {}, running = preview) =>
  worker.fetch(new Request(`${origin}/api/demo${path}`, init), running);
/** Sends what was typed into the demo page's field, as the page sends it. */
const type = (typed: unknown, running = preview, headers: HeadersInit = ownPage) =>
  ask('/code', { method: 'POST', headers, body: JSON.stringify(typed) }, running);
/** A deploy's reset of the demo data: it ends every session on the preview. */
const deploy = () =>
  ask('/reset', { method: 'POST', headers: { Authorization: `Bearer ${env.SEED_TOKEN}` } });
/** The proof a browser was handed for the right code, as it sends it back. */
const proofOf = (answer: Response) => (answer.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';
/** Asked as a browser that keeps a proof asks: from the app's own page, with its cookie. */
const holding = (proof: string) => ({ headers: { ...ownPage, Cookie: proof } });
const kept = async (table: string) =>
  (await env.DIRECTORY.prepare(`SELECT * FROM ${table}`).all()).results;
const noon = new Date('2026-11-21T12:00:00Z');
const minutes = (count: number) => new Date(noon.getTime() + count * 60_000);

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM tries; DELETE FROM demo_devices');
  await deploy();
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('names nobody and signs nobody in on the preview for a browser that has not typed the code', async () => {
  const people = await ask('/people');
  const door = await ask('/session/alpha.lead', { method: 'POST', headers: ownPage });

  expect([people.status, door.status]).toEqual([401, 401]);
  expect(await people.text()).toBe('');
  expect(door.headers.get('Set-Cookie')).toBeNull();
  expect(await kept('sessions')).toEqual([]);
});

it('takes the code once, from the app’s own page alone, and that browser then needs it no more', async () => {
  for (const elsewhere of [{}, { Origin: 'https://elsewhere.example' }, { Origin: 'null' }]) {
    const refused = await type(code, preview, elsewhere);
    expect([refused.status, refused.headers.get('Set-Cookie')]).toEqual([403, null]);
  }

  const typed = await type(code);
  expect(typed.status).toBe(204);
  // Kept for a year by this host alone, out of a script's reach, and sent to the app's own pages only.
  expect(typed.headers.get('Set-Cookie')).toMatch(
    /^__Host-demo-door=[0-9a-f]{64}; Max-Age=31536000; Path=\/; HttpOnly; Secure; SameSite=Strict$/,
  );
  const people = await ask('/people', holding(proofOf(typed)));
  expect(demoPeopleSchema.parse(await people.json())).toHaveLength(2);
  const door = await ask('/session/alpha.lead', { method: 'POST', ...holding(proofOf(typed)) });
  expect(door.status).toBe(204);
  expect(door.headers.get('Set-Cookie')).toContain('__Host-session=');
});

it('answers a wrong code as it answers none, and keeps nothing of either', async () => {
  const none = await ask('/code', { method: 'POST', headers: ownPage });
  const wrong = [
    await type('k7mq-x2vd-9hpm'),
    await type(''),
    await type(code.toUpperCase()),
    await type({ code }),
    await ask('/code', { method: 'POST', headers: ownPage, body: code }),
  ];

  for (const answer of [none, ...wrong]) {
    expect([answer.status, await answer.text()]).toEqual([401, '']);
    expect([...answer.headers]).toEqual([...none.headers]);
  }
  expect(none.headers.get('Set-Cookie')).toBeNull();
  expect(await kept('demo_devices')).toEqual([]);
});

it('compares what was typed with the code in constant time, whatever its length', async () => {
  const compared = vi.spyOn(crypto.subtle, 'timingSafeEqual');

  for (const typed of ['k', 'k7mq-x2vd-9hpm', code + code]) await type(typed);

  // Two values of one length each time: what was typed is never cut or stretched to the code's.
  expect(compared).toHaveBeenCalledTimes(3);
  for (const [typed, held] of compared.mock.calls) expect(typed.byteLength).toBe(held.byteLength);
});

it('takes ten tries in ten minutes from everybody together, then not even the right code, and lets in a browser that has its proof all the while', async () => {
  const time = vi.spyOn(clock, 'now').mockReturnValue(noon);
  const proof = proofOf(await type(code));
  for (let tried = 2; tried <= 10; tried++)
    expect((await type('a guess')).status, `${tried}`).toBe(401);

  for (const typed of ['a guess', code]) {
    const shut = await type(typed);
    expect([shut.status, shut.headers.get('Set-Cookie')], typed).toEqual([429, null]);
  }
  expect((await ask('/people', holding(proof))).status).toBe(200);
  time.mockReturnValue(new Date(minutes(10).getTime() - 1));
  expect((await type(code)).status).toBe(429);
  time.mockReturnValue(minutes(10));
  expect((await type(code)).status).toBe(204);
});

it('keeps a browser’s proof through a deploy, and ends it when the code changes or a year has passed', async () => {
  const time = vi.spyOn(clock, 'now').mockReturnValue(noon);
  const proof = proofOf(await type(code));
  await deploy();
  expect((await ask('/people', holding(proof))).status).toBe(200);

  const changed = await ask('/people', holding(proof), { ...preview, DEMO_CODE: 'x2vd-9hpn-k7mq' });
  expect(changed.status).toBe(401);
  // A proof that is no longer good is not kept in the browser either.
  expect(changed.headers.get('Set-Cookie')).toMatch(/^__Host-demo-door=; Max-Age=0; /);
  time.mockReturnValue(minutes(365 * 24 * 60));
  expect((await ask('/people', holding(proof))).status).toBe(401);
});

it('keeps of a proof neither what the browser sends nor the code', async () => {
  const [, sent = ''] = proofOf(await type(code)).split('=');

  const devices = JSON.stringify(await kept('demo_devices'));
  expect(sent).toHaveLength(64);
  expect(devices).toContain('proof_hash');
  expect(devices).not.toContain(sent);
  expect(devices).not.toContain(code);
});

it.each([undefined, '', 'k7mq-x2vd-9'])(
  'opens for nobody where the code is %j: none, or one shorter than a deploy makes',
  async (DEMO_CODE) => {
    const running: Env = { ...preview, DEMO_CODE };

    expect((await type(DEMO_CODE ?? '', running)).status).toBe(401);
    expect((await ask('/people', {}, running)).status).toBe(401);
  },
);

it('clears what the connector kept as the door closes: the migration that brings the door’s tables', async () => {
  // Answer A18. A registration made while anybody could go in is gone when this change arrives.
  const closing = env.DIRECTORY_MIGRATIONS.find(({ name }) => name.startsWith('0004_'));
  await connectorRecords(env).put('client:made-while-the-door-was-open', '{}');
  await env.DIRECTORY.exec('DROP TABLE tries; DROP TABLE demo_devices');

  for (const query of closing?.queries ?? []) await env.DIRECTORY.prepare(query).run();

  expect(await kept('connector_records')).toEqual([]);
  expect(await kept('demo_devices')).toEqual([]);
});
