import { randomBytes } from 'node:crypto';
import { refusalToDeployToProduction } from './builds.mjs';
import { chapterCreationArgs } from './create-chapter.mjs';
import { account, previewDirectory } from './published.mjs';

export { provisionChapterIfRequested, verifyProductionLive } from './production-verify.mjs';

/** Production Worker name, EU directory D1 name, and the committed placeholder UUID it replaces. */
export const productionWorkerName = 'nucleate-app-production';
export const productionDirectoryName = 'nucleate-directory-production';
export const placeholderDatabaseId = '00000000-0000-0000-0000-000000000000';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Whether `id` is a real Cloudflare D1 UUID that is neither the committed placeholder nor the
 * preview directory's database id.
 * @param {unknown} id
 * @returns {id is string}
 */
export function isValidProductionDatabaseId(id) {
  return (
    typeof id === 'string' &&
    uuidPattern.test(id) &&
    id.toLowerCase() !== placeholderDatabaseId &&
    id.toLowerCase() !== previewDirectory.id.toLowerCase()
  );
}

/**
 * @typedef {(path: string, request?: { method?: string, headers?: Record<string, string>, body?: string }) => Promise<Response>} CloudflareRequest
 * @typedef {(answer: Response, doing: string) => Promise<unknown>} CloudflareResultReader
 * @typedef {import('./production-verify.mjs').ChapterRequest} ChapterRequest
 */

/**
 * Ensures the EU production D1 directory exists in Cloudflare and returns its real UUID.
 * Lists existing databases filtered by name (matching strictly on `db.name === name`) and creates
 * a new EU-jurisdiction database (`jurisdiction: 'eu'`, `primary_location_hint: 'weur'`) if absent.
 * Refuses any placeholder or preview UUID.
 * @param {{ cloudflare: CloudflareRequest, resultOf: CloudflareResultReader, name?: string }} options
 * @returns {Promise<{ id: string, created: boolean }>}
 */
export async function ensureProductionDirectory({
  cloudflare,
  resultOf,
  name = productionDirectoryName,
}) {
  const listed = await resultOf(
    await cloudflare(`/d1/database?name=${encodeURIComponent(name)}`),
    `Listing D1 databases for ${name}`,
  );
  if (Array.isArray(listed)) {
    const entries = /** @type {unknown[]} */ (listed);
    const existing = entries.find(
      (entry) =>
        typeof entry === 'object' && entry !== null && 'name' in entry && entry.name === name,
    );
    if (existing && typeof existing === 'object' && 'uuid' in existing) {
      if (!isValidProductionDatabaseId(existing.uuid)) {
        throw new Error(
          `Refused D1 database "${name}": invalid, placeholder, or preview UUID returned by Cloudflare.`,
        );
      }
      return { id: existing.uuid, created: false };
    }
  }
  const created = await resultOf(
    await cloudflare('/d1/database', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, jurisdiction: 'eu', primary_location_hint: 'weur' }),
    }),
    `Creating EU D1 database ${name}`,
  );
  const uuid =
    typeof created === 'object' && created !== null && 'uuid' in created ? created.uuid : undefined;
  if (!isValidProductionDatabaseId(uuid)) {
    throw new Error(
      `Creating D1 database "${name}" returned an invalid, placeholder, or preview UUID.`,
    );
  }
  return { id: uuid, created: true };
}

/**
 * Reads existing `secret_text` binding names on the production Worker.
 * HTTP 404 (Worker does not exist yet on first deploy) yields an empty set.
 * Non-404 API errors throw so an existing Worker's `SESSION_SECRET` is never rotated on an outage.
 * @param {{ cloudflare: CloudflareRequest, resultOf: CloudflareResultReader, workerName?: string }} options
 * @returns {Promise<Set<string>>}
 */
export async function readExistingSecretNames({
  cloudflare,
  resultOf,
  workerName = productionWorkerName,
}) {
  const response = await cloudflare(`/workers/scripts/${encodeURIComponent(workerName)}/settings`);
  if (response.status === 404) return new Set();
  const settings = await resultOf(response, 'Reading production Worker settings');
  /** @type {Set<string>} */
  const names = new Set();
  if (typeof settings === 'object' && settings !== null && 'bindings' in settings) {
    const { bindings } = settings;
    if (Array.isArray(bindings)) {
      const entries = /** @type {unknown[]} */ (bindings);
      for (const binding of entries) {
        if (
          typeof binding === 'object' &&
          binding !== null &&
          'type' in binding &&
          'name' in binding &&
          binding.type === 'secret_text' &&
          typeof binding.name === 'string' &&
          binding.name.length > 0
        ) {
          names.add(binding.name);
        }
      }
    }
  }
  return names;
}

