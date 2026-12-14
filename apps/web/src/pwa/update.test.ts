import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearSavedDrafts,
  DRAFT_STORAGE_KEY,
  initPwa,
  pwaState,
  registerServiceWorker,
  resetPwaBootForTest,
  UPDATE_EVENT,
  UPDATE_READY_TRIGGER,
} from './boot';
import { triggerAppUpdate } from './update';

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

class FakeServiceWorker extends EventTarget {
  state: ServiceWorkerState;
  postMessage = vi.fn();
  constructor(state: ServiceWorkerState = 'installed') {
    super();
    this.state = state;
  }
}

class FakeRegistration extends EventTarget {
  waiting: FakeServiceWorker | null = null;
  installing: FakeServiceWorker | null = null;
}

class FakeServiceWorkerContainer extends EventTarget {
  controller: FakeServiceWorker | null = null;
  register = vi.fn();
}

describe('service worker update detection & refresh controller (story 12.3)', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', storage);
    vi.stubGlobal('document', {
      readyState: 'complete',
      querySelector: () => null,
      querySelectorAll: () => [],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    clearSavedDrafts();
    resetPwaBootForTest();
    vi.unstubAllGlobals();
  });

  it('posts SKIP_WAITING, sets pwaState.updating, and reloads once when controllerchange fires', () => {
    vi.useFakeTimers();
    const swContainer = new FakeServiceWorkerContainer();
    vi.stubGlobal('navigator', { serviceWorker: swContainer });

    const waiting = new FakeServiceWorker('installed');
    const reload = vi.fn();

    triggerAppUpdate(
      'alpha',
      'member-1',
      '/alpha/task/new',
      waiting as unknown as ServiceWorker,
      reload,
    );

    expect(pwaState.updating).toBe(true);
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();

    swContainer.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);

    // Fallback timer must not trigger a second reload after controllerchange already ran.
    vi.advanceTimersByTime(1000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads via fallback timer when controllerchange does not arrive', () => {
    vi.useFakeTimers();
    const swContainer = new FakeServiceWorkerContainer();
    vi.stubGlobal('navigator', { serviceWorker: swContainer });

    const waiting = new FakeServiceWorker('installed');
    const reload = vi.fn();

    triggerAppUpdate(
      'alpha',
      'member-1',
      '/alpha/task/new',
      waiting as unknown as ServiceWorker,
      reload,
    );

    expect(pwaState.updating).toBe(true);
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();

    vi.advanceTimersByTime(600);
    expect(reload).toHaveBeenCalledTimes(1);

    // Late controllerchange after fallback reload must be ignored.
    swContainer.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads immediately when no waiting worker is present or postMessage throws', () => {
    const swContainer = new FakeServiceWorkerContainer();
    vi.stubGlobal('navigator', { serviceWorker: swContainer });

    const reloadImmediate = vi.fn();
    triggerAppUpdate('alpha', 'member-1', '/alpha/task/new', null, reloadImmediate);
    expect(pwaState.updating).toBe(true);
    expect(reloadImmediate).toHaveBeenCalledTimes(1);

    resetPwaBootForTest();
    const broken = new FakeServiceWorker('installed');
    broken.postMessage.mockImplementation(() => {
      throw new Error('detached worker');
    });
    const reloadFallback = vi.fn();
    triggerAppUpdate(
      'alpha',
      'member-1',
      '/alpha/task/new',
      broken as unknown as ServiceWorker,
      reloadFallback,
    );
    expect(pwaState.updating).toBe(true);
    expect(reloadFallback).toHaveBeenCalledTimes(1);
  });

  it('captures drafts into sessionStorage before reloading', () => {
    const swContainer = new FakeServiceWorkerContainer();
    vi.stubGlobal('navigator', { serviceWorker: swContainer });
    const fakeField = {
      tagName: 'TEXTAREA',
      name: 'title',
      id: '',
      type: 'text',
      placeholder: '',
      value: 'Bring badges for check-in',
      disabled: false,
      readOnly: false,
      getAttribute: () => null,
      hasAttribute: () => false,
    };
    const fakeMain = { querySelectorAll: () => [fakeField] };
    vi.stubGlobal('document', {
      readyState: 'complete',
      querySelector: (selector: string) => (selector === 'main' ? fakeMain : null),
      querySelectorAll: () => [fakeField],
    });

    const reload = vi.fn();
    triggerAppUpdate('alpha', 'member-1', '/alpha/task/new', null, reload);

    expect(reload).toHaveBeenCalledTimes(1);
    const saved = storage.getItem(DRAFT_STORAGE_KEY);
    expect(saved).not.toBeNull();
    expect(saved).toContain('Bring badges for check-in');
  });

  it('detects an already-waiting service worker on registration when a controller is active', async () => {
    const win = new EventTarget();
    const swContainer = new FakeServiceWorkerContainer();
    const reg = new FakeRegistration();
    const waiting = new FakeServiceWorker('installed');
    reg.waiting = waiting;
    swContainer.controller = new FakeServiceWorker('activated');
    swContainer.register.mockResolvedValue(reg);

    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', { serviceWorker: swContainer });

    const notified = vi.fn();
    win.addEventListener(UPDATE_EVENT, notified);

    registerServiceWorker();
    await Promise.resolve();

    expect(pwaState.updateReady).toBe(true);
    expect(pwaState.waitingWorker).toBe(waiting);
    expect(notified).toHaveBeenCalledTimes(1);
  });

  it('detects a newly installed service worker via updatefound only when an existing controller is active', async () => {
    const win = new EventTarget();
    const swContainer = new FakeServiceWorkerContainer();
    const reg = new FakeRegistration();
    swContainer.register.mockResolvedValue(reg);

    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', { serviceWorker: swContainer });

    const notified = vi.fn();
    win.addEventListener(UPDATE_EVENT, notified);

    registerServiceWorker();
    await Promise.resolve();

    // First install (controller is null) must NOT prompt for an update.
    const firstWorker = new FakeServiceWorker('installing');
    reg.installing = firstWorker;
    reg.dispatchEvent(new Event('updatefound'));
    firstWorker.state = 'installed';
    firstWorker.dispatchEvent(new Event('statechange'));
    expect(pwaState.updateReady).toBe(false);
    expect(notified).not.toHaveBeenCalled();

    // Subsequent update (controller is present) MUST mark update ready and notify listeners.
    swContainer.controller = firstWorker;
    const nextWorker = new FakeServiceWorker('installing');
    reg.installing = nextWorker;
    reg.dispatchEvent(new Event('updatefound'));
    nextWorker.state = 'installed';
    nextWorker.dispatchEvent(new Event('statechange'));

    expect(pwaState.updateReady).toBe(true);
    expect(pwaState.waitingWorker).toBe(nextWorker);
    expect(notified).toHaveBeenCalledTimes(1);
  });

  it('responds to UPDATE_READY_TRIGGER in initPwa and resets cleanly', () => {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', {});

    const notified = vi.fn();
    win.addEventListener(UPDATE_EVENT, notified);

    initPwa();
    win.dispatchEvent(new Event(UPDATE_READY_TRIGGER));
    expect(pwaState.updateReady).toBe(true);
    expect(notified).toHaveBeenCalledTimes(1);

    resetPwaBootForTest();
    expect(pwaState.updateReady).toBe(false);
    expect(pwaState.updating).toBe(false);
    expect(pwaState.waitingWorker).toBeNull();
  });

  it('warms only strict same-origin static assets and never sends /api or lookalike origins to the SW', () => {
    vi.useFakeTimers();
    const win = Object.assign(new EventTarget(), {
      location: { origin: 'https://app.nucleate.test' },
    });
    const swContainer = new FakeServiceWorkerContainer();
    const reg = new FakeRegistration();
    swContainer.register.mockResolvedValue(reg);

    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', { serviceWorker: swContainer });
    vi.stubGlobal('performance', {
      getEntriesByType: () => [
        { name: 'https://app.nucleate.test/assets/index-123.js' },
        { name: 'https://app.nucleate.test/assets/index-123.js' },
        { name: 'https://app.nucleate.test/icons/icon-192.png' },
        { name: 'https://app.nucleate.test/manifest.webmanifest' },
        { name: 'https://app.nucleate.test/favicon.ico' },
        { name: 'https://app.nucleate.test/api/c/alpha/me' },
        { name: 'https://app.nucleate.test/oauth/token' },
        { name: 'https://app.nucleate.test.evil.example/assets/index-123.js' },
        { name: 'https://other.example/assets/index-123.js' },
        { name: 'not a valid url' },
      ],
    });

    registerServiceWorker();
    const controller = new FakeServiceWorker('activated');
    swContainer.controller = controller;
    swContainer.dispatchEvent(new Event('controllerchange'));
    vi.advanceTimersByTime(1200);

    expect(controller.postMessage).toHaveBeenCalledTimes(1);
    expect(controller.postMessage).toHaveBeenCalledWith({
      type: 'WARM_ASSETS',
      urls: [
        'https://app.nucleate.test/assets/index-123.js',
        'https://app.nucleate.test/icons/icon-192.png',
        'https://app.nucleate.test/manifest.webmanifest',
        'https://app.nucleate.test/favicon.ico',
      ],
    });
  });
});
