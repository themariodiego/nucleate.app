import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { lstatSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { refusalToDeployToProduction } from './builds.mjs';
import { chapterCreationArgs, normalizeEmail } from './create-chapter.mjs';
import { previewDirectory, production, productionAccount } from './published.mjs';

export { provisionChapterIfRequested, verifyProductionLive } from './production-verify.mjs';

/** Production Worker name, EU directory D1 name, and the committed placeholder UUID it replaces. */
export const productionWorkerName = 'nucleate-app-production';
export const productionDirectoryName = 'nucleate-directory-production';
export const placeholderDatabaseId = '00000000-0000-0000-0000-000000000000';

/** Trusted Wrangler deploy redirect pointing `--cwd ../web` at the validated production build config. */
export const trustedDeployRedirect = {
  configPath: '../../dist/nucleate_app/wrangler.json',
  auxiliaryWorkers: [],
};

const proxyStandInToken = 'signed-by-the-session-proxy';
const workerDir = fileURLToPath(new URL('../../apps/worker/', import.meta.url));
const wranglerBin = fileURLToPath(
  new URL('../../apps/worker/node_modules/wrangler/bin/wrangler.js', import.meta.url),
);
const allowedWranglerEnvKeys = [
  'PATH',
  'HOME',
  'TMPDIR',
  'TEMP',
  'TMP',
  'LANG',
  'LC_ALL',
  'SSL_CERT_FILE',
  'NODE_EXTRA_CA_CERTS',
  'XDG_CONFIG_HOME',
  'XDG_CACHE_HOME',
];

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const productionHost = new URL(production).host;
const expectedRuleGlobs = ['**/*.js', '**/*.mjs'];
const expectedRunWorkerFirst = ['/api/*', '/mcp', '/oauth/*', '/.well-known/*'];
const expectedAssetKeys = ['directory', 'not_found_handling', 'run_worker_first'];
const allowedProductionArtifactVars = [
  'ENVIRONMENT',
  'APP_ORIGIN',
  'EMAIL_PROVIDER',
  'RESEND_FROM',
];

/** @param {string | undefined} value */
const nonEmpty = (value) => (value && value.length > 0 ? value : undefined);

/**
 * Requires a real production Cloudflare API token and refuses missing, short, or cloud-session
 * proxy stand-in tokens. Never echoes the token in error messages.
 * @param {Record<string, string | undefined>} env
 * @returns {string}
 */
export function requireProductionToken(env) {
  const token = env.CLOUDFLARE_API_TOKEN?.trim() ?? '';
  if (!token) {
    throw new Error(
      'CLOUDFLARE_API_TOKEN is missing. Add a scoped production Cloudflare API token to GitHub’s production environment.',
    );
  }
  if (token === proxyStandInToken) {
    throw new Error(
      'Refused CLOUDFLARE_API_TOKEN: production deploys cannot use the cloud-session proxy stand-in token.',
    );
  }
  if (token.length < 20) {
    throw new Error('CLOUDFLARE_API_TOKEN is too short to be a valid Cloudflare API token.');
  }
  return token;
}

/**
 * Creates a direct Cloudflare API requester authenticated with a validated production API token.
 * Never falls back to the cloud-session proxy stand-in.
 * @param {string | undefined} token
 * @param {typeof fetch} [fetchIt]
 * @returns {CloudflareRequest}
 */
export function createProductionCloudflare(token, fetchIt = fetch) {
  const verifiedToken = requireProductionToken({ CLOUDFLARE_API_TOKEN: token });
  return (path, { method = 'GET', headers = {}, body } = {}) =>
    fetchIt(`https://api.cloudflare.com/client/v4/accounts/${productionAccount}${path}`, {
      method,
      headers: { Authorization: `Bearer ${verifiedToken}`, ...headers },
      ...(body !== undefined && { body }),
    });
}

/**
 * Builds a minimal allowlisted environment for running Wrangler directly during production deploy.
 * Guarantees non-Cloudflare secrets, personal emails, GitHub tokens, and proxy variables are never
 * passed to Wrangler.
 * @param {NodeJS.ProcessEnv} baseEnv
 * @param {string | undefined} token
 * @returns {NodeJS.ProcessEnv}
 */
export function productionWranglerEnv(baseEnv, token) {
  const verifiedToken = requireProductionToken({ CLOUDFLARE_API_TOKEN: token });
  /** @type {NodeJS.ProcessEnv} */
  const env = {};
  for (const key of allowedWranglerEnvKeys) {
    const value = baseEnv[key];
    if (value !== undefined) env[key] = value;
  }
  env.CLOUDFLARE_API_TOKEN = verifiedToken;
  env.WRANGLER_SEND_METRICS = 'false';
  env.WRANGLER_SEND_ERROR_REPORTS = 'false';
  env.FORCE_COLOR = '0';
  env.CI = 'true';
  return env;
}

/**
 * Runs Wrangler directly via Node (without `pnpm`), using a minimal allowlisted environment.
 * @param {string[]} args
 * @param {{ token: string | undefined, quiet?: boolean, baseEnv?: NodeJS.ProcessEnv }} options
 * @returns {{ ok: boolean, output: string }}
 */
export function runProductionWrangler(args, { token, quiet = false, baseEnv = process.env }) {
  const { status, stdout, stderr, error } = spawnSync(process.execPath, [wranglerBin, ...args], {
    cwd: workerDir,
    env: productionWranglerEnv(baseEnv, token),
    encoding: 'utf8',
  });
  const output = error ? error.message : `${stdout}${stderr}`;
  if (!quiet) process.stdout.write(output);
  return { ok: status === 0 && !error, output };
}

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

/** @param {unknown} record */
const readJurisdiction = (record) =>
  typeof record === 'object' &&
  record !== null &&
  'jurisdiction' in record &&
  typeof record.jurisdiction === 'string' &&
  record.jurisdiction.length > 0
    ? record.jurisdiction
    : undefined;

/**
 * Ensures the EU production D1 directory exists in Cloudflare and returns its real UUID.
 * Lists existing databases filtered by name (matching strictly on `db.name === name`) and inspects
 * authoritative metadata (`GET /d1/database/:id`) to verify `jurisdiction === 'eu'`. Creates a new
 * EU-jurisdiction database (`jurisdiction: 'eu'`) if absent and verifies its EU jurisdiction.
 * Refuses any non-EU, placeholder, or preview UUID.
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
      const details = await resultOf(
        await cloudflare(`/d1/database/${encodeURIComponent(existing.uuid)}`),
        `Inspecting D1 database ${name}`,
      );
      const actual = readJurisdiction(details);
      if (actual !== 'eu') {
        throw new Error(
          `Refused D1 database "${name}" (${existing.uuid}): jurisdiction is "${actual ?? 'none'}", expected "eu".`,
        );
      }
      return { id: existing.uuid, created: false };
    }
  }
  const created = await resultOf(
    await cloudflare('/d1/database', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, jurisdiction: 'eu' }),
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
  let actual = readJurisdiction(created);
  if (actual === undefined) {
    const details = await resultOf(
      await cloudflare(`/d1/database/${encodeURIComponent(uuid)}`),
      `Inspecting created D1 database ${name}`,
    );
    actual = readJurisdiction(details);
  }
  if (actual !== 'eu') {
    throw new Error(
      `Refused created D1 database "${name}" (${uuid}): jurisdiction is "${actual ?? 'none'}", expected "eu".`,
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
 * @param {string | undefined} [options.firstLeadEmail]
 */
export function planProductionSecrets({
  existingSecretNames,
  resendApiKey,
  creatingChapter,
  generateSecret = () => randomBytes(32).toString('hex'),
  cloudflareApiToken,
  maintainerEmail,
  firstLeadEmail,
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
  const trimmedCloudflareToken = nonEmpty(cloudflareApiToken?.trim());
  const rawFirstLead = nonEmpty(firstLeadEmail?.trim());
  const rawMaintainer = nonEmpty(maintainerEmail?.trim());
  /** @type {Record<string, string | undefined>} */
  const unread = {
    CLOUDFLARE_API_TOKEN: trimmedCloudflareToken,
    CLOUDFLARE_API_TOKEN_RAW:
      cloudflareApiToken && cloudflareApiToken !== trimmedCloudflareToken
        ? cloudflareApiToken
        : undefined,
    RESEND_API_KEY: resendKey,
    RESEND_API_KEY_RAW: resendApiKey && resendApiKey !== resendKey ? resendApiKey : undefined,
    SESSION_SECRET: sessionSecret,
    OPERATOR_TOKEN: operatorToken,
    FIRST_LEAD_EMAIL: rawFirstLead?.toLowerCase(),
    FIRST_LEAD_EMAIL_RAW: rawFirstLead,
    MAINTAINER_EMAIL: rawMaintainer?.toLowerCase(),
    MAINTAINER_EMAIL_RAW: rawMaintainer,
  };
  return { secretsToUpload, operatorToken, preservedSessionSecret, unread };
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is readonly unknown[]}
 */
function isUnknownArray(value) {
  return Array.isArray(value);
}

/**
 * @param {Record<string, unknown>} record
 * @param {readonly string[]} expectedKeys
 */
function hasExactKeys(record, expectedKeys) {
  const keys = Object.keys(record);
  return (
    keys.length === expectedKeys.length && expectedKeys.every((key) => Object.hasOwn(record, key))
  );
}

/**
 * @param {unknown} value
 * @param {readonly string[]} expected
 */
function isStringArrayEqual(value, expected) {
  return (
    isUnknownArray(value) &&
    value.length === expected.length &&
    value.every((entry, index) => entry === expected[index])
  );
}

/** @param {unknown} rules */
function hasExpectedProductionRules(rules) {
  if (!isUnknownArray(rules) || rules.length !== 1) return false;
  const [first] = rules;
  return (
    isPlainObject(first) &&
    hasExactKeys(first, ['type', 'globs']) &&
    first.type === 'ESModule' &&
    isStringArrayEqual(first.globs, expectedRuleGlobs)
  );
}

/** @param {unknown} routes */
function hasExpectedProductionRoutes(routes) {
  if (!isUnknownArray(routes) || routes.length !== 1) return false;
  const [first] = routes;
  return (
    isPlainObject(first) &&
    hasExactKeys(first, ['pattern', 'custom_domain']) &&
    first.pattern === productionHost &&
    first.custom_domain === true
  );
}

/** @param {unknown} assets */
function refusalForProductionAssets(assets) {
  if (!isPlainObject(assets)) {
    return 'its assets configuration is missing or not an object';
  }
  const extraKeys = Object.keys(assets).filter((key) => !expectedAssetKeys.includes(key));
  if (extraKeys.length > 0) {
    return `its assets configuration has unexpected keys: ${extraKeys.join(', ')}`;
  }
  const missingKeys = expectedAssetKeys.filter((key) => !Object.hasOwn(assets, key));
  if (missingKeys.length > 0) {
    return `its assets configuration is missing required keys: ${missingKeys.join(', ')}`;
  }
  if (assets.directory !== '../client') {
    return `its assets.directory is ${JSON.stringify(assets.directory)}, expected "../client"`;
  }
  if (assets.not_found_handling !== 'single-page-application') {
    return `its assets.not_found_handling is ${JSON.stringify(assets.not_found_handling)}, expected "single-page-application"`;
  }
  if (!isStringArrayEqual(assets.run_worker_first, expectedRunWorkerFirst)) {
    return `its assets.run_worker_first must be exactly ${JSON.stringify(expectedRunWorkerFirst)}`;
  }
  return undefined;
}

/**
 * @param {unknown} vars
 * @param {boolean} allowMaintainerEmail
 */
function refusalForProductionVars(vars, allowMaintainerEmail) {
  if (!isPlainObject(vars)) {
    return 'its vars configuration is missing or not an object';
  }
  const allowed = new Set(
    allowMaintainerEmail
      ? [...allowedProductionArtifactVars, 'MAINTAINER_EMAIL']
      : allowedProductionArtifactVars,
  );
  const unexpected = Object.keys(vars).filter((key) => !allowed.has(key));
  if (unexpected.length > 0) {
    return `its vars contain unexpected keys: ${unexpected.join(', ')}`;
  }
  return undefined;
}

/**
 * @param {unknown} vars
 * @returns {Record<string, unknown>}
 */
function pickAllowedProductionVars(vars) {
  /** @type {Record<string, unknown>} */
  const picked = {};
  if (!isPlainObject(vars)) return picked;
  for (const key of allowedProductionArtifactVars) {
    if (Object.hasOwn(vars, key)) picked[key] = vars[key];
  }
  return picked;
}

/**
 * Strictly pins the untrusted `build` artifact's `wrangler.json` fields across the `build` ->
 * `deploy` trust boundary: entrypoint (`main`), bundling (`no_bundle`), module `rules`, exact
 * custom-domain `routes` entry, `assets` shape (no `binding` or extra keys), and `vars` allowlist.
 * Returns a plain-English refusal reason, or `undefined` when every pinned field matches.
 * @param {import('./builds.mjs').BuiltConfig} config
 * @param {{ allowMaintainerEmail?: boolean }} [options]
 * @returns {string | undefined}
 */
export function refusalForProductionArtifact(config, { allowMaintainerEmail = false } = {}) {
  if (!isPlainObject(config)) return 'its configuration is not a JSON object';
  if (config.main !== 'index.js') {
    return `its main entrypoint is ${JSON.stringify(config.main)}, expected "index.js"`;
  }
  if (config.no_bundle !== true) {
    return `its no_bundle setting is ${JSON.stringify(config.no_bundle)}, expected true`;
  }
  if (!hasExpectedProductionRules(config.rules)) {
    return 'its rules must be exactly [{"type":"ESModule","globs":["**/*.js","**/*.mjs"]}]';
  }
  if (!hasExpectedProductionRoutes(config.routes)) {
    return `its routes must be exactly [{"pattern":${JSON.stringify(productionHost)},"custom_domain":true}]`;
  }
  const assetsRefusal = refusalForProductionAssets(config.assets);
  if (assetsRefusal) return assetsRefusal;
  const varsRefusal = refusalForProductionVars(config.vars, allowMaintainerEmail);
  if (varsRefusal) return varsRefusal;
  return undefined;
}

/**
 * Recursively verifies that `rootDir` and every entry inside it is a regular file or directory,
 * refusing any symbolic link or special file (FIFO, socket, device) across the `build` -> `deploy`
 * artifact trust boundary.
 * @param {string} rootDir
 */
export function assertNoSymlinksInDirectory(rootDir) {
  const normalizedRoot = resolve(rootDir);
  const rootStats = lstatSync(normalizedRoot);
  if (rootStats.isSymbolicLink() || !rootStats.isDirectory()) {
    throw new Error(
      `Refused build artifact: "${normalizedRoot}" is not a regular directory (symbolic links and special files are forbidden).`,
    );
  }
  /** @param {string} dir */
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const entryPath = join(dir, entry.name);
      const relPath = relative(normalizedRoot, entryPath).replaceAll('\\', '/');
      const stats = lstatSync(entryPath);
      if (entry.isSymbolicLink() || stats.isSymbolicLink()) {
        throw new Error(
          `Refused build artifact: "${relPath}" is a symbolic link, which is forbidden in a production build.`,
        );
      }
      if (!stats.isFile() && !stats.isDirectory()) {
        throw new Error(`Refused build artifact: "${relPath}" is not a regular file or directory.`);
      }
      if (stats.isDirectory()) {
        walk(entryPath);
      }
    }
  };
  walk(normalizedRoot);
}

