import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const worker = fileURLToPath(new URL('../../apps/worker/', import.meta.url));

/**
 * Runs Wrangler, which is installed with the Worker, and answers with how it ended and all it said.
 * It reports nothing about the machine to Cloudflare. In a cloud session the session's proxy signs
 * what Wrangler sends, and Wrangler, which will not start without a token, is given a stand-in.
 * @param {string[]} args Wrangler's arguments. A path among them is read from `apps/worker`.
 * @param {{ quiet?: boolean }} [options] `quiet` keeps what it says off the terminal.
 */
export function wrangler(args, { quiet = false } = {}) {
  const { status, stdout, stderr } = spawnSync('pnpm', ['exec', 'wrangler', ...args], {
    cwd: worker,
    env: {
      ...process.env,
      CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN ?? 'signed-by-the-session-proxy',
      WRANGLER_SEND_METRICS: 'false',
      WRANGLER_SEND_ERROR_REPORTS: 'false',
      FORCE_COLOR: '0',
    },
    encoding: 'utf8',
  });
  const output = `${stdout}${stderr}`;
  if (!quiet) process.stdout.write(output);
  return { ok: status === 0, output };
}
