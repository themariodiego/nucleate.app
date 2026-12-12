import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = fileURLToPath(new URL('../..', import.meta.url));

/** @param {string} file a repository-relative path */
const readRepoFile = (file) => readFileSync(join(repository, file), 'utf8');

/**
 * Extracts every Worker binding, environment variable and secret declared in the codebase so
 * `docs/CHAPTER_SETUP.md` stays in lockstep with the real configuration and runtime reads.
 * @returns {string[]}
 */
export function requiredWorkerSettings() {
  const names = new Set(['RESEND_FROM', 'CLOUDFLARE_API_TOKEN']);
  const wrangler = readRepoFile('apps/worker/wrangler.jsonc');
  for (const [, binding] of wrangler.matchAll(/"binding":\s*"([A-Z0-9_]+)"/g)) {
    if (binding) names.add(binding);
  }
  for (const [, doName] of wrangler.matchAll(/"name":\s*"([A-Z0-9_]+)"/g)) {
    if (doName) names.add(doName);
  }
  for (const [, secretList] of wrangler.matchAll(/"required":\s*\[([^\]]+)\]/g)) {
    for (const [, secret] of (secretList ?? '').matchAll(/"([A-Z0-9_]+)"/g)) {
      if (secret) names.add(secret);
    }
  }
  for (const [, varBlock] of wrangler.matchAll(/"vars":\s*\{([^}]+)\}/g)) {
    for (const [, key] of (varBlock ?? '').matchAll(/"([A-Z0-9_]+)"\s*:/g)) {
      if (key) names.add(key);
    }
  }

  const devVars = readRepoFile('.dev.vars.example');
  for (const [, key] of devVars.matchAll(/^([A-Z0-9_]+)=/gm)) {
    if (key) names.add(key);
  }

  const slackAdapter = readRepoFile('apps/worker/src/slack/adapter.ts');
  for (const [, key] of slackAdapter.matchAll(/\benv\.([A-Z0-9_]+)\b/g)) {
    if (key) names.add(key);
  }

  const doorCode = readRepoFile('apps/worker/src/demo/door-code.ts');
  for (const [, key] of doorCode.matchAll(/\{\s*([A-Z0-9_]+):/g)) {
    if (key) names.add(key);
  }

  const workerConfigPath = join(repository, 'apps/worker/worker-configuration.d.ts');
  if (existsSync(workerConfigPath)) {
    const generated = readFileSync(workerConfigPath, 'utf8');
    const baseEnv = /interface __BaseEnv_Env \{([^}]+)\}/.exec(generated)?.[1] ?? '';
    for (const [, key] of baseEnv.matchAll(/^\s*([A-Z0-9_]+)\??:/gm)) {
      if (key) names.add(key);
    }
  }

  return [...names].sort();
}

/**
 * Extracts every CLI flag parsed by `scripts/create-chapter.mjs`.
 * @returns {string[]}
 */
export function chapterCreateFlags() {
  const source = readRepoFile('scripts/create-chapter.mjs');
  const optionsBlock = /options:\s*\{([^}]+)\}/.exec(source)?.[1] ?? '';
  return Array.from(optionsBlock.matchAll(/(\w+):/g), ([, name = '']) => `--${name}`);
}

/**
 * Extracts every starter content title defined in `apps/worker/src/chapter/starting-content.ts`.
 * @returns {string[]}
 */
export function starterContentTitles() {
  const source = readRepoFile('apps/worker/src/chapter/starting-content.ts');
  return Array.from(source.matchAll(/title:\s*'([^']+)'/g), ([, title = '']) => title);
}

/** Accounts and transparent cost expectations that the setup guide must document (AC2). */
const expectedAccounts = [
  { name: 'GitHub', pattern: /\*\*GitHub\*\*.*\$0\/month/i },
  { name: 'Cloudflare', pattern: /\*\*Cloudflare\*\*.*Workers Paid.*\$5\/month/i },
  { name: 'Resend', pattern: /\*\*Resend\*\*.*\$0\/month.*\$20\/month/i },
  { name: 'Domain registrar', pattern: /\*\*Domain registrar\*\*.*\$10–\$15\/year/i },
  { name: 'Claude (optional)', pattern: /\*\*Claude\*\*.*\$0\/month/i },
  { name: 'Slack (optional)', pattern: /\*\*Slack\*\*.*\$0\/month/i },
  { name: 'Total estimated cost', pattern: /\*\*Total estimated cost:\*\*.*~\$5\/month/i },
];

/**
 * Audits `docs/CHAPTER_SETUP.md` and `README.md` against the real codebase for Story 12.5 (NA-79).
 */
export function auditChapterSetup() {
  const guide = readRepoFile('docs/CHAPTER_SETUP.md');
  const readme = readRepoFile('README.md');

  const requiredSettings = requiredWorkerSettings();
  const missingSettings = requiredSettings.filter((name) => !guide.includes(`\`${name}\``));

  const requiredFlags = chapterCreateFlags();
  const missingFlags = requiredFlags.filter((flag) => !guide.includes(flag));

  const starterTitles = starterContentTitles();
  const missingStarterTitles = starterTitles.filter((title) => !guide.includes(title));

  const accounts = expectedAccounts.map(({ name, pattern }) => ({
    name,
    documented: pattern.test(guide),
  }));

  const paths = {
    sharedDeployment: /## Path 1\b/.test(guide) && guide.includes('pnpm chapter:create'),
    ownDeployment: /## Path 2\b/.test(guide) && guide.includes('wrangler deploy'),
    timeBudgetUnder30Min:
      /Minute-by-minute time budget/i.test(guide) && /28 minutes total/i.test(guide),
  };

  const security = {
    euResidency: guide.includes('--jurisdiction eu') && guide.includes('weur'),
    separateAccountA24: guide.includes('A24') && /separate Cloudflare account/i.test(guide),
    domainNoteQ60: guide.includes('Q60'),
    resendUsNoteQ19: guide.includes('Q19') && /United States/i.test(guide),
    productionDemoCheck: guide.includes('pnpm check') && guide.includes('/api/demo/people'),
  };

  // Guard against accidental real emails or API key prefixes in documentation.
  const leakedPatterns = [/@gmail\.com/i, /@outlook\.com/i, /\bre_[A-Za-z0-9]{16,}\b/];
  const leakedPersonalData = leakedPatterns
    .filter((pattern) => pattern.test(guide))
    .map((pattern) => pattern.source);

  return {
    readmeLinked: /\[[^\]]+\]\(docs\/CHAPTER_SETUP\.md\)/.test(readme),
    paths,
    cliFlags: { required: requiredFlags, missing: missingFlags },
    settings: { required: requiredSettings, missing: missingSettings },
    accounts,
    starterContent: { expected: starterTitles, missing: missingStarterTitles },
    security,
    leakedPersonalData,
  };
}
