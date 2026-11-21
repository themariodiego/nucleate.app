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

/** How the directory goes about each statement that `act` sends it: its own plan, in its own words. */
async function plansOf(act: () => Promise<unknown>) {
  const sent: { statement: string; values: unknown[] }[] = [];
  const prepare = env.DIRECTORY.prepare.bind(env.DIRECTORY);
  const watched = vi.spyOn(env.DIRECTORY, 'prepare').mockImplementation((statement) => {
    const prepared = prepare(statement);
    const bind = prepared.bind.bind(prepared);
    prepared.bind = (...values) => {
      sent.push({ statement, values });
      return bind(...values);
    };
    return prepared;
  });
  await act();
  watched.mockRestore();
  const plans: string[] = [];
  for (const { statement, values } of sent) {
    const plan = env.DIRECTORY.prepare(`EXPLAIN QUERY PLAN ${statement}`).bind(...values);
    const steps = (await plan.all<{ detail: string }>()).results;
    plans.push(steps.map(({ detail }) => detail).join('; '));
  }
  return plans;
}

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

it('lists a page at a time while records are deleted under it, and misses none that stay', async () => {
  for (const at of [1, 2, 3, 4, 5, 6, 7]) await records.put(`grant:anna:${at}`, '1');
  await records.put('grant:annabel:1', '1');

  // As a withdrawal reads: a page, then each of its records deleted, then the next page.
  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await records.list({ prefix: 'grant:anna:', limit: 3, ...(cursor && { cursor }) });
    for (const { name } of page.keys) {
      seen.push(name);
      await records.delete(name);
    }
    // And one that the listing has not reached yet goes meanwhile, by somebody else's doing.
    await records.delete('grant:anna:5');
    cursor = page.cursor;
  } while (cursor);

  expect(seen).toEqual([1, 2, 3, 4, 6, 7].map((at) => `grant:anna:${at}`));
  expect(await rows()).toEqual([{ key: 'grant:annabel:1' }]);
});

it('lists the records under a prefix whatever the prefix ends with: the last letter there is, too', async () => {
  const last = '\u{10FFFF}';
  const keys = ['a', `a${last}`, `a${last}b`, 'a\uFFFF', 'b', last, `${last}z`];
  for (const key of keys) await records.put(key, '1');
  const names = async (prefix: string) =>
    (await records.list({ prefix })).keys.map(({ name }) => name);

  expect(await names('a')).toEqual(['a', 'a\uFFFF', `a${last}`, `a${last}b`]);
  expect(await names(`a${last}`)).toEqual([`a${last}`, `a${last}b`]);
  expect(await names(last)).toEqual([last, `${last}z`]);
  expect(await names('')).toHaveLength(keys.length);
});

it('reads a listing by the range of its keys, and finds what has ended by an index: never by reading the whole table', async () => {
  await records.put('grant:anna:1', '1', { expirationTtl: 60 });

  const listing = await plansOf(() =>
    records.list({ prefix: 'grant:anna:', cursor: 'grant:anna:0' }),
  );
  expect(listing).toHaveLength(1);
  expect(listing[0]).toMatch(/^SEARCH connector_records USING .*\(key>\? AND key<\?\)$/);

  const writing = await plansOf(() => records.put('grant:anna:2', '1'));
  expect(writing).toHaveLength(2);
  // The first of the two statements forgets the records that have ended.
  expect(writing[0]).toMatch(
    /^SEARCH connector_records USING .*INDEX connector_records_expires_at \(expires_at<\?\)$/,
  );
  for (const plan of [...listing, ...writing]) expect(plan).not.toContain('SCAN');
});
