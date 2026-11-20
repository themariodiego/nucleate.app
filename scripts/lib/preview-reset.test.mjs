import { expect, test } from 'vitest';
import { resetWhenTheNewVersionAnswers } from './preview-reset.mjs';

/** A preview that answers a reset with each of these in turn, and with the last one from then on. */
function previewAnswering(/** @type {(number | Error)[]} */ ...answers) {
  let asked = 0;
  let waited = 0;
  return {
    reset: () => {
      const answer = answers[Math.min(asked, answers.length - 1)];
      asked += 1;
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer ?? 0);
    },
    // Time passes only when the reset waits: five seconds each time.
    wait: () => {
      waited += 5000;
      return Promise.resolve();
    },
    now: () => waited,
    asked: () => asked,
  };
}

test('a reset that the new version takes at once is asked for once', async () => {
  const preview = previewAnswering(204);

  await resetWhenTheNewVersionAnswers(preview);

  expect(preview.asked()).toBe(1);
});

test('while the version before still answers, which refuses the new token, the reset is asked for again until the new one takes it', async () => {
  // From the second deploy on, Cloudflare goes on answering with the old version for some
  // seconds. It knows the seed token of the deploy before, not this one's.
  const preview = previewAnswering(401, 401, new Error('fetch failed'), 204);

  await resetWhenTheNewVersionAnswers(preview);

  expect(preview.asked()).toBe(4);
});

test('a preview that still refuses after two minutes stops the deploy, with what it last answered', async () => {
  const preview = previewAnswering(401);

  await expect(resetWhenTheNewVersionAnswers(preview)).rejects.toThrow(
    'The preview did not reset its demo data within two minutes of the deploy: it last answered with status 401.',
  );
  // Asked every five seconds for two minutes, and then no more.
  expect(preview.asked()).toBe(25);
});

test('a preview that cannot be reached for two minutes stops the deploy, with why', async () => {
  const preview = previewAnswering(new Error('fetch failed'));

  await expect(resetWhenTheNewVersionAnswers(preview)).rejects.toThrow(
    'it last answered with nothing (fetch failed).',
  );
});
