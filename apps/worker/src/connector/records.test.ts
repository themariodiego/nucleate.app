import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import { connectorRecords } from './records';

const records = connectorRecords(env);
const rows = async () =>
  (await env.DIRECTORY.prepare('SELECT key FROM connector_records ORDER BY key').all()).results;
const noon = new Date('2026-11-21T12:00:00Z');

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM connector_records');
  vi.spyOn(clock, 'now').mockReturnValue(noon);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('answers with what was last written under a key, as text or as what the text says', async () => {
  expect(await records.get('client:a')).toBeNull();

  await records.put('client:a', JSON.stringify({ name: 'first' }));
  await records.put('client:a', JSON.stringify({ name: 'second' }));

  expect(await records.get('client:a')).toBe('{"name":"second"}');
  expect(await records.get('client:a', { type: 'json' })).toEqual({ name: 'second' });
  expect(await rows()).toHaveLength(1);

  await records.delete('client:a');
  expect(await records.get('client:a')).toBeNull();
  // Deleting what is not there is not an error.
  await records.delete('client:a');
});

it('ends a record when it was said to end, by the server’s one clock, and then forgets it', async () => {
  await records.put('code:short', '1', { expirationTtl: 600 });
  await records.put('token:until', '1', { expiration: noon.getTime() / 1000 + 3600 });
  await records.put('client:kept', '1');
  const time = vi.spyOn(clock, 'now');

  time.mockReturnValue(new Date(noon.getTime() + 599_000));
  expect(await records.get('code:short')).toBe('1');
  time.mockReturnValue(new Date(noon.getTime() + 600_000));
  expect(await records.get('code:short')).toBeNull();
  expect((await records.list()).keys.map(({ name }) => name)).toEqual([
    'client:kept',
    'token:until',
  ]);
  // It is in nobody's way, and gone with the next thing that is written.
  expect(await rows()).toHaveLength(3);
  await records.put('client:next', '1');
  expect(await rows()).toEqual([
    { key: 'client:kept' },
    { key: 'client:next' },
    { key: 'token:until' },
  ]);

  time.mockReturnValue(new Date(noon.getTime() + 3_600_000));
  expect(await records.get('token:until')).toBeNull();
  expect(await records.get('client:kept')).toBe('1');
});

it('lists the records under a prefix and no others: capitals and wildcards are letters like any', async () => {
  for (const key of ['grant:anna:1', 'grant:anna:2', 'grant:Anna:3', 'grant:ann:4', 'grant:a%:5']) {
    await records.put(key, '1', { metadata: { of: key } });
  }
  await records.put('token:anna:1:x', '1', { expirationTtl: 60 });

  const names = async (prefix: string) =>
    (await records.list({ prefix })).keys.map(({ name }) => name);

  expect(await names('grant:anna:')).toEqual(['grant:anna:1', 'grant:anna:2']);
  expect(await names('grant:Anna:')).toEqual(['grant:Anna:3']);
  expect(await names('grant:a%')).toEqual(['grant:a%:5']);
  expect(await names('grant:a_na:')).toEqual([]);
  expect(await names('nothing:')).toEqual([]);

  const { keys } = await records.list({ prefix: 'grant:anna:' });
  expect(keys[0]).toEqual({ name: 'grant:anna:1', metadata: { of: 'grant:anna:1' } });
  const [token] = (await records.list({ prefix: 'token:' })).keys;
  expect(token).toEqual({ name: 'token:anna:1:x', expiration: noon.getTime() / 1000 + 60 });
});

it('lists a page at a time, each from where the one before ended', async () => {
  for (const at of [3, 1, 5, 2, 4]) await records.put(`token:${at}`, '1');

  const first = await records.list({ prefix: 'token:', limit: 2 });
  expect(first).toEqual({
    keys: [{ name: 'token:1' }, { name: 'token:2' }],
    list_complete: false,
    cursor: 'token:2',
  });
  const second = await records.list({ prefix: 'token:', limit: 2, cursor: first.cursor });
  expect(second.keys).toEqual([{ name: 'token:3' }, { name: 'token:4' }]);
  const last = await records.list({ prefix: 'token:', limit: 2, cursor: second.cursor });
  expect(last).toEqual({ keys: [{ name: 'token:5' }], list_complete: true });
});
