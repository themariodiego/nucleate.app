import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLastPlace,
  clearPendingProposalDrafts,
  dismissRelease,
  hasPendingProposalReturn,
  LAST_PLACE_KEY,
  readDismissedRelease,
  readLastPlaceFor,
  rememberLastPlace,
  safeChapterPath,
  shouldResumeLastPlace,
  verifyLastPlace,
  whatsNewDismissedKey,
} from './last-place';
import { DRAFT_STORAGE_KEY } from './boot';
import { OFFLINE_PREFIX } from './offline-shell';
import {
  announceSessionChange,
  isDeletingAccount,
  isWipeSessionMessage,
  listenForSessionWipe,
  setDeletingAccount,
} from '../session-change';
import { keepProposalReturn, proposalAfterSignIn } from '../events/proposal-return';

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

  it('clears the stored route and dismissed What’s new keys on sign-out', () => {
    rememberLastPlace('alpha', 'member-1', '/alpha/task/t-1');
    dismissRelease('alpha', 'member-1', '1.3.0');
    dismissRelease('alpha', 'member-2', '1.2.0');
    expect(readDismissedRelease('alpha', 'member-1')).toBe('1.3.0');
    expect(readDismissedRelease('alpha', 'member-2')).toBe('1.2.0');
    clearLastPlace();
    expect(readLastPlaceFor(['alpha'])).toBeNull();
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull();
    expect(localStorage.getItem(whatsNewDismissedKey('alpha', 'member-1'))).toBeNull();
    expect(localStorage.getItem(whatsNewDismissedKey('alpha', 'member-2'))).toBeNull();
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

    // Explicit sign-out also wipes everything and broadcasts 'signed-out'.
    sessionStorage.setItem('proposal:alpha:m1', '{"title":"Before sign-out"}');
    localStorage.setItem('feedback:alpha:m1', '{"body":"Before sign-out"}');
    announceSessionChange('signed-out');
    expect(sessionStorage.getItem('proposal:alpha:m1')).toBeNull();
    expect(localStorage.getItem('feedback:alpha:m1')).toBeNull();
    expect(posted).toEqual([
      { channel: 'nucleate-session-changed', data: { reason: 'account-deleted' } },
      { channel: 'nucleate-session-changed', data: { reason: 'signed-out' } },
    ]);

    // Accepting an invitation as a newly signed-in user also wipes pending proposal drafts and return markers.
    sessionStorage.setItem(
      'return-to-event-proposals',
      JSON.stringify(['alpha', 'm1', 'new', 'proposals']),
    );
    sessionStorage.setItem('proposal:alpha:m1', '{"title":"Prior proposer draft"}');
    localStorage.setItem('feedback:alpha:m1', '{"body":"Prior member feedback"}');
    announceSessionChange('invitation-signed-in');
    expect(sessionStorage.getItem('proposal:alpha:m1')).toBeNull();
    expect(sessionStorage.getItem('return-to-event-proposals')).toBeNull();
    expect(localStorage.getItem('feedback:alpha:m1')).toBeNull();
    expect(posted).toEqual([
      { channel: 'nucleate-session-changed', data: { reason: 'account-deleted' } },
      { channel: 'nucleate-session-changed', data: { reason: 'signed-out' } },
      { channel: 'nucleate-session-changed', data: { reason: 'invitation-signed-in' } },
    ]);

    expect(isWipeSessionMessage({ reason: 'account-deleted' })).toBe(true);
    expect(isWipeSessionMessage({ reason: 'signed-out' })).toBe(true);
    expect(isWipeSessionMessage({ reason: 'invitation-signed-in' })).toBe(true);
    expect(isWipeSessionMessage(null)).toBe(false);

    // Deleting-account flag toggles cleanly.
    expect(isDeletingAccount()).toBe(false);
    setDeletingAccount(true);
    expect(isDeletingAccount()).toBe(true);
    setDeletingAccount(false);
    expect(isDeletingAccount()).toBe(false);
  });

  it('wipes stored drafts on non-chapter tabs when another tab broadcasts sign-out or account deletion', () => {
    const channels = new Set<FakeHubChannel>();
    class FakeHubChannel {
      readonly name: string;
      private readonly listeners = new Set<(event: MessageEvent) => void>();
      constructor(name: string) {
        this.name = name;
        channels.add(this);
      }
      addEventListener(type: string, listener: (event: MessageEvent) => void) {
        if (type === 'message') this.listeners.add(listener);
      }
      removeEventListener(type: string, listener: (event: MessageEvent) => void) {
        if (type === 'message') this.listeners.delete(listener);
      }
      postMessage(data: unknown) {
        for (const peer of channels) {
          if (peer !== this && peer.name === this.name) {
            for (const listener of peer.listeners) listener({ data } as MessageEvent);
          }
        }
      }
      close() {
        channels.delete(this);
        this.listeners.clear();
      }
    }
    vi.stubGlobal('BroadcastChannel', FakeHubChannel);

    const stop = listenForSessionWipe();
    try {
      sessionStorage.setItem(
        'return-to-event-proposals',
        JSON.stringify(['alpha', 'm1', '', 'proposals']),
      );
      sessionStorage.setItem('proposal:alpha:m1', '{"title":"Draft on /privacy tab"}');
      localStorage.setItem('feedback:alpha:m1', '{"body":"Draft feedback on / tab"}');

      // Plain account-switch (null payload) does not wipe this tab's sessionStorage proposal draft.
      const otherTab = new FakeHubChannel('nucleate-session-changed');
      otherTab.postMessage(null);
      expect(sessionStorage.getItem('proposal:alpha:m1')).not.toBeNull();

      // Cross-tab sign-out immediately wipes both localStorage and sessionStorage drafts.
      otherTab.postMessage({ reason: 'signed-out' });
      expect(sessionStorage.getItem('proposal:alpha:m1')).toBeNull();
      expect(sessionStorage.getItem('return-to-event-proposals')).toBeNull();
      expect(localStorage.getItem('feedback:alpha:m1')).toBeNull();

      // Cross-tab account deletion also wipes immediately.
      sessionStorage.setItem('proposal:alpha:m2', '{"title":"Draft on /sign-in tab"}');
      otherTab.postMessage({ reason: 'account-deleted' });
      expect(sessionStorage.getItem('proposal:alpha:m2')).toBeNull();

      // Cross-tab invitation sign-in (new user) also wipes immediately.
      sessionStorage.setItem(
        'return-to-event-proposals',
        JSON.stringify(['alpha', 'm1', 'new', 'proposals']),
      );
      sessionStorage.setItem('proposal:alpha:m1', '{"title":"Prior draft on shared tab"}');
      otherTab.postMessage({ reason: 'invitation-signed-in' });
      expect(sessionStorage.getItem('proposal:alpha:m1')).toBeNull();
      expect(sessionStorage.getItem('return-to-event-proposals')).toBeNull();
      otherTab.close();
    } finally {
      stop();
    }
  });

  it('wipes leftover proposal drafts when proposalAfterSignIn rejects a member mismatch or error, and clears stale proposals on signed-in Start', async () => {
    // Matching member returns the proposal URL and keeps their own proposal draft intact.
    keepProposalReturn('alpha', 'm1', 'new', 'proposals');
    sessionStorage.setItem('proposal:alpha:m1', '{"title":"My own proposal"}');
    const matched = await proposalAfterSignIn(() =>
      Promise.resolve({ chapter: { slug: 'alpha' }, member: { id: 'm1' } }),
    );
    expect(matched).toBe('/alpha/events/proposals/new');
    expect(sessionStorage.getItem('proposal:alpha:m1')).toBe('{"title":"My own proposal"}');

    // Different member (member ID mismatch) wipes Member A's proposal:* and localStorage drafts!
    keepProposalReturn('alpha', 'm1', 'new', 'proposals');
    sessionStorage.setItem('proposal:alpha:m1', '{"title":"Member A secret proposal"}');
    localStorage.setItem('feedback:alpha:m1', '{"body":"Member A feedback"}');
    const mismatched = await proposalAfterSignIn(() =>
      Promise.resolve({ chapter: { slug: 'alpha' }, member: { id: 'm2' } }),
    );
    expect(mismatched).toBeUndefined();
    expect(sessionStorage.getItem('proposal:alpha:m1')).toBeNull();
    expect(sessionStorage.getItem('return-to-event-proposals')).toBeNull();
    expect(localStorage.getItem('feedback:alpha:m1')).toBeNull();

    // Verification error (e.g. 412 X-Expected-Member refusal) also wipes leftover drafts!
    keepProposalReturn('alpha', 'm1', 'new', 'proposals');
    sessionStorage.setItem('proposal:alpha:m1', '{"title":"Member A draft before 412"}');
    const errored = await proposalAfterSignIn(() => Promise.reject(new Error('412')));
    expect(errored).toBeUndefined();
    expect(sessionStorage.getItem('proposal:alpha:m1')).toBeNull();
    expect(sessionStorage.getItem('return-to-event-proposals')).toBeNull();

    // clearPendingProposalDrafts clears stale proposals and planning drafts when Start mounts signed-in without erasing last-place.
    rememberLastPlace('alpha', 'm2', '/alpha/board');
    keepProposalReturn('alpha', 'm1', 'alpha-lab', 'review');
    sessionStorage.setItem('proposal:alpha:m1', '{"title":"Stale proposal"}');
    sessionStorage.setItem(
      '["planning","alpha","m1","proposal-reviews","alpha-lab"]',
      '{"text":"Stale review question"}',
    );
    clearPendingProposalDrafts();
    expect(sessionStorage.getItem('proposal:alpha:m1')).toBeNull();
    expect(
      sessionStorage.getItem('["planning","alpha","m1","proposal-reviews","alpha-lab"]'),
    ).toBeNull();
    expect(sessionStorage.getItem('return-to-event-proposals')).toBeNull();
    expect(readLastPlaceFor(['alpha'])).toMatchObject({ path: '/alpha/board' });
  });

  it('preserves planning review drafts during passive recovery, clears shell state without wiping member drafts when keepMemberDrafts is set, and survives throwing storage getters', () => {
    const planningKey = '["planning","alpha","m1","proposal-reviews","alpha-lab"]';
    const crewBudgetKey = '["alpha","m1","evt1"]:budget:DKK';
    const crewRoleKey = '["alpha","m1","evt1"]:role';

    // Passive proposal/planning return (and 403/404 withheld recovery) preserves only proposal:* and ["planning", while wiping last-place, offline:*, update-drafts, localStorage drafts, dismissed What's new markers, and other sessionStorage drafts.
    rememberLastPlace('alpha', 'm1', '/alpha/events/proposals/new');
    dismissRelease('alpha', 'm1', '1.3.0');
    localStorage.setItem(`${OFFLINE_PREFIX}tasks:alpha:m1`, '[]');
    sessionStorage.setItem(DRAFT_STORAGE_KEY, '{"draft":true}');
    keepProposalReturn('alpha', 'm1', 'alpha-lab', 'review');
    sessionStorage.setItem(planningKey, '{"text":"My pending question"}');
    sessionStorage.setItem('proposal:alpha:m1', '{"title":"Draft event"}');
    sessionStorage.setItem('focus-record:alpha:m1:sess1', '{"notes":"Focus"}');
    sessionStorage.setItem('notification-read:alpha:m1:n1:r1', '1');
    sessionStorage.setItem(crewBudgetKey, '{"name":"Room supplies"}');
    localStorage.setItem('feedback:alpha:m1', '{"body":"Unsent feedback"}');
    clearLastPlace({ keepSessionProposal: true });
    expect(sessionStorage.getItem(planningKey)).toBe('{"text":"My pending question"}');
    expect(sessionStorage.getItem('proposal:alpha:m1')).toBe('{"title":"Draft event"}');
    expect(sessionStorage.getItem('focus-record:alpha:m1:sess1')).toBeNull();
    expect(sessionStorage.getItem('notification-read:alpha:m1:n1:r1')).toBeNull();
    expect(sessionStorage.getItem(crewBudgetKey)).toBeNull();
    expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull();
    expect(localStorage.getItem(whatsNewDismissedKey('alpha', 'm1'))).toBeNull();
    expect(localStorage.getItem(`${OFFLINE_PREFIX}tasks:alpha:m1`)).toBeNull();
    expect(localStorage.getItem('feedback:alpha:m1')).toBeNull();

    // Explicit sign-out wipes planning drafts too.
    announceSessionChange('signed-out');
    expect(sessionStorage.getItem(planningKey)).toBeNull();
    expect(sessionStorage.getItem('proposal:alpha:m1')).toBeNull();
    expect(sessionStorage.getItem('return-to-event-proposals')).toBeNull();

    // Passive withheld clear wipes last-place, offline cache, and update-drafts without wiping member-keyed drafts or dismissed markers.
    rememberLastPlace('alpha', 'm1', '/alpha/events/evt1/crew');
    dismissRelease('alpha', 'm1', '1.3.0');
    localStorage.setItem(`${OFFLINE_PREFIX}tasks:alpha:m1`, '[]');
    sessionStorage.setItem(DRAFT_STORAGE_KEY, '{"draft":true}');
    localStorage.setItem(crewRoleKey, '{"name":"Evening host"}');
    localStorage.setItem(crewBudgetKey, '{"name":"Room supplies"}');
    sessionStorage.setItem(crewBudgetKey, '{"name":"Room supplies"}');
    sessionStorage.setItem(planningKey, '{"text":"My pending question"}');
    clearLastPlace({ keepMemberDrafts: true });
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull();
    expect(localStorage.getItem(`${OFFLINE_PREFIX}tasks:alpha:m1`)).toBeNull();
    expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
    expect(readDismissedRelease('alpha', 'm1')).toBe('1.3.0');
    expect(localStorage.getItem(crewRoleKey)).toBe('{"name":"Evening host"}');
    expect(localStorage.getItem(crewBudgetKey)).toBe('{"name":"Room supplies"}');
    expect(sessionStorage.getItem(crewBudgetKey)).toBe('{"name":"Room supplies"}');
    expect(sessionStorage.getItem(planningKey)).toBe('{"text":"My pending question"}');

    // Throwing getters on globalThis.localStorage / globalThis.sessionStorage (e.g. sandboxed browsers) never throw.
    const localDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const sessionDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
    try {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('Unavailable', 'SecurityError');
        },
      });
      Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        get() {
          throw new DOMException('Unavailable', 'SecurityError');
        },
      });
      expect(() => {
        rememberLastPlace('alpha', 'm1', '/alpha/board');
        dismissRelease('alpha', 'm1', '1.3.0');
        clearLastPlace();
        clearLastPlace({ keepMemberDrafts: true });
        clearLastPlace({ keepSessionProposal: true });
        clearPendingProposalDrafts();
      }).not.toThrow();
      expect(readDismissedRelease('alpha', 'm1')).toBeNull();
      expect(hasPendingProposalReturn()).toBe(false);
      expect(readLastPlaceFor(['alpha'])).toBeNull();
    } finally {
      if (localDescriptor) Object.defineProperty(globalThis, 'localStorage', localDescriptor);
      if (sessionDescriptor) Object.defineProperty(globalThis, 'sessionStorage', sessionDescriptor);
    }
  });
});