/**
 * Plans the additive `--secrets-file` payload for a production deploy so existing user sessions
 * survive re-deploys while first deploys and chapter-creation runs get every required secret.
 * @param {object} options
 * @param {Iterable<string>} options.existingSecretNames
 * @param {string | undefined} options.resendApiKey
 * @param {boolean} options.creatingChapter
 * @param {() => string} [options.generateSecret]
 * @param {string | undefined} [options.cloudflareApiToken]
 * @param {string | undefined} [options.maintainerEmail]
 * @param {string | undefined} [options.chapterLeadEmail]
 */
export function planProductionSecrets({
  existingSecretNames,
  resendApiKey,
  creatingChapter,
  generateSecret = () => randomBytes(32).toString('hex'),
  cloudflareApiToken,
  maintainerEmail,
  chapterLeadEmail,
}) {
  const resendKey = resendApiKey?.trim() ?? '';
  if (!resendKey) {
    throw new Error('RESEND_API_KEY is missing. Add it to GitHub’s production environment.');
  }
  const existing = new Set(existingSecretNames);
  /** @type {Record<string, string>} */
  const secretsToUpload = { RESEND_API_KEY: resendKey };
  const preservedSessionSecret = existing.has('SESSION_SECRET');
  /** @type {string | undefined} */
  let sessionSecret;
  if (!preservedSessionSecret) {
    sessionSecret = generateSecret();
    if (sessionSecret.length < 32) {
      throw new Error('Generated SESSION_SECRET must be at least 32 characters.');
    }
    secretsToUpload.SESSION_SECRET = sessionSecret;
  }
  /** @type {string | undefined} */
  let operatorToken;
  if (creatingChapter || !existing.has('OPERATOR_TOKEN')) {
    operatorToken = generateSecret();
    if (operatorToken.length < 32) {
      throw new Error('Generated OPERATOR_TOKEN must be at least 32 characters.');
    }
    secretsToUpload.OPERATOR_TOKEN = operatorToken;
  }
  /** @type {Record<string, string | undefined>} */
  const unread = {
    CLOUDFLARE_API_TOKEN: cloudflareApiToken?.trim(),
    RESEND_API_KEY: resendKey,
    SESSION_SECRET: sessionSecret,
    OPERATOR_TOKEN: operatorToken,
    CHAPTER_LEAD_EMAIL: chapterLeadEmail?.trim(),
    MAINTAINER_EMAIL: maintainerEmail?.trim(),
  };
  return { secretsToUpload, operatorToken, preservedSessionSecret, unread };
}

/**
 * Returns a patched copy of the built production `wrangler.json` with the real EU D1 UUID and
 * optional `MAINTAINER_EMAIL`, re-validated against `refusalToDeployToProduction` and the expected
 * Cloudflare account id.
 * @param {import('./builds.mjs').BuiltConfig} config
 * @param {{ databaseId: string, maintainerEmail?: string | undefined }} updates
 * @returns {import('./builds.mjs').BuiltConfig}
 */
export function patchBuiltProductionConfig(config, { databaseId, maintainerEmail }) {
  if (!isValidProductionDatabaseId(databaseId)) {
    throw new Error(
      'Refused to patch production config: databaseId is invalid, placeholder, or preview.',
    );
  }
  const [directory] = config.d1_databases ?? [];
  if ((config.d1_databases?.length ?? 0) !== 1 || !directory) {
    throw new Error(
      'Refused to patch production config: expected exactly one DIRECTORY D1 binding.',
    );
  }
  const email = maintainerEmail?.trim();
  const vars = { ...config.vars, ...(email ? { MAINTAINER_EMAIL: email } : {}) };
  /** @type {import('./builds.mjs').BuiltConfig} */
  const patched = {
    ...config,
    vars,
    d1_databases: [{ ...directory, database_id: databaseId }],
  };
  if (patched.account_id !== account) {
    throw new Error(
      `Refused to patch production config: account_id "${patched.account_id ?? ''}" does not match expected production account.`,
    );
  }
  const refusal = refusalToDeployToProduction(patched);
  if (refusal) throw new Error(`Patched production config was refused: ${refusal}.`);
  return patched;
}

/**
 * Builds the temporary Wrangler config JSON written to scratch for remote D1 migrations.
 * Uses a forward-slash absolute `migrations_dir` so Wrangler finds `apps/worker/migrations/directory`
 * regardless of the scratch directory location.
 * @param {{ databaseId: string, migrationsDir: string, accountId?: string }} options
 */
