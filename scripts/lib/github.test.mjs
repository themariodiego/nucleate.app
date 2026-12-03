import { afterEach, expect, it, vi } from 'vitest';
import { fetchMetadata } from './github.mjs';

afterEach(() => vi.unstubAllGlobals());

const endpoint = 'https://api.github.com/example';
const options = { method: 'GET' };

it.each([200, 503])('returns the second response after one temporary 503 (%i)', async (status) => {
  const again = new Response('second response', { status });
  const get = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValue(again);
  vi.stubGlobal('fetch', get);
  expect(await fetchMetadata(endpoint, options)).toBe(again);
  expect(get.mock.calls).toEqual([
    [endpoint, options],
    [endpoint, options],
  ]);
});

it.each([
  new Response(null, { status: 403 }),
  new Response(null, { status: 503, headers: { 'retry-after': '60' } }),
])('returns permission or server-directed responses on the first read', async (answer) => {
  const get = vi.fn().mockResolvedValue(answer);
  vi.stubGlobal('fetch', get);
  expect(await fetchMetadata(endpoint, options)).toBe(answer);
  expect(get).toHaveBeenCalledTimes(1);
});