/**
 * Returns a patched copy of the built production `wrangler.json` with the real EU D1 UUID and
 * validated, normalized optional `MAINTAINER_EMAIL`, re-validated against
 * `refusalForProductionArtifact`, `refusalToDeployToProduction`, and the expected production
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
  const artifactRefusal = refusalForProductionArtifact(config);
  if (artifactRefusal) {
    throw new Error(`Refused to patch production config: ${artifactRefusal}.`);
  }
  const [directory] = config.d1_databases ?? [];
  if ((config.d1_databases?.length ?? 0) !== 1 || !directory) {
    throw new Error(
      'Refused to patch production config: expected exactly one DIRECTORY D1 binding.',
    );
  }
  const trimmedEmail = maintainerEmail?.trim();
  const normalizedEmail = trimmedEmail ? normalizeEmail(trimmedEmail, 'MAINTAINER_EMAIL') : '';
  const vars = pickAllowedProductionVars(config.vars);
  if (normalizedEmail) vars.MAINTAINER_EMAIL = normalizedEmail;
  /** @type {import('./builds.mjs').BuiltConfig} */
  const patched = {
    ...config,
    vars,
    d1_databases: [{ ...directory, database_id: databaseId }],
  };
  if (patched.account_id !== productionAccount) {
    throw new Error(
      `Refused to patch production config: account_id "${patched.account_id ?? ''}" does not match expected production account.`,
    );
  }
  const refusal = refusalToDeployToProduction(patched);
  if (refusal) throw new Error(`Patched production config was refused: ${refusal}.`);
  const patchedArtifactRefusal = refusalForProductionArtifact(patched, {
    allowMaintainerEmail: Boolean(normalizedEmail),
  });
  if (patchedArtifactRefusal) {
    throw new Error(`Patched production config was refused: ${patchedArtifactRefusal}.`);
  }
  return patched;
}