export function d1MigrateConfig({ databaseId, migrationsDir, accountId = account }) {
  if (!isValidProductionDatabaseId(databaseId)) {
    throw new Error(
      'Refused to build migration config: databaseId is invalid, placeholder, or preview.',
    );
  }
  if (accountId !== account) {
    throw new Error(
      'Refused to build migration config: accountId does not match expected account.',
    );
  }
  return {
    name: productionWorkerName,
    account_id: accountId,
    compatibility_date: '2026-11-19',
    send_metrics: false,
    d1_databases: [
      {
        binding: 'DIRECTORY',
        database_name: productionDirectoryName,
        database_id: databaseId,
        migrations_dir: migrationsDir.replaceAll('\\', '/'),
      },
    ],
  };
}

/** Wrangler arguments for deploying the built production Worker with an additive secrets file. @param {string} secretsFile */
export const deployOfProduction = (secretsFile) => [
  'deploy',
  '--env',
  'production',
  '--cwd',
  '../web',
  '--secrets-file',
  secretsFile,
];

/**
 * Returns a plain-English hint when Wrangler fails because a stale DNS record blocks `dk.nucleate.app`.
 * @param {string} output
 */
export function dnsConflictHint(output) {
  if (/dns record|already exists|already assigned|custom domain|10011[67]/i.test(output)) {
    return (
      'Hint: if Cloudflare rejected dk.nucleate.app because of an existing DNS record, remove the ' +
      'stale A/AAAA/CNAME record for "dk" in Cloudflare Dashboard -> nucleate.app -> DNS -> Records, ' +
      'then re-run Deploy production.'
    );
  }
  return '';
}

/**
 * Parses and validates the four optional workflow inputs for one-tap chapter creation.
 * Returns `undefined` when all four are blank, throws if partially filled, and validates all four
 * using `chapterCreationArgs` when present.
 * @param {Record<string, string | undefined>} env
 * @returns {ChapterRequest | undefined}
 */
export function parseOptionalChapterRequest(env) {
  const fields = [
    { label: 'chapter_name', value: env.CHAPTER_NAME?.trim() ?? '' },
    { label: 'chapter_slug', value: env.CHAPTER_SLUG?.trim() ?? '' },
    { label: 'chapter_country', value: env.CHAPTER_COUNTRY?.trim() ?? '' },
    { label: 'lead_email', value: env.CHAPTER_LEAD_EMAIL?.trim() ?? '' },
  ];
  const present = fields.filter(({ value }) => value.length > 0);
  if (present.length === 0) return undefined;
  if (present.length < fields.length) {
    const missing = fields.filter(({ value }) => value.length === 0).map(({ label }) => label);
    throw new Error(
      `Incomplete chapter details: missing ${missing.join(', ')}. Fill in all four chapter inputs to create a chapter, or leave all four blank to deploy only.`,
    );
  }
  return chapterCreationArgs({
    name: env.CHAPTER_NAME ?? '',
    slug: env.CHAPTER_SLUG ?? '',
    country: env.CHAPTER_COUNTRY ?? '',
    leadEmail: env.CHAPTER_LEAD_EMAIL ?? '',
  });
}

/**
 * Formats a non-secret Markdown summary for `GITHUB_STEP_SUMMARY`.
 * Never includes tokens, API keys, secrets, or email addresses.
 * @param {object} summary
 * @param {string} summary.origin
 * @param {string} summary.databaseId
 * @param {boolean} summary.databaseCreated
 * @param {boolean} summary.preservedSessionSecret
 * @param {ChapterRequest | undefined} summary.chapter
 * @param {'skipped' | 'created' | 'exists'} summary.chapterOutcome
 */
export function formatStepSummary({
  origin,
  databaseId,
  databaseCreated,
  preservedSessionSecret,
  chapter,
  chapterOutcome,
}) {
  let chapterLine = 'Not requested (deploy only)';
  if (chapter && chapterOutcome === 'created') {
    chapterLine = `Created **${chapter.name}** at ${origin}/${chapter.slug} and sent first lead invitation`;
  } else if (chapter && chapterOutcome === 'exists') {
    chapterLine = `Chapter \`${chapter.slug}\` already existed — skipped`;
  }
  return [
    '## Production deploy',
    '',
    `- **URL:** ${origin}`,
    `- **EU D1 \`DIRECTORY\`:** \`${databaseId}\` (${databaseCreated ? 'created in EU' : 'reused existing'})`,
    `- **Session secret:** ${preservedSessionSecret ? 'preserved existing sessions' : 'generated on first deploy'}`,
    '- **Live checks:** `/api/health` 200, `/api/demo/people` 404, `/` 200 (indexable)',
    `- **Chapter provisioning:** ${chapterLine}`,
    '',
  ].join('\n');
}
