import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLastPlace,
  LAST_PLACE_KEY,
  readLastPlaceFor,
  rememberLastPlace,
  safeChapterPath,
  shouldResumeLastPlace,
  verifyLastPlace,
} from './last-place';
import { DRAFT_STORAGE_KEY } from './boot';
import { OFFLINE_PREFIX } from './offline-shell';
import { announceSessionChange, isWipeSessionMessage } from '../session-change';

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
    vi.stubGlobal('sessionStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('remembers a verified chapter path and returns chapter, memberId and path when allowed', () => {
    rememberLastPlace('alpha', 'member-1', '/alpha/board');
    expect(readLastPlaceFor(['alpha', 'beta'])).toEqual({
      chapter: 'alpha',
      memberId: 'member-1',
      path: '/alpha/board',
    });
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

  it('resumes only when server verification confirms the same member in that chapter', async () => {
    rememberLastPlace('alpha', 'member-a', '/alpha/task/t-42');
    const saved = readLastPlaceFor(['alpha']);
    expect(saved).not.toBeNull();
    if (!saved) return;

    const checkMember = vi.fn(() => Promise.resolve({ member: { id: 'member-a' } }));
    expect(await verifyLastPlace(saved, checkMember)).toBe('/alpha/task/t-42');
    expect(checkMember).toHaveBeenCalledWith('alpha', 'member-a');
    expect(localStorage.getItem(LAST_PLACE_KEY)).not.toBeNull();
  });

  it('clears and refuses resume when another member in the same chapter signs in (412 or mismatch)', async () => {
    rememberLastPlace('alpha', 'member-a', '/alpha/task/private-42');
    const savedFor412 = readLastPlaceFor(['alpha']);
    expect(savedFor412).not.toBeNull();
    if (!savedFor412) return;
    const reject412 = vi.fn(() => Promise.reject(new Error('412')));
    expect(await verifyLastPlace(savedFor412, reject412)).toBeNull();
    expect(reject412).toHaveBeenCalledWith('alpha', 'member-a');
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull();

    rememberLastPlace('alpha', 'member-a', '/alpha/growth/one-on-ones/ooo-9');
    const savedForMismatch = readLastPlaceFor(['alpha']);
    expect(savedForMismatch).not.toBeNull();
    if (!savedForMismatch) return;
    const differentMember = vi.fn(() => Promise.resolve({ member: { id: 'member-b' } }));
    expect(await verifyLastPlace(savedForMismatch, differentMember)).toBeNull();
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull();
  });

  it('does not navigate or clear storage if verification is cancelled before resolving', async () => {
    rememberLastPlace('alpha', 'member-a', '/alpha/task/t-99');
    const saved = readLastPlaceFor(['alpha']);
    expect(saved).not.toBeNull();
    if (!saved) return;
    let cancelled = false;
    const checkMember = vi.fn(() => {
      cancelled = true;
      return Promise.reject(new Error('412'));
    });
    expect(await verifyLastPlace(saved, checkMember, () => cancelled)).toBeNull();
    expect(localStorage.getItem(LAST_PLACE_KEY)).not.toBeNull();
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

  it('wipes all unsent member draft prefixes in localStorage and sessionStorage while leaving non-member markers intact', () => {
    const localDraftKeys = [
      LAST_PLACE_KEY,
      `${OFFLINE_PREFIX}tasks:alpha:m1`,
      'feedback:alpha:m1',
      'comment:alpha:t1:m1',
      'comment:alpha:t1:m1:c1',
      'feed-comment:alpha:m1:item1',
      'guide:alpha:m1:new',
      'guide:alpha:m1:g1~body~sub1',
      'guide-suggestion:alpha:m1:g1',
      'opportunity:alpha:m1',
      'xp-correction:alpha:m1:m2',
      'correction:alpha:m1:m2',
      'onboarding:alpha:m1',
      'perk:alpha:m1',
      'season:alpha:m1',
      'board-filter:alpha:m1',
      '["alpha","m1","evt1"]:role',
      '["alpha","m1","evt1"]:budget:DKK',
      '["alpha","m1","evt1"]:wrap',
    ];
    for (const key of localDraftKeys) localStorage.setItem(key, '{"text":"secret"}');
    localStorage.setItem('demo-door', 'people');

    const sessionDraftKeys = [
      DRAFT_STORAGE_KEY,
      'proposal:alpha:m1',
      'focus-record:alpha:m1:sess1',
      '["planning","alpha","m1","proposals","p1"]',
      'notification-read:alpha:m1:n1:r1',
      '["alpha","m1","evt1"]:budget:DKK',
      '["alpha","m1","evt1"]:wrap',
    ];
    for (const key of sessionDraftKeys) sessionStorage.setItem(key, '{"text":"secret"}');
    sessionStorage.setItem('request-to-connect', '/authorize?client_id=test');

    clearLastPlace();

    for (const key of localDraftKeys) {
      expect(localStorage.getItem(key), `localStorage ${key}`).toBeNull();
    }
    expect(localStorage.getItem('demo-door')).toBe('people');

    for (const key of sessionDraftKeys) {
      expect(sessionStorage.getItem(key), `sessionStorage ${key}`).toBeNull();
    }
    expect(sessionStorage.getItem('request-to-connect')).toBe('/authorize?client_id=test');
  });

  it('wipes proposal drafts and return markers on explicit sign-out or account deletion and broadcasts session change', () => {
    const posted: unknown[] = [];
    class FakeBroadcastChannel {
      readonly name: string;
      constructor(name: string) {
        this.name = name;
      }
      postMessage(data: unknown) {
        posted.push({ channel: this.name, data });
      }
      close() {
        // no-op
      }
    }
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);

    sessionStorage.setItem(
      'return-to-event-proposals',
      JSON.stringify(['alpha', 'm1', '', 'proposals']),
    );
    sessionStorage.setItem('proposal:alpha:m1', '{"title":"Draft event"}');
    sessionStorage.setItem('proposal:alpha:m2', '{"title":"Other draft"}');
    localStorage.setItem('feedback:alpha:m1', '{"body":"Unsent feedback"}');
    localStorage.setItem('xp-correction:alpha:m1:m2', '{"reason":"Draft correction"}');

    // Passive recovery clear preserves only proposal:* while still wiping localStorage drafts.
    clearLastPlace({ keepSessionProposal: true });
    expect(sessionStorage.getItem('proposal:alpha:m1')).not.toBeNull();
    expect(localStorage.getItem('feedback:alpha:m1')).toBeNull();
    expect(localStorage.getItem('xp-correction:alpha:m1:m2')).toBeNull();

    // Explicit account deletion wipes even pending proposal recovery and broadcasts to other tabs.
    announceSessionChange('account-deleted');
    expect(sessionStorage.getItem('proposal:alpha:m1')).toBeNull();
    expect(sessionStorage.getItem('proposal:alpha:m2')).toBeNull();
    expect(sessionStorage.getItem('return-to-event-proposals')).toBeNull();
    expect(posted).toEqual([
      { channel: 'nucleate-session-changed', data: { reason: 'account-deleted' } },
    ]);
    expect(isWipeSessionMessage({ reason: 'account-deleted' })).toBe(true);
    expect(isWipeSessionMessage({ reason: 'signed-out' })).toBe(true);
    expect(isWipeSessionMessage(null)).toBe(false);
  });
});
