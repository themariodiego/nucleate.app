import { afterEach, expect, it, vi } from 'vitest';
import { ask, refusalOf } from './api';

/** The server's answer as `ask` reads it: a status, and words that can be let go of unread. */
const answering = (status: number, cancel: () => Promise<void>) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve({ ok: status < 400, status, body: { cancel } })),
  );
/** Long enough for the runtime to tell of a promise that failed with nobody listening. */
const aTurn = () => new Promise((resolve) => setTimeout(resolve, 10));

const unhandled = vi.fn();
process.on('unhandledRejection', unhandled);
afterEach(() => {
  vi.unstubAllGlobals();
  unhandled.mockClear();
});

it('lets go of a refusal’s unread words, also when the browser will not let them go', async () => {
  // Counted by hand: a spy would listen to the promise it hands back, and nothing must.
  let letGo = 0;
  answering(404, () => {
    letGo += 1;
    return Promise.reject(new TypeError('The stream is locked.'));
  });

  const refusal = await ask('/api/c/beta/me').catch(refusalOf);
  await aTurn();

  expect([refusal, letGo]).toEqual(['not-found', 1]);
  expect(unhandled).not.toHaveBeenCalled();
});

it('keeps the words of a 409 for whoever asked, and of a good answer', async () => {
  const cancel = vi.fn(() => Promise.resolve());

  answering(409, cancel);
  await ask('/api/c/alpha/settings', 'PATCH', {}).catch(refusalOf);
  answering(200, cancel);
  await ask('/api/session');

  expect(cancel).not.toHaveBeenCalled();
});
