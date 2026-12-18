// pnpm deploy:production: puts the build that `pnpm build:production` made onto production
// (`https://dk.nucleate.app`). Builds nothing.
//
// It is the one door to Cloudflare for production: it rejects symlinks in the build tree, pins
// and checks the built Worker configuration, removes any local `.dev.vars`, refuses a build that
// carries a secret, enforces EU jurisdiction on the `DIRECTORY` D1 database and applies its
// migrations, preserves any existing `SESSION_SECRET` while uploading secrets via a short-lived
// temp file unlinked immediately after Wrangler exits, writes the trusted deploy redirect,
// deploys directly via Node + Wrangler in an allowlisted environment, verifies live health and
// demo 404, and optionally creates a chapter via `/api/operator/chapters`.
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFolder,
  builtConfig,
  builtFiles,
  refusalToDeployToProduction,
} from './lib/builds.mjs';
import { resultOf } from './lib/cloudflare.mjs';
import { normalizeEmail } from './lib/create-chapter.mjs';
import { withoutValues } from './lib/demo-code.mjs';
import { readSettings } from './lib/local-settings.mjs';
import {
  assertNoSymlinksInDirectory,
  createProductionCloudflare,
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
  refusalForProductionArtifact,
  requireProductionToken,
  runProductionWrangler,
  trustedDeployRedirect,
  verifyProductionLive,
} from './lib/production-deploy.mjs';
import { production, productionAccount } from './lib/published.mjs';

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

const rawCloudflareToken = process.env.CLOUDFLARE_API_TOKEN;
const trimmedCloudflareToken = rawCloudflareToken?.trim();
const rawResendKey = process.env.RESEND_API_KEY;
const trimmedResendKey = rawResendKey?.trim();
const rawFirstLeadEmail = process.env.FIRST_LEAD_EMAIL?.trim();
const rawMaintainerEmail = process.env.MAINTAINER_EMAIL?.trim();

/** @type {Record<string, string | undefined>} */
let unread = {
  CLOUDFLARE_API_TOKEN: trimmedCloudflareToken,
  CLOUDFLARE_API_TOKEN_RAW:
    rawCloudflareToken && rawCloudflareToken !== trimmedCloudflareToken
      ? rawCloudflareToken
      : undefined,
  RESEND_API_KEY: trimmedResendKey,
  RESEND_API_KEY_RAW: rawResendKey && rawResendKey !== trimmedResendKey ? rawResendKey : undefined,
  FIRST_LEAD_EMAIL: rawFirstLeadEmail?.toLowerCase(),
  FIRST_LEAD_EMAIL_RAW: rawFirstLeadEmail,
  MAINTAINER_EMAIL: rawMaintainerEmail?.toLowerCase(),
  MAINTAINER_EMAIL_RAW: rawMaintainerEmail,
};

const scratch = mkdtempSync(join(tmpdir(), 'nucleate-prod-deploy-'));
/** @param {number} code */
const cleanupOnSignal = (code) => () => {
  rmSync(scratch, { recursive: true, force: true });
  process.exit(code);
};
const onSigint = cleanupOnSignal(130);
const onSigterm = cleanupOnSignal(143);
process.on('SIGINT', onSigint);
process.on('SIGTERM', onSigterm);
try {
  const wranglerConfigUrl = new URL('nucleate_app/wrangler.json', buildFolder);
  if (!existsSync(wranglerConfigUrl)) {
    throw new Stopped('There is no build to deploy. `pnpm build:production` makes one.');
  }

  let chapter;
  try {
    chapter = parseOptionalChapterRequest(process.env);
    if (rawMaintainerEmail) normalizeEmail(rawMaintainerEmail, 'MAINTAINER_EMAIL');
  } catch (error) {
    throw new Stopped(error instanceof Error ? error.message : String(error));
  }

  say('Checking the production build for symbolic links');
  assertNoSymlinksInDirectory(fileURLToPath(buildFolder));

  say('Reading what the production build says of itself');
  const config = builtConfig();
  const refusal = refusalToDeployToProduction(config);
  if (refusal) throw new Stopped(`This build does not go to production: ${refusal}.`);
  const artifactRefusal = refusalForProductionArtifact(config);
  if (artifactRefusal) {
    throw new Stopped(`This build artifact was refused: ${artifactRefusal}.`);
  }
  if (config.account_id !== productionAccount) {
    throw new Stopped(
      `This build names account "${config.account_id ?? ''}", not the expected production account.`,
    );
  }

  // Remove any local `.dev.vars` copied beside the Worker during a local build.
  rmSync(new URL('nucleate_app/.dev.vars', buildFolder), { force: true });

  const cloudflareToken = requireProductionToken(process.env);
  const cloudflare = createProductionCloudflare(cloudflareToken);

  if (!trimmedResendKey) {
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
    firstLeadEmail: process.env.FIRST_LEAD_EMAIL,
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
    cloudflareToken,
    ...(rawCloudflareToken && rawCloudflareToken !== cloudflareToken ? [rawCloudflareToken] : []),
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
  const migrated = runProductionWrangler(
    ['d1', 'migrations', 'apply', 'DIRECTORY', '--config', migrateConfigPath, '--remote'],
    { token: cloudflareToken, quiet: true },
  );
  const migrationOutput = withoutValues(migrated.output, unread).trim();
  if (migrationOutput) say(migrationOutput);
  if (!migrated.ok) throw new Stopped('The migrations did not apply. What Wrangler said is above.');

  const patched = patchBuiltProductionConfig(config, {
    databaseId: directory.id,
    maintainerEmail: process.env.MAINTAINER_EMAIL,
  });
  writeFileSync(wranglerConfigUrl, JSON.stringify(patched));

  // Always write the trusted deploy redirect ourselves so split-job CI resolves the validated
  // `dist/nucleate_app/wrangler.json` and never trusts an untrusted redirect file.
  const deployRedirectDir = new URL('../apps/web/.wrangler/deploy/', import.meta.url);
  mkdirSync(deployRedirectDir, { recursive: true });
  writeFileSync(new URL('config.json', deployRedirectDir), JSON.stringify(trustedDeployRedirect));

  say('Deploying production Worker');
  const secretsFile = join(scratch, 'secrets.json');
  let deployed;
  try {
    writeFileSync(secretsFile, JSON.stringify(planned.secretsToUpload), { mode: 0o600 });
    deployed = runProductionWrangler(deployOfProduction(secretsFile), {
      token: cloudflareToken,
      quiet: true,
    });
  } finally {
    rmSync(secretsFile, { force: true });
  }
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
    rawLeadEmail: rawFirstLeadEmail,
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
  process.off('SIGINT', onSigint);
  process.off('SIGTERM', onSigterm);
  rmSync(scratch, { recursive: true, force: true });
}