/**
 * Builds the temporary Wrangler config JSON written to scratch for remote D1 migrations.
 * Uses a forward-slash absolute `migrations_dir` so Wrangler finds `apps/worker/migrations/directory`
 * regardless of the scratch directory location.
 * @param {{ databaseId: string, migrationsDir: string, accountId?: string }} options
 */
export function d1MigrateConfig({ databaseId, migrationsDir, accountId = productionAccount }) {
  if (!isValidProductionDatabaseId(databaseId)) {
    throw new Error(
      'Refused to build migration config: databaseId is invalid, placeholder, or preview.',
    );
  }
  if (accountId !== productionAccount) {
    throw new Error(
      'Refused to build migration config: accountId does not match expected production account.',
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
 * Parses and validates the three optional workflow inputs (`chapter_name`, `chapter_slug`,
 * `chapter_country`) together with the `FIRST_LEAD_EMAIL` environment secret for one-tap chapter
 * creation. Returns `undefined` when all three chapter inputs are blank (ignoring
 * `FIRST_LEAD_EMAIL`), throws if partially filled or if `FIRST_LEAD_EMAIL` is missing when chapter
 * inputs are set, and validates all four fields using `chapterCreationArgs`.
 * @param {Record<string, string | undefined>} env
 * @returns {ChapterRequest | undefined}
 */
export function parseOptionalChapterRequest(env) {
  const fields = [
    { label: 'chapter_name', value: env.CHAPTER_NAME?.trim() ?? '' },
    { label: 'chapter_slug', value: env.CHAPTER_SLUG?.trim() ?? '' },
    { label: 'chapter_country', value: env.CHAPTER_COUNTRY?.trim() ?? '' },
  ];
  const present = fields.filter(({ value }) => value.length > 0);
  if (present.length === 0) return undefined;
  if (present.length < fields.length) {
    const missing = fields.filter(({ value }) => value.length === 0).map(({ label }) => label);
    throw new Error(
      `Incomplete chapter details: missing ${missing.join(', ')}. Fill in all three chapter inputs to create a chapter, or leave all three blank to deploy only.`,
    );
  }
  const firstLeadEmail = env.FIRST_LEAD_EMAIL?.trim() ?? '';
  if (!firstLeadEmail) {
    throw new Error(
      'Missing FIRST_LEAD_EMAIL secret for chapter creation. Add FIRST_LEAD_EMAIL under Settings -> Environments -> production, or leave all three chapter inputs blank to deploy only.',
    );
  }
  return chapterCreationArgs({
    name: env.CHAPTER_NAME ?? '',
    slug: env.CHAPTER_SLUG ?? '',
    country: env.CHAPTER_COUNTRY ?? '',
    leadEmail: firstLeadEmail,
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
