import { setTimeout as pause } from 'node:timers/promises';

/** How long the reset is asked for after a deploy, and how long it waits between two tries. */
const patience = 2 * 60_000;
const between = 5000;

/**
 * Loads the preview's demo data afresh, once the version that was just deployed answers.
 *
 * Each deploy makes a seed token of its own, and the reset asks for it. From the second deploy on,
 * the version before goes on answering for some seconds, and refuses a token it does not know. So
 * a refusal is no verdict at first: the reset is asked for again until it is taken, for two
 * minutes. After that the deploy stops, and says what the preview last answered.
 * @param {object} preview
 * @param {() => Promise<number>} preview.reset asks the preview to reset, and answers with the status
 * @param {() => Promise<unknown>} [preview.wait] waits before the next try
 * @param {() => number} [preview.now] the time, in milliseconds
 */
export async function resetWhenTheNewVersionAnswers({
  reset,
  wait = () => pause(between),
  now = Date.now,
}) {
  const until = now() + patience;
  for (;;) {
    const answered = await reset().catch((/** @type {unknown} */ error) =>
      error instanceof Error ? error.message : String(error),
    );
    if (answered === 204) return;
    if (now() >= until) {
      const last = typeof answered === 'number' ? `status ${answered}` : `nothing (${answered})`;
      throw new Error(
        `The preview did not reset its demo data within two minutes of the deploy: it last answered with ${last}.`,
      );
    }
    await wait();
  }
}
