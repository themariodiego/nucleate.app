import type { Me } from '@nucleate/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { offlineGeneration, OFFLINE_PREFIX } from '../pwa/offline-shell';
import {
  loadChapterMe,
  prefetchChapterMe,
  resetPrefetchedChapterMeForTest,
  takePrefetchedChapterMe,
} from './chapter-shell';

class TrackingTarget extends EventTarget {
  counts = new Map<string, number>();

  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void {
    super.addEventListener(type, listener, options);
    this.counts.set(type, (this.counts.get(type) ?? 0) + 1);
  }

  override removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ): void {
    super.removeEventListener(type, listener, options);
    this.counts.set(type, Math.max(0, (this.counts.get(type) ?? 0) - 1));
  }
}

class FakeBroadcastChannel extends TrackingTarget {
  static instances: FakeBroadcastChannel[] = [];
  closed = false;

  constructor(readonly name: string) {
    super();
    FakeBroadcastChannel.instances.push(this);
  }

  postMessage(data: unknown): void {
    for (const peer of FakeBroadcastChannel.instances) {
      if (peer !== this && !peer.closed && peer.name === this.name) {
        peer.dispatchEvent(new MessageEvent('message', { data }));
      }
    }
  }

  close(): void {
    this.closed = true;
  }
}

class MemoryStorage implements Storage {
  #store = new Map<string, string>();
  get length() {
    return this.#store.size;
  }
  clear() {
    this.#store.clear();
  }
  getItem(key: string) {
    return this.#store.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.#store.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.#store.delete(key);
  }
  setItem(key: string, value: string) {
    this.#store.set(key, value);
  }
}

const sampleMe = (slug: string, id: string, name: string): Me => ({
  chapter: { slug, name: slug === 'alpha' ? 'Alpha' : 'Beta', accent: 'green' },
  member: {
    id,
    name,
    role: 'member',
    email: `${id}@nucleate.test`,
    photo: null,
    line: 'Demo bio',
    work: 'Demo work',
    skills: ['Outreach'],
    wants: ['Partnerships'],
    timeZone: 'Europe/Copenhagen',
    showEmail: false,
    showWorking: true,
    onPartnershipsTeam: false,
  },
});

const flushMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

