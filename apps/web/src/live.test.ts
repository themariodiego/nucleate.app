import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keepLive, liveTiming } from './live';

/** A socket a test drives: what it was asked for, and what it tells. */
class FakeSocket {
  static made: FakeSocket[] = [];
  readonly listeners = new Map<string, ((event: unknown) => void)[]>();
  closedByTab = false;
  constructor(readonly url: string) {
    FakeSocket.made.push(this);
  }
  addEventListener(type: string, listener: (event: unknown) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close() {
    this.closedByTab = true;
  }
  tells(type: string, event: unknown = {}) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
  opens() {
    this.tells('open');
  }
  /** Lost, as the browser reports a dropped or a refused socket: not clean, code 1006. */
  lost() {
    this.tells('close', { wasClean: false, code: 1006 });
  }
}

const heard: string[] = [];
let reopened = 0;
/** What the chapter answers when the tab asks whether it may still open it, and how often it asked. */
let allowed = true;
let asked = 0;
const handlers = {
  onEvent: (event: string) => {
    heard.push(event);
  },
  onReopen: () => {
    reopened += 1;
  },
  stillAllowed: () => {
    asked += 1;
    return Promise.resolve(allowed);
  },
};
const live = (onRevoked?: () => void) =>
  keepLive(
    'ws://chapter/live',
    { ...handlers, ...(onRevoked && { onRevoked }) },
    (url) => new FakeSocket(url),
  );
const latest = () => FakeSocket.made.at(-1);

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.made = [];
  heard.length = 0;
  reopened = 0;
  allowed = true;
  asked = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

it('hands each word the store sends on, and asks the screen anew when the socket comes back, not the first time', () => {
  const stop = live();
  const first = latest();
  first?.opens();
  first?.tells('message', { data: 'tasks.changed' });
  expect(heard).toEqual(['tasks.changed']);
  expect(reopened).toBe(0);

  first?.lost();
  vi.advanceTimersByTime(liveTiming.firstWait);
  expect(FakeSocket.made).toHaveLength(2);
  latest()?.opens();
  expect(reopened).toBe(1);
  stop();
  expect(latest()?.closedByTab).toBe(true);
});

it('waits twice as long each time a socket is lost before it was open, a minute at most, and starts again from three seconds once one opens', () => {
  live();
  const waits: number[] = [];
  // Lost while trying: the next try waits longer each time.
  for (const expected of [3000, 6000, 12_000, 24_000]) {
    const before = FakeSocket.made.length;
    latest()?.lost();
    vi.advanceTimersByTime(expected - 1);
    expect(FakeSocket.made, `${expected}`).toHaveLength(before);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.made).toHaveLength(before + 1);
    waits.push(expected);
  }
  // Open at last: the wait is three seconds again when it is next lost.
  latest()?.opens();
  latest()?.lost();
  vi.advanceTimersByTime(3000);
  expect(FakeSocket.made).toHaveLength(6);
  expect(waits).toEqual([3000, 6000, 12_000, 24_000]);
});

it('never waits longer than a minute between tries', () => {
  live();
  latest()?.opens();
  let made = FakeSocket.made.length;
  for (let tries = 0; tries < 8; tries += 1) {
    latest()?.lost();
    // Each socket opened before it was lost, so the tab never gives up.
    vi.advanceTimersByTime(liveTiming.longestWait);
    expect(FakeSocket.made.length).toBe(made + 1);
    made += 1;
    latest()?.opens();
    vi.advanceTimersByTime(0);
  }
});

/** Five opens in a row refused, each waited out: what a network loss of a few minutes looks like to a tab. */
async function fiveRefused() {
  for (let refused = 1; refused <= liveTiming.refusalsAllowed; refused += 1) {
    latest()?.lost();
    await vi.advanceTimersByTimeAsync(liveTiming.longestWait);
  }
}

it('asks whether it may still open the chapter after five refused opens, and stops only when told it may not, or when the store closed the socket on purpose', async () => {
  allowed = false;
  const revoked = vi.fn();
  live(revoked);
  await fiveRefused();
  expect(asked).toBe(1);
  expect(revoked).toHaveBeenCalledOnce();
  expect(FakeSocket.made).toHaveLength(liveTiming.refusalsAllowed);

  FakeSocket.made = [];
  live();
  latest()?.opens();
  latest()?.tells('close', { wasClean: true, code: 1000 });
  await vi.advanceTimersByTimeAsync(liveTiming.longestWait);
  expect(FakeSocket.made).toHaveLength(1);
  expect(asked).toBe(1);
});

it('goes on trying at the longest wait while the chapter does not say it may not: a network that is down ends nothing', async () => {
  const revoked = vi.fn();
  live(revoked);
  // Open once, then the network goes: the first try after it is lost is three seconds later.
  latest()?.opens();
  latest()?.lost();
  await vi.advanceTimersByTimeAsync(liveTiming.firstWait);
  const tries = () => FakeSocket.made.length - 1;
  await fiveRefused();
  // Told it may still open the chapter: the sixth try, a minute later, and the question again after five more.
  expect([asked, tries()]).toEqual([1, liveTiming.refusalsAllowed + 1]);
  await fiveRefused();
  expect([asked, tries()]).toEqual([2, 2 * liveTiming.refusalsAllowed + 1]);
  // The network is back: the socket opens, the screen asks anew, and the waits start over.
  latest()?.opens();
  expect(reopened).toBe(1);
  latest()?.lost();
  await vi.advanceTimersByTimeAsync(liveTiming.firstWait);
  expect(tries()).toBe(2 * liveTiming.refusalsAllowed + 2);
  expect(revoked).not.toHaveBeenCalled();
});

it('opens nothing more once the screen stopped it while the chapter was being asked', async () => {
  const stop = live();
  await fiveRefused();
  stop();
  await vi.advanceTimersByTimeAsync(liveTiming.longestWait);
  expect(FakeSocket.made).toHaveLength(liveTiming.refusalsAllowed + 1);
});

it('opens nothing more once the screen has stopped it', () => {
  const stop = live();
  latest()?.opens();
  stop();
  latest()?.lost();
  vi.advanceTimersByTime(liveTiming.longestWait);
  expect(FakeSocket.made).toHaveLength(1);
});

it('immediately tells the open view when the chapter closes a revoked membership', () => {
  const onRevoked = vi.fn();
  const stop = keepLive(
    'ws://chapter/live',
    { ...handlers, onRevoked },
    (url) => new FakeSocket(url),
  );
  latest()?.opens();
  latest()?.tells('close', { wasClean: true, code: 1000, reason: 'No longer a member' });
  expect(onRevoked).toHaveBeenCalledOnce();
  stop();
});
