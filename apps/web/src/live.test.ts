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
const handlers = {
  onEvent: (event: string) => {
    heard.push(event);
  },
  onReopen: () => {
    reopened += 1;
  },
};
const live = () => keepLive('ws://chapter/live', handlers, (url) => new FakeSocket(url));
const latest = () => FakeSocket.made.at(-1);

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.made = [];
  heard.length = 0;
  reopened = 0;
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

it('stops asking after five opens in a row were refused, and after the store closed the socket on purpose', () => {
  live();
  for (let refused = 1; refused <= liveTiming.refusalsAllowed; refused += 1) {
    latest()?.lost();
    vi.advanceTimersByTime(liveTiming.longestWait);
  }
  expect(FakeSocket.made).toHaveLength(liveTiming.refusalsAllowed);

  FakeSocket.made = [];
  live();
  latest()?.opens();
  latest()?.tells('close', { wasClean: true, code: 1000 });
  vi.advanceTimersByTime(liveTiming.longestWait);
  expect(FakeSocket.made).toHaveLength(1);
});

it('opens nothing more once the screen has stopped it', () => {
  const stop = live();
  latest()?.opens();
  stop();
  latest()?.lost();
  vi.advanceTimersByTime(liveTiming.longestWait);
  expect(FakeSocket.made).toHaveLength(1);
});