describe('chapter /me prefetch invalidation', () => {
  let win: TrackingTarget;
  let doc: TrackingTarget & { hidden: boolean };
  let storage: MemoryStorage;

  beforeEach(() => {
    FakeBroadcastChannel.instances = [];
    win = new TrackingTarget();
    doc = Object.assign(new TrackingTarget(), { hidden: false });
    storage = new MemoryStorage();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
  });

  afterEach(() => {
    resetPrefetchedChapterMeForTest();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const expectNoLeakedListeners = () => {
    expect(win.counts.get('pagehide') ?? 0).toBe(0);
    expect(doc.counts.get('visibilitychange') ?? 0).toBe(0);
    for (const channel of FakeBroadcastChannel.instances) {
      expect(channel.closed).toBe(true);
      expect(channel.counts.get('message') ?? 0).toBe(0);
    }
  };

  it('wipes prefetchedMe, calls clearOfflineData, and detaches listeners on sessionChannel broadcast', async () => {
    storage.setItem(`${OFFLINE_PREFIX}me:alpha`, JSON.stringify(sampleMe('alpha', 'm1', 'Nora')));
    const firstMe = sampleMe('alpha', 'm1', 'Nora');
    const secondMe = sampleMe('alpha', 'm2', 'Tariq');
    const meSpy = vi
      .spyOn(api, 'me')
      .mockResolvedValueOnce(firstMe)
      .mockResolvedValueOnce(secondMe);

    const genBefore = offlineGeneration();
    prefetchChapterMe('alpha');
    await flushMicrotasks();

    const sender = new FakeBroadcastChannel('nucleate-session-changed');
    sender.postMessage(null);
    sender.close();

    expect(offlineGeneration()).toBeGreaterThan(genBefore);
    expect(storage.getItem(`${OFFLINE_PREFIX}me:alpha`)).toBeNull();
    expect(takePrefetchedChapterMe('alpha')).toBeUndefined();
    expectNoLeakedListeners();

    // Subsequent loadChapterMe must make a fresh api.me call rather than reusing wiped state.
    const fresh = await loadChapterMe('alpha');
    expect(fresh).toEqual(secondMe);
    expect(meSpy).toHaveBeenCalledTimes(2);
  });

  it('wipes prefetchedMe and detaches listeners on visibilitychange when hidden, ignoring visible', async () => {
    const firstMe = sampleMe('alpha', 'm1', 'Nora');
    const secondMe = sampleMe('alpha', 'm1', 'Nora Updated');
    const meSpy = vi
      .spyOn(api, 'me')
      .mockResolvedValueOnce(firstMe)
      .mockResolvedValueOnce(secondMe);

    prefetchChapterMe('alpha');
    await flushMicrotasks();

    // Firing visibilitychange while still visible keeps the entry intact.
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(doc.counts.get('visibilitychange')).toBe(1);

    // Switching to hidden wipes the entry and detaches all listeners.
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(takePrefetchedChapterMe('alpha')).toBeUndefined();
    expectNoLeakedListeners();

    expect(await loadChapterMe('alpha')).toEqual(secondMe);
    expect(meSpy).toHaveBeenCalledTimes(2);
  });

  it('wipes prefetchedMe and detaches listeners on pagehide', async () => {
    const firstMe = sampleMe('alpha', 'm1', 'Nora');
    const secondMe = sampleMe('alpha', 'm1', 'Nora Fresh');
    const meSpy = vi
      .spyOn(api, 'me')
      .mockResolvedValueOnce(firstMe)
      .mockResolvedValueOnce(secondMe);

    prefetchChapterMe('alpha');
    await flushMicrotasks();

    win.dispatchEvent(new Event('pagehide'));
    expect(takePrefetchedChapterMe('alpha')).toBeUndefined();
    expectNoLeakedListeners();

    expect(await loadChapterMe('alpha')).toEqual(secondMe);
    expect(meSpy).toHaveBeenCalledTimes(2);
  });

  it('clears prefetchedMe immediately on rejection and never keeps a rejected promise around', async () => {
    const recovered = sampleMe('alpha', 'm1', 'Nora');
    const meSpy = vi
      .spyOn(api, 'me')
      .mockRejectedValueOnce(new Error('network blip'))
      .mockResolvedValueOnce(recovered);

    prefetchChapterMe('alpha');
    // Allow bootOffline's dynamic import + rejection chain to settle.
    await vi.waitFor(() => {
      expect(win.counts.get('pagehide') ?? 0).toBe(0);
    });

    expect(takePrefetchedChapterMe('alpha')).toBeUndefined();
    expectNoLeakedListeners();

    expect(await loadChapterMe('alpha')).toEqual(recovered);
    expect(meSpy).toHaveBeenCalledTimes(2);
  });

  it('expires unconsumed entries after 5 seconds and detaches all listeners', async () => {
    vi.useFakeTimers();
    const firstMe = sampleMe('alpha', 'm1', 'Nora');
    const secondMe = sampleMe('alpha', 'm1', 'Nora Refetched');
    const meSpy = vi
      .spyOn(api, 'me')
      .mockResolvedValueOnce(firstMe)
      .mockResolvedValueOnce(secondMe);

    prefetchChapterMe('alpha');
    await flushMicrotasks();

    // Still active just before TTL expires.
    vi.advanceTimersByTime(4_999);
    expect(win.counts.get('pagehide')).toBe(1);

    // At 5_000 ms, TTL clears the unconsumed entry and detaches listeners.
    vi.advanceTimersByTime(1);
    expect(takePrefetchedChapterMe('alpha')).toBeUndefined();
    expectNoLeakedListeners();

    expect(await loadChapterMe('alpha')).toEqual(secondMe);
    expect(meSpy).toHaveBeenCalledTimes(2);
  });

  it('never reuses an already-settled entry across a new prefetchChapterMe call and cleans up on consumption', async () => {
    let resolveFirst!: (value: Me) => void;
    const firstPromise = new Promise<Me>((resolve) => {
      resolveFirst = resolve;
    });
    const firstMe = sampleMe('alpha', 'm1', 'Nora');
    const secondMe = sampleMe('alpha', 'm1', 'Nora Fresh');
    const meSpy = vi
      .spyOn(api, 'me')
      .mockReturnValueOnce(firstPromise)
      .mockResolvedValueOnce(secondMe);

    // Concurrent prefetch while in-flight deduplicates the pending fetch.
    prefetchChapterMe('alpha');
    prefetchChapterMe('alpha');
    expect(meSpy).toHaveBeenCalledTimes(1);

    resolveFirst(firstMe);
    await flushMicrotasks();

    // Calling prefetchChapterMe again after settlement starts a fresh request and cleans up the old entry.
    prefetchChapterMe('alpha');
    expect(meSpy).toHaveBeenCalledTimes(2);
    await flushMicrotasks();

    expect(takePrefetchedChapterMe('alpha')).toEqual(secondMe);
    expectNoLeakedListeners();
  });
});
