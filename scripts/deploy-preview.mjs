// pnpm deploy:preview: builds the app for the preview, puts it on the preview's address and loads
// the demo data afresh. The preview holds demo data only, in storage that is its own.
//
// The seed token, which the reset asks for, is made here for this one deploy: 32 random bytes,
// handed to Cloudflare as a secret with the build and used once, for the reset. It is written
// nowhere but a file outside the repository that is gone when this command ends, and is never
// printed. Nobody holds it afterwards. The next deploy makes a new one.
import './lib/through-proxy.mjs';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  build,
  buildFolder,
  builtConfig,
  builtFiles,
  refusalToDeployToPreview,
} from './lib/builds.mjs';
import { appAnswers } from './lib/dev-server.mjs';
import { readSettings } from './lib/local-settings.mjs';
import { preview } from './lib/published.mjs';
import { wrangler } from './lib/wrangler.mjs';

/** @param {string} words */
const say = (words) => process.stdout.write(`${words}\n`);

/** Ends the command, saying in plain words what stopped it. Nothing after a stop is done. */
class Stopped extends Error {}

/** Waits until the preview answers as nucleate.app. A first deploy waits for its address and its certificate. */
async function previewAnswers() {
  const deadline = Date.now() + 5 * 60_000;
  while (!(await appAnswers(preview))) {
    if (Date.now() > deadline) {
      throw new Stopped(`${preview} did not answer within five minutes of the deploy.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}

/**
 * The values among the local settings that are secrets, by the names `pnpm app:setup` makes secrets for.
 * @param {[string, string | undefined]} setting
 */
function secretValues([name, value]) {
  return /_(SECRET|TOKEN|KEY)$/.test(name) && value ? [value] : [];
}

const seedToken = randomBytes(32).toString('hex');
const scratch = mkdtempSync(join(tmpdir(), 'nucleate-deploy-'));
try {
  say('Building the app for the preview');
  build('preview');
  const refusal = refusalToDeployToPreview(builtConfig());
  if (refusal) throw new Stopped(`This build does not go to the preview: ${refusal}.`);
  // The build copies the local settings beside the Worker, for a local run of the build. They are
  // not sent, and they are not left lying in what is.
  rmSync(new URL('nucleate_app/.dev.vars', buildFolder), { force: true });
  const secrets = [seedToken, ...Object.entries(readSettings()).flatMap(secretValues)];
  const carrier = builtFiles().find(({ contents }) => secrets.some((s) => contents.includes(s)));
  if (carrier) throw new Stopped(`The build carries a secret, in ${carrier.name}.`);

  say('Bringing the preview’s directory up to date');
  const migrated = wrangler(
    ['d1', 'migrations', 'apply', 'DIRECTORY', '--env', 'preview', '--remote'],
    { quiet: true },
  );
  if (!migrated.ok) throw new Stopped(`The migrations did not apply.\n${migrated.output}`);

  say('Deploying to the preview');
  const secretsFile = join(scratch, 'secrets.json');
  writeFileSync(secretsFile, JSON.stringify({ SEED_TOKEN: seedToken }), { mode: 0o600 });
  const deployed = wrangler(
    ['deploy', '--env', 'preview', '--cwd', '../web', '--secrets-file', secretsFile],
    { quiet: true },
  );
  // Wrangler names secrets and never their values. Should that change, it is not passed on.
  say(deployed.output.replaceAll(seedToken, '[the seed token]').trim());
  if (!deployed.ok) throw new Stopped('The deploy failed. What Wrangler said is above.');

  say('Loading the demo data afresh');
  await previewAnswers();
  const reset = await fetch(`${preview}/api/demo/reset`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${seedToken}` },
  });
  if (reset.status !== 204) {
    throw new Stopped(`The preview refused to reset its demo data (status ${reset.status}).`);
  }
  say(`\nThe preview is at ${preview} with the demo chapters Alpha and Beta.`);
  say(`Anyone can try it as a demo person at ${preview}/demo`);
} catch (error) {
  if (!(error instanceof Stopped)) throw error;
  process.stderr.write(`\nStopped. ${error.message}\n`);
  process.exitCode = 1;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
