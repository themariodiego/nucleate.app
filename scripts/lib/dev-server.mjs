import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { appOrigin } from './local-settings.mjs';

const repository = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Whether nucleate.app answers at `origin`.
 * @param {string} origin
 * @param {{ fetch?: typeof fetch, within?: number }} [asked] what asks, and how many milliseconds an answer may take
 */
export async function appAnswers(origin, { fetch: fetchIt = fetch, within = 2000 } = {}) {
  try {
    const response = await fetchIt(`${origin}/api/health`, { signal: AbortSignal.timeout(within) });
    /** @type {unknown} */
    const health = await response.json();
    return (
      typeof health === 'object' &&
      health !== null &&
      'app' in health &&
      health.app === 'nucleate.app'
    );
  } catch {
    return false;
  }
}

/** `pnpm dev` ended, or took too long, before the app answered. The message holds what it printed. */
export class DevServerDidNotStart extends Error {}

/**
 * Starts `pnpm dev` and waits until the app answers. `stop` ends it and everything it started.
 * @param {{ cwd?: string, origin?: string }} [checkout] another checkout, and the address it should use
 */
export async function startDevServer({ cwd = repository, origin = appOrigin() } = {}) {
  const child = spawn('pnpm', ['dev'], {
    cwd,
    env: { ...process.env, APP_ORIGIN: origin },
    detached: true, // its own process group, so that stop reaches Vite and the Workers runtime too
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => (output += String(chunk)));
  }
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const stop = async () => {
    if (child.pid && child.exitCode === null) process.kill(-child.pid);
    await exited;
  };

  const deadline = Date.now() + 60_000;
  while (!(await appAnswers(origin))) {
    if (child.exitCode !== null || Date.now() > deadline) {
      await stop();
      throw new DevServerDidNotStart(`pnpm dev did not come up at ${origin}.\n${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return { origin, stop };
}

/**
 * The app at this checkout's address: the one that is running, or one started for the moment,
 * which `stop` ends. The stores belong to the running app, so a command that changes them asks it.
 * If the app does not start, says so in plain words and ends the command.
 * @param {string} notDone what the command then did not do: "the demo data was not reset"
 */
export async function appForTheMoment(notDone) {
  const origin = appOrigin();
  if (await appAnswers(origin)) return { origin, stop: () => Promise.resolve() };
  try {
    return await startDevServer({ origin });
  } catch (error) {
    if (!(error instanceof DevServerDidNotStart)) throw error;
    process.stderr.write(
      `The app did not start at ${origin}, so ${notDone}.\n` +
        'Run `pnpm dev` to see why. If another program is using that address, stop it, ' +
        'or set APP_ORIGIN to a free address.\n',
    );
    process.exit(1);
  }
}
