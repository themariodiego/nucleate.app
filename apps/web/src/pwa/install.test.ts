import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getInstallSnapshot,
  initPwa,
  isStandalone,
  promptInstall,
  registerServiceWorker,
  resetPwaForTest,
  subscribeInstallState,
  type BeforeInstallPromptEvent,
} from './install';

class FakeTarget extends EventTarget {
  matchMedia = vi.fn((query: string) => ({ matches: false, media: query }));
}

describe('pwa install & service worker registration', () => {
  afterEach(() => {
    resetPwaForTest();
    vi.unstubAllGlobals();
  });

  it('detects standalone display mode via matchMedia or navigator.standalone', () => {
    const win = new FakeTarget();
    win.matchMedia.mockReturnValue({ matches: true, media: '(display-mode: standalone)' });
    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', {});
    expect(isStandalone()).toBe(true);

    win.matchMedia.mockReturnValue({ matches: false, media: '(display-mode: standalone)' });
    expect(isStandalone()).toBe(false);

    vi.stubGlobal('navigator', { standalone: true });
    expect(isStandalone()).toBe(true);
  });

  it('captures beforeinstallprompt without nagging and resolves promptInstall', async () => {
    const win = new FakeTarget();
    const register = vi.fn(() => Promise.resolve({}));
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { readyState: 'complete' });
    vi.stubGlobal('navigator', { serviceWorker: { register } });

    const notified = vi.fn();
    const unsubscribe = subscribeInstallState(notified);
    initPwa();
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    expect(getInstallSnapshot()).toEqual({ canPrompt: false, installed: false });

    const promptFn = vi.fn(() => Promise.resolve());
    const event = new Event('beforeinstallprompt', {
      cancelable: true,
    }) as BeforeInstallPromptEvent;
    Object.defineProperties(event, {
      platforms: { value: ['web'] },
      prompt: { value: promptFn },
      userChoice: { value: Promise.resolve({ outcome: 'accepted', platform: 'web' }) },
    });
    win.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(getInstallSnapshot()).toEqual({ canPrompt: true, installed: false });
    expect(notified).toHaveBeenCalled();

    const outcome = await promptInstall();
    expect(outcome).toBe('accepted');
    expect(promptFn).toHaveBeenCalledTimes(1);
    expect(getInstallSnapshot()).toEqual({ canPrompt: false, installed: true });

    expect(await promptInstall()).toBe('unavailable');
    unsubscribe();
  });

  it('keeps canPrompt true until userChoice settles, blocks concurrent prompts, and detaches listeners on reset', async () => {
    const win = new FakeTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { readyState: 'complete' });
    vi.stubGlobal('navigator', {});

    initPwa();
    let resolveChoice!: (value: { outcome: 'accepted' | 'dismissed'; platform: string }) => void;
    const userChoice = new Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>(
      (resolve) => {
        resolveChoice = resolve;
      },
    );
    const promptFn = vi.fn(() => Promise.resolve());
    const event = new Event('beforeinstallprompt', {
      cancelable: true,
    }) as BeforeInstallPromptEvent;
    Object.defineProperties(event, {
      platforms: { value: ['web'] },
      prompt: { value: promptFn },
      userChoice: { value: userChoice },
    });
    win.dispatchEvent(event);

    const notified = vi.fn();
    const unsubscribe = subscribeInstallState(notified);
    const pending = promptInstall();

    // Prompt state stays mounted while awaiting userChoice, and re-entry is blocked.
    expect(getInstallSnapshot()).toEqual({ canPrompt: true, installed: false });
    expect(notified).not.toHaveBeenCalled();
    expect(await promptInstall()).toBe('unavailable');
    expect(promptFn).toHaveBeenCalledTimes(1);

    resolveChoice({ outcome: 'dismissed', platform: 'web' });
    expect(await pending).toBe('dismissed');
    expect(getInstallSnapshot()).toEqual({ canPrompt: false, installed: false });
    expect(notified).toHaveBeenCalledTimes(1);
    unsubscribe();

    // After reset, listeners are detached so subsequent events on the same target are not captured.
    resetPwaForTest();
    const afterReset = new Event('beforeinstallprompt', { cancelable: true });
    win.dispatchEvent(afterReset);
    expect(afterReset.defaultPrevented).toBe(false);
    expect(getInstallSnapshot()).toEqual({ canPrompt: false, installed: false });
  });

  it('no-ops cleanly when serviceWorker is unsupported', () => {
    vi.stubGlobal('window', new FakeTarget());
    vi.stubGlobal('document', { readyState: 'complete' });
    vi.stubGlobal('navigator', {});
    expect(() => {
      registerServiceWorker();
    }).not.toThrow();
  });
});
