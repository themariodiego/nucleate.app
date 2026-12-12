import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLastPlace,
  LAST_PLACE_KEY,
  readLastPlaceFor,
  rememberLastPlace,
  safeChapterPath,
  shouldResumeLastPlace,
} from './last-place';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('safeChapterPath', () => {
  it('accepts safe chapter routes and normalizes a trailing slash', () => {
    expect(safeChapterPath('/alpha/board')).toEqual({ chapter: 'alpha', path: '/alpha/board' });
    expect(safeChapterPath('/alpha/task/task-123')).toEqual({
      chapter: 'alpha',
      path: '/alpha/task/task-123',
    });
    expect(safeChapterPath('/beta-2/playbooks/guide-1/')).toEqual({
      chapter: 'beta-2',
      path: '/beta-2/playbooks/guide-1',
    });
    expect(safeChapterPath('/alpha/notifications')).toEqual({
      chapter: 'alpha',
      path: '/alpha/notifications',
    });
  });

  it.each([
    '/',
    '/alpha',
    '/authorize',
    '/authorize/callback',
    '/demo',
    '/demo/inbox',
    '/sign-in',
    '/sign-in/link',
    '/invitation',
    '/invitation/token',
    '/components',
    '/settings/unsubscribe',
    '/api/session',
    'https://evil.example/alpha/board',
    '//evil.example/alpha/board',
    '/alpha/board?source=pwa',
    '/alpha/profile#skills',
    '/alpha/../beta/board',
    '/alpha/notifications/notice-1',
    '/Alpha/board',
    'javascript:alert(1)',
    '/alpha/board\n/beta/home',
  ])('rejects unsafe or non-chapter path %s', (candidate) => {
    expect(safeChapterPath(candidate)).toBeNull();
  });
});

describe('shouldResumeLastPlace', () => {
  it('returns true when launched via ?source=pwa or in standalone display mode', () => {
    expect(shouldResumeLastPlace('?source=pwa', false)).toBe(true);
    expect(shouldResumeLastPlace('?foo=1&source=pwa', false)).toBe(true);
    expect(shouldResumeLastPlace('', true)).toBe(true);
    expect(shouldResumeLastPlace('', false)).toBe(false);
    expect(shouldResumeLastPlace('?source=email', false)).toBe(false);
  });
});

describe('last-place storage lifecycle', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('remembers a verified chapter path and resumes when still in that chapter', () => {
    rememberLastPlace('alpha', 'member-1', '/alpha/board');
    expect(readLastPlaceFor(['alpha', 'beta'])).toBe('/alpha/board');
  });

  it('ignores mismatched chapter paths and never stores auth/demo paths', () => {
    rememberLastPlace('alpha', 'member-1', '/beta/board');
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull();

    rememberLastPlace('alpha', 'member-1', '/authorize');
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull();
  });

  it('clears the stored route on sign-out', () => {
    rememberLastPlace('alpha', 'member-1', '/alpha/task/t-1');
    clearLastPlace();
    expect(readLastPlaceFor(['alpha'])).toBeNull();
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull();
  });

  it('clears and refuses a stored route if the member no longer belongs to that chapter', () => {
    rememberLastPlace('alpha', 'member-1', '/alpha/board');
    expect(readLastPlaceFor(['beta'])).toBeNull();
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull();
  });

  it('clears corrupt or tampered storage entries safely', () => {
    localStorage.setItem(LAST_PLACE_KEY, 'not-json');
    expect(readLastPlaceFor(['alpha'])).toBeNull();
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull();

    localStorage.setItem(
      LAST_PLACE_KEY,
      JSON.stringify({ chapter: 'alpha', memberId: 'm1', path: '//evil.example/x' }),
    );
    expect(readLastPlaceFor(['alpha'])).toBeNull();
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull();
  });

  it('never throws when localStorage is blocked', () => {
    vi.stubGlobal('localStorage', {
      getItem() {
        throw new DOMException('Denied', 'SecurityError');
      },
      setItem() {
        throw new DOMException('Denied', 'SecurityError');
      },
      removeItem() {
        throw new DOMException('Denied', 'SecurityError');
      },
    });
    expect(() => {
      rememberLastPlace('alpha', 'member-1', '/alpha/board');
      clearLastPlace();
    }).not.toThrow();
    expect(readLastPlaceFor(['alpha'])).toBeNull();
  });
});
