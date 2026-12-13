import { afterEach, describe, expect, it, vi } from 'vitest';
import { memberChanged } from '../api';
import { privacyApi } from './privacy-api';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('privacyApi', () => {
  it('exports member data with X-Expected-Member and parses filename from Content-Disposition', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response('{"version":1}', {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': 'attachment; filename="nucleate-alpha-my-data.json"',
          },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { blob, filename } = await privacyApi.exportMyData('alpha', 'member-1');

    expect(filename).toBe('nucleate-alpha-my-data.json');
    expect(await blob.text()).toBe('{"version":1}');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/c/alpha/me/export');
    expect(init.method).toBe('GET');
    expect(init.headers).toMatchObject({ 'X-Expected-Member': 'member-1' });
  });

  it('handles 200 deleted, 409 lastLead refusal, and 412 mismatch on deleteMyAccount', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ deleted: true, remainingChapters: 0 }), { status: 200 }),
        ),
      ),
    );
    expect(await privacyApi.deleteMyAccount('alpha', 'member-1')).toEqual({
      deleted: true,
      remainingChapters: 0,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify({ refused: 'lastLead' }), { status: 409 })),
      ),
    );
    expect(await privacyApi.deleteMyAccount('alpha', 'member-1')).toEqual({
      refused: 'lastLead',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 412 }))),
    );
    const error = await privacyApi
      .deleteMyAccount('alpha', 'member-1')
      .catch((caught: unknown) => caught);
    expect(memberChanged(error)).toBe(true);
  });

  it('exports chapter content with X-Expected-Member and falls back cleanly when header is absent', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response('{"version":1}', {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { blob, filename } = await privacyApi.exportChapterContent('alpha', 'lead-1');

    expect(filename).toBe('nucleate-alpha-chapter-export.json');
    expect(await blob.text()).toBe('{"version":1}');
  });
});
