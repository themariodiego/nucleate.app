// pnpm deploy:production: puts the build that `pnpm build:production` made onto production
// (`https://dk.nucleate.app`). Builds nothing.
//
// It is the one door to Cloudflare for production: it checks the built Worker configuration,
// removes any local `.dev.vars`, refuses a build that carries a secret, ensures the EU D1
// `DIRECTORY` database exists and applies its migrations, preserves any existing `SESSION_SECRET`
// while uploading secrets via a short-lived temp file, deploys, verifies live health and demo 404,
// and optionally creates a chapter via `/api/operator/chapters`.
import './lib/through-proxy.mjs';
import { appendFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFolder,
  builtConfig,
  builtFiles,
  refusalToDeployToProduction,
} from './lib/builds.mjs';
import { cloudflare, resultOf } from './lib/cloudflare.mjs';
import { withoutValues } from './lib/demo-code.mjs';
import { readSettings } from './lib/local-settings.mjs';
import {
  d1MigrateConfig,
  deployOfProduction,
  dnsConflictHint,
  ensureProductionDirectory,
  formatStepSummary,
  parseOptionalChapterRequest,
  patchBuiltProductionConfig,
  planProductionSecrets,
  provisionChapterIfRequested,
  readExistingSecretNames,
  verifyProductionLive,
} from './lib/production-deploy.mjs';
import { account, production } from './lib/published.mjs';
import { wrangler } from './lib/wrangler.mjs';

/** @param {string} words */
const say = (words) => process.stdout.write(`${words}\n`);

/** Ends the command, saying in plain words what stopped it. Nothing after a stop is done. */
class Stopped extends Error {}

/**
 * The values among local settings that hold secrets, so a local build can never ship them.
 * @param {[string, string | undefined]} setting
 */
function secretValues([name, value]) {
  return /_(SECRET|TOKEN|KEY)$/.test(name) && value ? [value] : [];
}

/** @type {Record<string, string | undefined>} */
let unread = {
  CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN?.trim(),
  RESEND_API_KEY: process.env.RESEND_API_KEY?.trim(),
  CHAPTER_LEAD_EMAIL: process.env.CHAPTER_LEAD_EMAIL?.trim(),
  MAINTAINER_EMAIL: process.env.MAINTAINER_EMAIL?.trim(),
};

const scratch = mkdtempSync(join(tmpdir(), 'nucleate-prod-deploy-'));
try {
  const wranglerConfigUrl = new URL('nucleate_app/wrangler.json', buildFolder);
  if (!existsSync(wranglerConfigUrl)) {
    throw new Stopped('There is no build to deploy. `pnpm build:production` makes one.');
  }

  let chapter;
  try {
    chapter = parseOptionalChapterRequest(process.env);
  } catch (error) {
    throw new Stopped(error instanceof Error ? error.message : String(error));
  }

  say('Reading what the production build says of itself');
  const config = builtConfig();
  const refusal = refusalToDeployToProduction(config);
  if (refusal) throw new Stopped(`This build does not go to production: ${refusal}.`);
  if (config.account_id !== account) {
    throw new Stopped(
      `This build names account "${config.account_id ?? ''}", not the expected production account.`,
    );
  }

  // Remove any local `.dev.vars` copied beside the Worker during a local build.
  rmSync(new URL('nucleate_app/.dev.vars', buildFolder), { force: true });

  if (!process.env.RESEND_API_KEY?.trim()) {
    throw new Stopped('RESEND_API_KEY is missing. Add it to GitHub’s production environment.');
  }

  say('Reading existing production Worker secrets');
  const existingSecretNames = await readExistingSecretNames({ cloudflare, resultOf });
  const planned = planProductionSecrets({
    existingSecretNames,
    resendApiKey: process.env.RESEND_API_KEY,
    creatingChapter: chapter !== undefined,
    cloudflareApiToken: process.env.CLOUDFLARE_API_TOKEN,
    maintainerEmail: process.env.MAINTAINER_EMAIL,
    chapterLeadEmail: chapter?.leadEmail ?? process.env.CHAPTER_LEAD_EMAIL,
  });
  unread = { ...unread, ...planned.unread };
  say(
    planned.preservedSessionSecret
      ? 'Preserving existing SESSION_SECRET so signed-in sessions stay valid'
      : 'Generating initial SESSION_SECRET for first deploy',
  );

  // Refuse any build file carrying a secret from this deploy, local settings, or Cloudflare.
  const localSecrets = Object.entries(readSettings()).flatMap(secretValues);
  const forbidden = [
    ...Object.values(planned.secretsToUpload),
    ...localSecrets,
    ...(process.env.CLOUDFLARE_API_TOKEN ? [process.env.CLOUDFLARE_API_TOKEN] : []),
  ].filter((value) => value.length > 0);
  const carrier = builtFiles().find(({ contents }) => forbidden.some((s) => contents.includes(s)));
  if (carrier) throw new Stopped(`The build carries a secret, in ${carrier.name}.`);

  say('Ensuring the EU production directory database exists');
  const directory = await ensureProductionDirectory({ cloudflare, resultOf });
  say(
    directory.created
      ? `Created EU D1 directory database (${directory.id})`
      : `Using existing EU D1 directory database (${directory.id})`,
  );

  say('Applying remote D1 directory migrations');
  const migrateConfigPath = join(scratch, 'd1-migrate.json');
  const migrationsDir = fileURLToPath(
    new URL('../apps/worker/migrations/directory', import.meta.url),
  );
  writeFileSync(
    migrateConfigPath,
    JSON.stringify(d1MigrateConfig({ databaseId: directory.id, migrationsDir }), null, 2),
  );
  const migrated = wrangler(
    ['d1', 'migrations', 'apply', 'DIRECTORY', '--config', migrateConfigPath, '--remote'],
    { quiet: true },
  );
  const migrationOutput = withoutValues(migrated.output, unread).trim();
  if (migrationOutput) say(migrationOutput);
  if (!migrated.ok) throw new Stopped('The migrations did not apply. What Wrangler said is above.');

  const patched = patchBuiltProductionConfig(config, {
    databaseId: directory.id,
    maintainerEmail: process.env.MAINTAINER_EMAIL,
  });
  writeFileSync(wranglerConfigUrl, JSON.stringify(patched));

  say('Deploying production Worker');
  const secretsFile = join(scratch, 'secrets.json');
  writeFileSync(secretsFile, JSON.stringify(planned.secretsToUpload), { mode: 0o600 });
  const deployed = wrangler(deployOfProduction(secretsFile), { quiet: true });
  const deployOutput = withoutValues(deployed.output, unread).trim();
  if (deployOutput) say(deployOutput);
  if (!deployed.ok) {
    const hint = dnsConflictHint(deployOutput);
    throw new Stopped(`The deploy failed. What Wrangler said is above.${hint ? `\n${hint}` : ''}`);
  }

  say(`Verifying ${production} is live`);
  await verifyProductionLive({ fetch, origin: production });
  say(`${production} is live: /api/health OK, /api/demo/people 404, / indexable.`);

  const chapterOutcome = await provisionChapterIfRequested({
    fetch,
    origin: production,
    operatorToken: planned.operatorToken,
    chapter,
    say,
  });

  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    const summary = formatStepSummary({
      origin: production,
      databaseId: directory.id,
      databaseCreated: directory.created,
      preservedSessionSecret: planned.preservedSessionSecret,
      chapter,
      chapterOutcome: chapterOutcome.status,
    });
    appendFileSync(summaryPath, withoutValues(summary, unread), 'utf8');
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`\nStopped. ${withoutValues(message, unread)}\n`);
  process.exitCode = 1;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
