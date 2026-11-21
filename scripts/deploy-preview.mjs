// pnpm deploy:preview: puts the build that `pnpm build:preview` made on the preview's address
// and loads the demo data afresh. The preview holds demo data only, in storage that is its own.
//
// It builds nothing. It is the one door to Cloudflare and the one place the Cloudflare token is
// given to, so it runs as little as it can: it reads what the build says of itself, refuses a
// build that is not the preview's own or that carries a secret, brings the preview's directory up
// to date, deploys, and asks the preview to reset.
//
// The seed token, which the reset asks for, is made here for this one deploy: 32 random bytes,
// handed to Cloudflare as a secret with the build and used once, for the reset. It is written
// nowhere but a file outside the repository that is gone when this command ends, and is never
// printed. Nobody holds it afterwards. The next deploy makes a new one.
//
// The demo door's code is the other way round (answer A18): it is kept from deploy to deploy, so
// that a device types it once. It is read from the preview's own settings, or made where there is
// none or what is there is not a deploy's own, and handed back as a plain variable, which is what
// the product owner can read in the Cloudflare dashboard. It is on Wrangler's command line and in
// no file, and is never printed. With a new code, what the Claude connector kept is forgotten.
//
// When the new version answers, the command goes in through the demo door with the code, as nobody
// else can, and fails unless the demo people and a sign-in are there (question Q45,
// scripts/lib/door-proof.mjs). It signs out again and says what it found in one line.
import './lib/through-proxy.mjs';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildFolder, builtConfig, builtFiles, refusalToDeployToPreview } from './lib/builds.mjs';
import { cloudflare, resultOf } from './lib/cloudflare.mjs';
import {
  codeForTheDoor,
  demoCodeName,
  deployOfThePreview,
  withoutValues,
} from './lib/demo-code.mjs';
import { proveTheDoorOpens } from './lib/door-proof.mjs';
import { appAnswers } from './lib/dev-server.mjs';
import { readSettings } from './lib/local-settings.mjs';
import { resetWhenTheNewVersionAnswers } from './lib/preview-reset.mjs';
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
  if (!existsSync(new URL('nucleate_app/wrangler.json', buildFolder))) {
    throw new Stopped('There is no build to deploy. `pnpm build:preview` makes one.');
  }
  say('Reading what the build says of itself');
  const config = builtConfig();
  const refusal = refusalToDeployToPreview(config);
  if (refusal) throw new Stopped(`This build does not go to the preview: ${refusal}.`);
  const door = await codeForTheDoor(async () =>
    resultOf(
      await cloudflare(`/workers/scripts/${config.name}/settings`),
      'Reading the preview’s settings',
    ),
  );
  say(door.said);
  // What must never be read in anything this command prints, each under the name shown for it.
  const unread = {
    'the seed token': seedToken,
    'the demo door’s code': door.code,
    'what stood in the code’s place': door.replaced,
  };
  // The build copies the local settings beside the Worker, for a local run of the build. They are
  // not sent, and they are not left lying in what is.
  rmSync(new URL('nucleate_app/.dev.vars', buildFolder), { force: true });
  // Nor does a build go out with a secret in it: this deploy's, this machine's, or Cloudflare's.
  const ownToken = process.env.CLOUDFLARE_API_TOKEN ?? [];
  const local = Object.entries(readSettings()).flatMap(secretValues);
  const secrets = [seedToken, door.code, ...local].concat(ownToken);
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
  const deployed = wrangler(deployOfThePreview(door.code, '--secrets-file', secretsFile), {
    quiet: true,
  });
  // Wrangler names a secret, and a variable from its command line, without its value. It can
  // print the preview's settings as they stood, plain variables with their values, where they
  // were changed in the dashboard. So every value is blanked, as it is and as JSON writes it.
  say(withoutValues(deployed.output, unread).trim());
  if (!deployed.ok) throw new Stopped('The deploy failed. What Wrangler said is above.');

  say('Loading the demo data afresh');
  await previewAnswers();
  // The version before may still answer for some seconds, and refuses this deploy's token.
  await resetWhenTheNewVersionAnswers({
    reset: async () => {
      // With a new code, what the Claude connector kept goes too. The new version does that as
      // it first answers, so nothing approved while the version before still stood outlives it.
      const answer = await fetch(
        `${preview}/api/demo/reset${door.fresh ? '?connector=forget' : ''}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${seedToken}` },
        },
      );
      return answer.status;
    },
  }).catch((/** @type {unknown} */ error) => {
    throw new Stopped(error instanceof Error ? error.message : String(error));
  });
  if (door.fresh) say('With the new code, what the Claude connector kept was forgotten.');

  say('Going in through the demo door with its code');
  const opened = await proveTheDoorOpens(fetch, preview, door.code).catch(
    (/** @type {unknown} */ error) => {
      const why = error instanceof Error ? error.message : String(error);
      throw new Stopped(withoutValues(why, unread));
    },
  );
  // On GitHub the line is left on the job as well, where story 1.5's first criterion reads it.
  say(process.env.GITHUB_ACTIONS ? `::notice title=The demo door::${opened}` : opened);
  say(`\nThe preview is at ${preview} with the demo chapters Alpha and Beta.`);
  say(`${preview}/demo asks each device once for the demo door’s code. It is in the Cloudflare`);
  say(`dashboard and nowhere else: the Worker ${config.name}, Settings, Variables and Secrets,`);
  say(`${demoCodeName}. docs/PREVIEW.md, section 1, has the steps.`);
} catch (error) {
  if (!(error instanceof Stopped)) throw error;
  process.stderr.write(`\nStopped. ${error.message}\n`);
  process.exitCode = 1;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
