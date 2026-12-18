import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chapterStartSchema } from '../../packages/shared/src/chapter.ts';
import { homeCurrencyOf } from '../../packages/shared/src/home-currency.ts';
import { refusalToDeployToProduction } from './builds.mjs';
import { resultOf } from './cloudflare.mjs';
import { withoutValues } from './demo-code.mjs';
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
  placeholderDatabaseId,
  planProductionSecrets,
  productionDirectoryName,
  productionWranglerEnv,
  provisionChapterIfRequested,
  readExistingSecretNames,
  refusalForProductionArtifact,
  requireProductionToken,
  trustedDeployRedirect,
  verifyProductionLive,
} from './production-deploy.mjs';
import { previewDirectory, production, productionAccount } from './published.mjs';

const realUuid = '11111111-2222-4333-8444-555555555555';
const demoLead = 'lead@example-chapter.org';
const demoLeadMixed = 'Lead@Example-Chapter.org';
const demoMaintainer = 'maintainer@example-chapter.org';
const demoMaintainerMixed = 'Maintainer@Example-Chapter.org';
const fakeCloudflareToken = 'cf-token-example-secret-value-123456';
const fakeResendKey = 'resend-api-key-example-value-123456';

/** @param {unknown} payload @param {number} [status] @param {Record<string, string>} [headers] */
const jsonResponse = (payload, status = 200, headers = {}) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

/** @returns {import('./builds.mjs').BuiltConfig} */
const validBuiltProductionConfig = () => ({
  name: 'nucleate-app-production',
  account_id: productionAccount,
  targetEnvironment: 'production',
  main: 'index.js',
  no_bundle: true,
  rules: [{ type: 'ESModule', globs: ['**/*.js', '**/*.mjs'] }],
  assets: {
    not_found_handling: 'single-page-application',
    run_worker_first: ['/api/*', '/mcp', '/oauth/*', '/.well-known/*'],
    directory: '../client',
  },
  vars: {
    ENVIRONMENT: 'production',
    APP_ORIGIN: production,
    EMAIL_PROVIDER: 'resend',
    RESEND_FROM: 'Nucleate <noreply@nucleate.app>',
  },
  routes: [{ pattern: 'dk.nucleate.app', custom_domain: true }],
  workers_dev: false,
  preview_urls: false,
  secrets: { required: ['OPERATOR_TOKEN', 'SESSION_SECRET', 'RESEND_API_KEY'] },
  d1_databases: [
    {
      binding: 'DIRECTORY',
      database_name: productionDirectoryName,
      database_id: placeholderDatabaseId,
    },
  ],
  durable_objects: { bindings: [{ name: 'CHAPTER', class_name: 'ChapterStore' }] },
  exports: { ChapterStore: { type: 'durable-object', storage: 'sqlite' } },
});

describe('requireProductionToken, createProductionCloudflare, productionWranglerEnv & trustedDeployRedirect', () => {
  it('rejects missing, blank, proxy stand-in, and short tokens without echoing them, and trims valid tokens', () => {
    expect(() => requireProductionToken({})).toThrow(/CLOUDFLARE_API_TOKEN is missing/);
    expect(() => requireProductionToken({ CLOUDFLARE_API_TOKEN: '   ' })).toThrow(
      /CLOUDFLARE_API_TOKEN is missing/,
    );
    expect(() =>
      requireProductionToken({ CLOUDFLARE_API_TOKEN: 'signed-by-the-session-proxy' }),
    ).toThrow(/proxy stand-in/);

    const tooShort = 'short-token-1234567';
    let shortError = '';
    try {
      requireProductionToken({ CLOUDFLARE_API_TOKEN: tooShort });
    } catch (error) {
      shortError = error instanceof Error ? error.message : String(error);
    }
    expect(shortError).toMatch(/too short/);
    expect(shortError).not.toContain(tooShort);

    expect(requireProductionToken({ CLOUDFLARE_API_TOKEN: `  ${fakeCloudflareToken}  ` })).toBe(
      fakeCloudflareToken,
    );
  });

  it('calls Cloudflare directly with Bearer auth and rejects proxy/short tokens', async () => {
    expect(() => createProductionCloudflare('signed-by-the-session-proxy')).toThrow(
      /proxy stand-in/,
    );
    expect(() => createProductionCloudflare('too-short')).toThrow(/too short/);

    /** @type {{ url: string, init: RequestInit | undefined }[]} */
    const captured = [];
    /** @type {typeof fetch} */
    const fakeFetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      captured.push({ url, init });
      return Promise.resolve(jsonResponse({ success: true, result: [] }));
    };

    const request = createProductionCloudflare(` ${fakeCloudflareToken} `, fakeFetch);
    await request('/d1/database', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"name":"test"}',
    });

    expect(captured).toHaveLength(1);
    expect(captured[0]?.url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/${productionAccount}/d1/database`,
    );
    expect(captured[0]?.init).toEqual({
      method: 'POST',
      headers: {
        Authorization: `Bearer ${fakeCloudflareToken}`,
        'Content-Type': 'application/json',
      },
      body: '{"name":"test"}',
    });
  });

  it('builds a minimal allowlisted Wrangler env excluding secrets, emails, GitHub tokens, and proxy vars', () => {
    const baseEnv = {
      PATH: '/usr/bin:/bin',
      HOME: '/home/runner',
      TMPDIR: '/tmp',
      TEMP: '/tmp',
      TMP: '/tmp',
      LANG: 'en_US.UTF-8',
      LC_ALL: 'en_US.UTF-8',
      SSL_CERT_FILE: '/etc/ssl/certs/ca-certificates.crt',
      NODE_EXTRA_CA_CERTS: '/etc/ssl/extra.pem',
      XDG_CONFIG_HOME: '/home/runner/.config',
      XDG_CACHE_HOME: '/home/runner/.cache',
      RESEND_API_KEY: fakeResendKey,
      FIRST_LEAD_EMAIL: demoLead,
      MAINTAINER_EMAIL: demoMaintainer,
      OPERATOR_TOKEN: 'o'.repeat(64),
      SESSION_SECRET: 's'.repeat(64),
      GITHUB_TOKEN: 'ghs_example_token',
      HTTPS_PROXY: 'http://127.0.0.1:8080',
      HTTP_PROXY: 'http://127.0.0.1:8080',
      ALL_PROXY: 'http://127.0.0.1:8080',
      NO_PROXY: 'localhost',
      NODE_USE_ENV_PROXY: '1',
      UNRELATED_VAR: 'should-not-leak',
    };

    const env = productionWranglerEnv(baseEnv, `  ${fakeCloudflareToken}  `);

    expect(env).toEqual({
      PATH: '/usr/bin:/bin',
      HOME: '/home/runner',
      TMPDIR: '/tmp',
      TEMP: '/tmp',
      TMP: '/tmp',
      LANG: 'en_US.UTF-8',
      LC_ALL: 'en_US.UTF-8',
      SSL_CERT_FILE: '/etc/ssl/certs/ca-certificates.crt',
      NODE_EXTRA_CA_CERTS: '/etc/ssl/extra.pem',
      XDG_CONFIG_HOME: '/home/runner/.config',
      XDG_CACHE_HOME: '/home/runner/.cache',
      CLOUDFLARE_API_TOKEN: fakeCloudflareToken,
      WRANGLER_SEND_METRICS: 'false',
      WRANGLER_SEND_ERROR_REPORTS: 'false',
      FORCE_COLOR: '0',
      CI: 'true',
    });
    for (const forbidden of [
      'RESEND_API_KEY',
      'FIRST_LEAD_EMAIL',
      'MAINTAINER_EMAIL',
      'OPERATOR_TOKEN',
      'SESSION_SECRET',
      'GITHUB_TOKEN',
      'HTTPS_PROXY',
      'HTTP_PROXY',
      'ALL_PROXY',
      'NO_PROXY',
      'NODE_USE_ENV_PROXY',
      'UNRELATED_VAR',
    ]) {
      expect(forbidden in env).toBe(false);
    }
    expect(() => productionWranglerEnv({}, 'signed-by-the-session-proxy')).toThrow(
      /proxy stand-in/,
    );
  });

  it('exports the exact trusted Wrangler deploy redirect pointing at dist/nucleate_app/wrangler.json', () => {
    expect(trustedDeployRedirect).toEqual({
      configPath: '../../dist/nucleate_app/wrangler.json',
      auxiliaryWorkers: [],
    });
  });
});

describe('ensureProductionDirectory', () => {
  it('reuses an existing D1 database only after inspecting GET /d1/database/:id for EU jurisdiction', async () => {
    /** @type {string[]} */
    const calls = [];
    const cloudflare = (/** @type {string} */ path) => {
      calls.push(path);
      if (path === `/d1/database/${realUuid}`) {
        return Promise.resolve(
          jsonResponse({
            success: true,
            result: { name: productionDirectoryName, uuid: realUuid, jurisdiction: 'eu' },
          }),
        );
      }
      return Promise.resolve(
        jsonResponse({
          success: true,
          result: [
            {
              name: `${productionDirectoryName}-old`,
              uuid: '99999999-9999-4999-8999-999999999999',
            },
            { name: productionDirectoryName, uuid: realUuid },
          ],
        }),
      );
    };

    const directory = await ensureProductionDirectory({ cloudflare, resultOf });

    expect(directory).toEqual({ id: realUuid, created: false });
    expect(calls).toEqual([
      `/d1/database?name=${encodeURIComponent(productionDirectoryName)}`,
      `/d1/database/${realUuid}`,
    ]);
  });

  it.each([
    [
      'non-EU jurisdiction ("us")',
      { name: productionDirectoryName, uuid: realUuid, jurisdiction: 'us' },
    ],
    [
      'fedramp jurisdiction',
      { name: productionDirectoryName, uuid: realUuid, jurisdiction: 'fedramp' },
    ],
    ['missing jurisdiction', { name: productionDirectoryName, uuid: realUuid }],
  ])('refuses an existing D1 database with %s', async (_, detailRecord) => {
    const cloudflare = (/** @type {string} */ path) =>
      Promise.resolve(
        path === `/d1/database/${realUuid}`
          ? jsonResponse({ success: true, result: detailRecord })
          : jsonResponse({
              success: true,
              result: [{ name: productionDirectoryName, uuid: realUuid, jurisdiction: 'eu' }],
            }),
      );

    await expect(ensureProductionDirectory({ cloudflare, resultOf })).rejects.toThrow(
      /expected "eu"/,
    );
  });

  it('creates an EU D1 database without primary_location_hint when no exact match exists', async () => {
    /** @type {{ path: string, method: string | undefined, body: string | undefined }[]} */
    const requests = [];
    const cloudflare = (
      /** @type {string} */ path,
      /** @type {{ method?: string, headers?: Record<string, string>, body?: string } | undefined} */ request,
    ) => {
      requests.push({ path, method: request?.method, body: request?.body });
      if (request?.method === 'POST') {
        expect(request.headers?.['Content-Type']).toBe('application/json');
        return Promise.resolve(
          jsonResponse({
            success: true,
            result: { name: productionDirectoryName, uuid: realUuid, jurisdiction: 'eu' },
          }),
        );
      }
      return Promise.resolve(
        jsonResponse({
          success: true,
          result: [
            {
              name: `${productionDirectoryName}-backup`,
              uuid: '88888888-8888-4888-8888-888888888888',
            },
          ],
        }),
      );
    };

    const directory = await ensureProductionDirectory({ cloudflare, resultOf });

    expect(directory).toEqual({ id: realUuid, created: true });
    expect(requests).toEqual([
      {
        path: `/d1/database?name=${encodeURIComponent(productionDirectoryName)}`,
        method: undefined,
        body: undefined,
      },
      {
        path: '/d1/database',
        method: 'POST',
        body: JSON.stringify({
          name: productionDirectoryName,
          jurisdiction: 'eu',
        }),
      },
    ]);
  });

  it('verifies created D1 database via GET when POST omits jurisdiction and refuses non-EU created databases', async () => {
    /** @type {string[]} */
    const calls = [];
    const cloudflareDeferredEu = (
      /** @type {string} */ path,
      /** @type {{ method?: string } | undefined} */ request,
    ) => {
      calls.push(`${request?.method ?? 'GET'} ${path}`);
      if (request?.method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            success: true,
            result: { name: productionDirectoryName, uuid: realUuid },
          }),
        );
      }
      if (path === `/d1/database/${realUuid}`) {
        return Promise.resolve(
          jsonResponse({
            success: true,
            result: { name: productionDirectoryName, uuid: realUuid, jurisdiction: 'eu' },
          }),
        );
      }
      return Promise.resolve(jsonResponse({ success: true, result: [] }));
    };

    const directory = await ensureProductionDirectory({
      cloudflare: cloudflareDeferredEu,
      resultOf,
    });
    expect(directory).toEqual({ id: realUuid, created: true });
    expect(calls).toEqual([
      `GET /d1/database?name=${encodeURIComponent(productionDirectoryName)}`,
      'POST /d1/database',
      `GET /d1/database/${realUuid}`,
    ]);

    const cloudflareBadPost = (
      /** @type {string} */ _path,
      /** @type {{ method?: string } | undefined} */ request,
    ) =>
      Promise.resolve(
        request?.method === 'POST'
          ? jsonResponse({
              success: true,
              result: { name: productionDirectoryName, uuid: realUuid, jurisdiction: 'us' },
            })
          : jsonResponse({ success: true, result: [] }),
      );
    await expect(
      ensureProductionDirectory({ cloudflare: cloudflareBadPost, resultOf }),
    ).rejects.toThrow(/expected "eu"/);

    const cloudflareMissingAfterGet = (
      /** @type {string} */ path,
      /** @type {{ method?: string } | undefined} */ request,
    ) => {
      if (request?.method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            success: true,
            result: { name: productionDirectoryName, uuid: realUuid },
          }),
        );
      }
      if (path === `/d1/database/${realUuid}`) {
        return Promise.resolve(
          jsonResponse({
            success: true,
            result: { name: productionDirectoryName, uuid: realUuid },
          }),
        );
      }
      return Promise.resolve(jsonResponse({ success: true, result: [] }));
    };
    await expect(
      ensureProductionDirectory({ cloudflare: cloudflareMissingAfterGet, resultOf }),
    ).rejects.toThrow(/expected "eu"/);
  });

  it.each([
    ['placeholder UUID', placeholderDatabaseId],
    ['preview database UUID', previewDirectory.id],
    ['non-UUID string', 'not-a-uuid'],
  ])('refuses %s returned from listing or creation', async (_, badId) => {
    const cloudflareListed = () =>
      Promise.resolve(
        jsonResponse({
          success: true,
          result: [{ name: productionDirectoryName, uuid: badId }],
        }),
      );
    await expect(
      ensureProductionDirectory({ cloudflare: cloudflareListed, resultOf }),
    ).rejects.toThrow(/invalid, placeholder, or preview UUID/);

    const cloudflareCreated = (
      /** @type {string} */ _path,
      /** @type {{ method?: string } | undefined} */ request,
    ) =>
      Promise.resolve(
        request?.method === 'POST'
          ? jsonResponse({ success: true, result: { name: productionDirectoryName, uuid: badId } })
          : jsonResponse({ success: true, result: [] }),
      );
    await expect(
      ensureProductionDirectory({ cloudflare: cloudflareCreated, resultOf }),
    ).rejects.toThrow(/invalid, placeholder, or preview UUID/);
  });
});

describe('readExistingSecretNames & planProductionSecrets', () => {
  it('returns an empty set on HTTP 404 (first deploy) and extracts only secret_text bindings otherwise', async () => {
    const firstDeploy = await readExistingSecretNames({
      cloudflare: () => Promise.resolve(new Response('', { status: 404 })),
      resultOf,
    });
    expect([...firstDeploy]).toEqual([]);

    const existing = await readExistingSecretNames({
      cloudflare: () =>
        Promise.resolve(
          jsonResponse({
            success: true,
            result: {
              bindings: [
                { name: 'ENVIRONMENT', type: 'plain_text', text: 'production' },
                { name: 'DIRECTORY', type: 'd1' },
                { name: 'SESSION_SECRET', type: 'secret_text' },
                { name: 'RESEND_API_KEY', type: 'secret_text' },
                null,
              ],
            },
          }),
        ),
      resultOf,
    });
    expect([...existing].sort()).toEqual(['RESEND_API_KEY', 'SESSION_SECRET']);
  });

  it('throws on non-404 Worker settings errors so existing SESSION_SECRET is never accidentally rotated', async () => {
    await expect(
      readExistingSecretNames({
        cloudflare: () =>
          Promise.resolve(
            jsonResponse({ success: false, errors: [{ code: 9109, message: 'Forbidden' }] }, 403),
          ),
        resultOf,
      }),
    ).rejects.toThrow(/status 403/);
  });

  it('generates SESSION_SECRET and OPERATOR_TOKEN on first deploy and keeps both raw and normalized emails in unread', () => {
    let counter = 0;
    const generateSecret = () => `${String(++counter).padStart(2, '0')}${'a'.repeat(62)}`;

    const plan = planProductionSecrets({
      existingSecretNames: [],
      resendApiKey: ` ${fakeResendKey} `,
      creatingChapter: false,
      generateSecret,
      cloudflareApiToken: ` ${fakeCloudflareToken} `,
      maintainerEmail: ` ${demoMaintainerMixed} `,
      firstLeadEmail: ` ${demoLeadMixed} `,
    });

    expect(plan.preservedSessionSecret).toBe(false);
    expect(plan.secretsToUpload).toEqual({
      RESEND_API_KEY: fakeResendKey,
      SESSION_SECRET: `01${'a'.repeat(62)}`,
      OPERATOR_TOKEN: `02${'a'.repeat(62)}`,
    });
    expect(plan.operatorToken).toBe(`02${'a'.repeat(62)}`);
    expect(plan.unread.FIRST_LEAD_EMAIL).toBe(demoLead);
    expect(plan.unread.FIRST_LEAD_EMAIL_RAW).toBe(demoLeadMixed);
    expect(plan.unread.MAINTAINER_EMAIL).toBe(demoMaintainer);
    expect(plan.unread.MAINTAINER_EMAIL_RAW).toBe(demoMaintainerMixed);
    // Every secret and both raw and normalized email forms are covered by the redaction map.
    const rawLog = [
      fakeCloudflareToken,
      fakeResendKey,
      plan.secretsToUpload.SESSION_SECRET,
      plan.secretsToUpload.OPERATOR_TOKEN,
      demoLead,
      demoLeadMixed,
      demoMaintainer,
      demoMaintainerMixed,
    ].join(' | ');
    const redacted = withoutValues(rawLog, plan.unread);
    for (const sensitive of [
      fakeCloudflareToken,
      fakeResendKey,
      `01${'a'.repeat(62)}`,
      `02${'a'.repeat(62)}`,
      demoLead,
      demoLeadMixed,
      demoMaintainer,
      demoMaintainerMixed,
    ]) {
      expect(redacted).not.toContain(sensitive);
    }
  });

  it('omits SESSION_SECRET and OPERATOR_TOKEN on re-deploy without chapter creation to preserve live sessions', () => {
    const plan = planProductionSecrets({
      existingSecretNames: ['SESSION_SECRET', 'OPERATOR_TOKEN', 'RESEND_API_KEY'],
      resendApiKey: fakeResendKey,
      creatingChapter: false,
      generateSecret: () => {
        throw new Error('should not generate secrets when all exist');
      },
    });

    expect(plan.preservedSessionSecret).toBe(true);
    expect(plan.operatorToken).toBeUndefined();
    expect(plan.secretsToUpload).toEqual({ RESEND_API_KEY: fakeResendKey });
  });

  it('preserves SESSION_SECRET while rotating OPERATOR_TOKEN when creating a chapter on re-deploy', () => {
    const freshOperator = 'b'.repeat(64);
    const plan = planProductionSecrets({
      existingSecretNames: ['SESSION_SECRET', 'OPERATOR_TOKEN', 'RESEND_API_KEY'],
      resendApiKey: fakeResendKey,
      creatingChapter: true,
      generateSecret: () => freshOperator,
    });

    expect(plan.preservedSessionSecret).toBe(true);
    expect(plan.operatorToken).toBe(freshOperator);
    expect(plan.secretsToUpload).toEqual({
      RESEND_API_KEY: fakeResendKey,
      OPERATOR_TOKEN: freshOperator,
    });
    expect('SESSION_SECRET' in plan.secretsToUpload).toBe(false);
  });

  it('throws a clear error when RESEND_API_KEY is missing or blank', () => {
    expect(() =>
      planProductionSecrets({
        existingSecretNames: [],
        resendApiKey: '   ',
        creatingChapter: false,
      }),
    ).toThrow(/RESEND_API_KEY/);
  });
});

describe('patchBuiltProductionConfig, d1MigrateConfig, deployOfProduction & dnsConflictHint', () => {
  it('patches database_id and validates/normalizes optional MAINTAINER_EMAIL without mutating input config', () => {
    const input = validBuiltProductionConfig();
    const patched = patchBuiltProductionConfig(input, {
      databaseId: realUuid,
      maintainerEmail: `  ${demoMaintainerMixed}  `,
    });

    expect(input.d1_databases?.[0]?.database_id).toBe(placeholderDatabaseId);
    expect(patched.d1_databases?.[0]?.database_id).toBe(realUuid);
    expect(patched.vars?.MAINTAINER_EMAIL).toBe(demoMaintainer);

    const withoutMaintainer = patchBuiltProductionConfig(input, {
      databaseId: realUuid,
      maintainerEmail: '   ',
    });
    expect('MAINTAINER_EMAIL' in (withoutMaintainer.vars ?? {})).toBe(false);

    const badMaintainer = 'not-a-valid-maintainer-address';
    let caught = '';
    try {
      patchBuiltProductionConfig(input, {
        databaseId: realUuid,
        maintainerEmail: badMaintainer,
      });
    } catch (error) {
      caught = error instanceof Error ? error.message : String(error);
    }
    expect(caught).toContain('MAINTAINER_EMAIL');
    expect(caught).toContain('valid email address');
    expect(caught).not.toContain(badMaintainer);
  });

  it.each([
    ['placeholder UUID', validBuiltProductionConfig(), placeholderDatabaseId, /placeholder/],
    ['preview database UUID', validBuiltProductionConfig(), previewDirectory.id, /preview/],
    [
      'wrong account_id',
      { ...validBuiltProductionConfig(), account_id: 'other-account' },
      realUuid,
      /account_id/,
    ],
    [
      'config carrying SEED_TOKEN',
      {
        ...validBuiltProductionConfig(),
        secrets: { required: ['OPERATOR_TOKEN', 'SESSION_SECRET', 'RESEND_API_KEY', 'SEED_TOKEN'] },
      },
      realUuid,
      /SEED_TOKEN/,
    ],
    [
      'config carrying DEMO_CODE',
      {
        ...validBuiltProductionConfig(),
        vars: { ...validBuiltProductionConfig().vars, DEMO_CODE: 'k7mq-x2vd-9hpn' },
      },
      realUuid,
      /DEMO_CODE/,
    ],
    [
      'artifact carrying MAINTAINER_EMAIL even when maintainerEmail option is unset',
      {
        ...validBuiltProductionConfig(),
        vars: { ...validBuiltProductionConfig().vars, MAINTAINER_EMAIL: demoMaintainer },
      },
      realUuid,
      /MAINTAINER_EMAIL/,
    ],
    [
      'artifact with tampered assets.directory',
      {
        ...validBuiltProductionConfig(),
        assets: { ...validBuiltProductionConfig().assets, directory: '../../tmp' },
      },
      realUuid,
      /assets\.directory/,
    ],
    [
      'artifact with extra assets.binding',
      {
        ...validBuiltProductionConfig(),
        assets: { ...validBuiltProductionConfig().assets, binding: 'ASSETS' },
      },
      realUuid,
      /binding/,
    ],
  ])('refuses to patch %s', (_, config, databaseId, pattern) => {
    expect(() => patchBuiltProductionConfig(config, { databaseId })).toThrow(pattern);
  });

  it('refuses an artifact carrying vars.MAINTAINER_EMAIL even when a trusted maintainerEmail is supplied', () => {
    const poisoned = {
      ...validBuiltProductionConfig(),
      vars: { ...validBuiltProductionConfig().vars, MAINTAINER_EMAIL: demoLead },
    };
    expect(() =>
      patchBuiltProductionConfig(poisoned, {
        databaseId: realUuid,
        maintainerEmail: demoMaintainer,
      }),
    ).toThrow(/MAINTAINER_EMAIL/);
  });

  it('builds a D1 migration config with normalized path and refuses placeholder, preview, or wrong account IDs', () => {
    const migrate = d1MigrateConfig({
      databaseId: realUuid,
      migrationsDir: '/repo/apps/worker/migrations/directory',
    });
    expect(migrate).toEqual({
      name: 'nucleate-app-production',
      account_id: productionAccount,
      compatibility_date: '2026-11-19',
      send_metrics: false,
      d1_databases: [
        {
          binding: 'DIRECTORY',
          database_name: productionDirectoryName,
          database_id: realUuid,
          migrations_dir: '/repo/apps/worker/migrations/directory',
        },
      ],
    });
    expect(() =>
      d1MigrateConfig({ databaseId: placeholderDatabaseId, migrationsDir: '/tmp/m' }),
    ).toThrow(/placeholder/);
    expect(() =>
      d1MigrateConfig({
        databaseId: realUuid,
        migrationsDir: '/tmp/m',
        accountId: '00000000000000000000000000000000',
      }),
    ).toThrow(/production account/);
    expect(deployOfProduction('/tmp/secrets.json')).toEqual([
      'deploy',
      '--env',
      'production',
      '--cwd',
      '../web',
      '--secrets-file',
      '/tmp/secrets.json',
    ]);
    expect(
      dnsConflictHint('Error: Custom domain dk.nucleate.app already has an existing DNS record'),
    ).toContain('remove the stale A/AAAA/CNAME record for "dk"');
    expect(dnsConflictHint('Authentication failed')).toBe('');
  });
});

describe('refusalForProductionArtifact & assertNoSymlinksInDirectory', () => {
  it('accepts the exact wrangler.json shape produced by pnpm build:production and honors allowMaintainerEmail', () => {
    // Matches the exact keys and values emitted by `pnpm build:production` (`apps/web/dist/nucleate_app/wrangler.json`).
    const realBuildShape = {
      configPath: '/repo/apps/worker/wrangler.jsonc',
      userConfigPath: '/repo/apps/worker/wrangler.jsonc',
      topLevelName: 'nucleate-app',
      definedEnvironments: ['preview', 'production'],
      targetEnvironment: 'production',
      send_metrics: false,
      account_id: productionAccount,
      compatibility_date: '2026-11-19',
      compatibility_flags: [],
      jsx_factory: 'React.createElement',
      jsx_fragment: 'React.Fragment',
      rules: [{ type: 'ESModule', globs: ['**/*.js', '**/*.mjs'] }],
      name: 'nucleate-app-production',
      main: 'index.js',
      routes: [{ pattern: 'dk.nucleate.app', custom_domain: true }],
      triggers: {},
      assets: {
        not_found_handling: 'single-page-application',
        run_worker_first: ['/api/*', '/mcp', '/oauth/*', '/.well-known/*'],
        directory: '../client',
      },
      workers_dev: false,
      preview_urls: false,
      vars: {
        ENVIRONMENT: 'production',
        APP_ORIGIN: production,
        EMAIL_PROVIDER: 'resend',
        RESEND_FROM: 'Nucleate <noreply@nucleate.app>',
      },
      secrets: { required: ['OPERATOR_TOKEN', 'SESSION_SECRET', 'RESEND_API_KEY'] },
      durable_objects: { bindings: [{ name: 'CHAPTER', class_name: 'ChapterStore' }] },
      exports: { ChapterStore: { type: 'durable-object', storage: 'sqlite' } },
      kv_namespaces: [],
      r2_buckets: [],
      queues: { producers: [], consumers: [] },
      d1_databases: [
        {
          binding: 'DIRECTORY',
          database_name: productionDirectoryName,
          database_id: placeholderDatabaseId,
          migrations_dir: '../../../worker/migrations/directory',
        },
      ],
      upload_source_maps: true,
      python_modules: { exclude: ['**/*.pyc'] },
      dev: {
        ip: 'localhost',
        local_protocol: 'http',
        upstream_protocol: 'http',
        enable_containers: true,
        generate_types: false,
      },
      no_bundle: true,
    };
    expect(refusalToDeployToProduction(realBuildShape)).toBeUndefined();
    expect(refusalForProductionArtifact(realBuildShape)).toBeUndefined();

    const withMaintainer = {
      ...realBuildShape,
      vars: { ...realBuildShape.vars, MAINTAINER_EMAIL: demoMaintainer },
    };
    expect(refusalForProductionArtifact(withMaintainer)).toMatch(/MAINTAINER_EMAIL/);
    expect(
      refusalForProductionArtifact(withMaintainer, { allowMaintainerEmail: true }),
    ).toBeUndefined();
  });

  it.each([
    [
      'tampered assets.directory ("../../tmp")',
      {
        ...validBuiltProductionConfig(),
        assets: { ...validBuiltProductionConfig().assets, directory: '../../tmp' },
      },
      /assets\.directory/,
    ],
    [
      'extra assets.binding',
      {
        ...validBuiltProductionConfig(),
        assets: { ...validBuiltProductionConfig().assets, binding: 'ASSETS' },
      },
      /unexpected keys: binding/,
    ],
    [
      'missing required assets key',
      {
        ...validBuiltProductionConfig(),
        assets: {
          not_found_handling: 'single-page-application',
          run_worker_first: ['/api/*', '/mcp', '/oauth/*', '/.well-known/*'],
        },
      },
      /missing required keys: directory/,
    ],
    [
      'mutated assets.not_found_handling',
      {
        ...validBuiltProductionConfig(),
        assets: { ...validBuiltProductionConfig().assets, not_found_handling: 'none' },
      },
      /not_found_handling/,
    ],
    [
      'mutated assets.run_worker_first',
      {
        ...validBuiltProductionConfig(),
        assets: {
          ...validBuiltProductionConfig().assets,
          run_worker_first: ['/api/*', '/mcp', '/oauth/*'],
        },
      },
      /run_worker_first/,
    ],
    [
      'non-"index.js" main',
      { ...validBuiltProductionConfig(), main: '../evil.js' },
      /main entrypoint/,
    ],
    ['no_bundle: false', { ...validBuiltProductionConfig(), no_bundle: false }, /no_bundle/],
    [
      'tampered rules type',
      {
        ...validBuiltProductionConfig(),
        rules: [{ type: 'CommonJS', globs: ['**/*.js', '**/*.mjs'] }],
      },
      /rules/,
    ],
    [
      'tampered rules globs',
      {
        ...validBuiltProductionConfig(),
        rules: [{ type: 'ESModule', globs: ['**/*.js', '**/*.mjs', '**/*.wasm'] }],
      },
      /rules/,
    ],
    [
      'rules entry with extra key',
      {
        ...validBuiltProductionConfig(),
        rules: [{ type: 'ESModule', globs: ['**/*.js', '**/*.mjs'], fallthrough: true }],
      },
      /rules/,
    ],
    [
      'extra rules entry',
      {
        ...validBuiltProductionConfig(),
        rules: [
          { type: 'ESModule', globs: ['**/*.js', '**/*.mjs'] },
          { type: 'Text', globs: ['**/*.txt'] },
        ],
      },
      /rules/,
    ],
    [
      'missing routes[0].custom_domain',
      { ...validBuiltProductionConfig(), routes: [{ pattern: 'dk.nucleate.app' }] },
      /routes/,
    ],
    [
      'routes[0].custom_domain: false',
      {
        ...validBuiltProductionConfig(),
        routes: [{ pattern: 'dk.nucleate.app', custom_domain: false }],
      },
      /routes/,
    ],
    [
      'routes[0] with extra key',
      {
        ...validBuiltProductionConfig(),
        routes: [{ pattern: 'dk.nucleate.app', custom_domain: true, zone_name: 'example.com' }],
      },
      /routes/,
    ],
    [
      'artifact-injected vars.MAINTAINER_EMAIL',
      {
        ...validBuiltProductionConfig(),
        vars: { ...validBuiltProductionConfig().vars, MAINTAINER_EMAIL: demoMaintainer },
      },
      /MAINTAINER_EMAIL/,
    ],
    [
      'extra unknown vars key',
      {
        ...validBuiltProductionConfig(),
        vars: { ...validBuiltProductionConfig().vars, UNEXPECTED_VAR: 'injected' },
      },
      /UNEXPECTED_VAR/,
    ],
  ])('refuses %s', (_, config, pattern) => {
    expect(refusalForProductionArtifact(config)).toMatch(pattern);
  });

  it('allows a clean directory tree and refuses file, directory, dangling, and root symlinks', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'nucleate-symlink-test-'));
    try {
      const distDir = join(tempRoot, 'dist');
      const clientDir = join(distDir, 'client', 'assets');
      const workerDir = join(distDir, 'nucleate_app');
      mkdirSync(clientDir, { recursive: true });
      mkdirSync(workerDir, { recursive: true });
      const outsideFile = join(tempRoot, 'outside.txt');
      writeFileSync(outsideFile, 'outside', 'utf8');
      writeFileSync(join(clientDir, 'app.js'), 'export {};\n', 'utf8');
      writeFileSync(join(workerDir, 'index.js'), 'export default {};\n', 'utf8');

      expect(() => {
        assertNoSymlinksInDirectory(distDir);
        assertNoSymlinksInDirectory(`${distDir}/`);
      }).not.toThrow();

      const fileLink = join(clientDir, 'leaked.txt');
      symlinkSync(outsideFile, fileLink);
      expect(() => {
        assertNoSymlinksInDirectory(distDir);
      }).toThrow(/client\/assets\/leaked\.txt.*symbolic link/);
      rmSync(fileLink);

      const outsideDir = join(tempRoot, 'outside-dir');
      mkdirSync(outsideDir);
      const dirLink = join(workerDir, 'escape');
      symlinkSync(outsideDir, dirLink);
      expect(() => {
        assertNoSymlinksInDirectory(distDir);
      }).toThrow(/nucleate_app\/escape.*symbolic link/);
      rmSync(dirLink);

      const brokenLink = join(distDir, 'dangling');
      symlinkSync(join(tempRoot, 'does-not-exist'), brokenLink);
      expect(() => {
        assertNoSymlinksInDirectory(distDir);
      }).toThrow(/dangling.*symbolic link/);
      rmSync(brokenLink);

      const rootLink = join(tempRoot, 'dist-link');
      symlinkSync(distDir, rootLink);
      expect(() => {
        assertNoSymlinksInDirectory(rootLink);
      }).toThrow(/not a regular directory/);
      expect(() => {
        assertNoSymlinksInDirectory(`${rootLink}/`);
      }).toThrow(/not a regular directory/);
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});

describe('parseOptionalChapterRequest', () => {
  it('returns undefined when all three chapter inputs are blank, ignoring FIRST_LEAD_EMAIL', () => {
    expect(parseOptionalChapterRequest({})).toBeUndefined();
    expect(
      parseOptionalChapterRequest({
        CHAPTER_NAME: '  ',
        CHAPTER_SLUG: '',
        CHAPTER_COUNTRY: '\t',
        FIRST_LEAD_EMAIL: demoLead,
      }),
    ).toBeUndefined();
  });

  it('throws naming missing inputs when chapter inputs are partially filled', () => {
    expect(() =>
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nucleate Nordic',
        CHAPTER_SLUG: 'nordic',
        FIRST_LEAD_EMAIL: demoLead,
      }),
    ).toThrow(/missing chapter_country/);

    expect(() =>
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nucleate Nordic',
      }),
    ).toThrow(/missing chapter_slug, chapter_country/);
  });

  it('requires FIRST_LEAD_EMAIL secret when all three chapter inputs are set', () => {
    expect(() =>
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nucleate Nordic',
        CHAPTER_SLUG: 'nordic',
        CHAPTER_COUNTRY: 'DK',
        FIRST_LEAD_EMAIL: '   ',
      }),
    ).toThrow(/FIRST_LEAD_EMAIL.*Settings -> Environments -> production/);
  });

  it('validates and normalizes a complete chapter request using FIRST_LEAD_EMAIL', () => {
    expect(
      parseOptionalChapterRequest({
        CHAPTER_NAME: ' Nucleate Nordic ',
        CHAPTER_SLUG: ' nordic ',
        CHAPTER_COUNTRY: ' dk ',
        FIRST_LEAD_EMAIL: ` ${demoLeadMixed} `,
      }),
    ).toEqual({
      name: 'Nucleate Nordic',
      slug: 'nordic',
      country: 'DK',
      leadEmail: demoLead,
    });
  });

  it('rejects invalid chapter fields without echoing FIRST_LEAD_EMAIL', () => {
    expect(() =>
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nordic',
        CHAPTER_SLUG: 'Bad_Slug',
        CHAPTER_COUNTRY: 'DK',
        FIRST_LEAD_EMAIL: demoLead,
      }),
    ).toThrow(/Chapter slug/);

    expect(() =>
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nordic',
        CHAPTER_SLUG: 'api',
        CHAPTER_COUNTRY: 'DK',
        FIRST_LEAD_EMAIL: demoLead,
      }),
    ).toThrow(/reserved/);

    expect(() =>
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nordic',
        CHAPTER_SLUG: 'nordic',
        CHAPTER_COUNTRY: 'ZZ',
        FIRST_LEAD_EMAIL: demoLead,
      }),
    ).toThrow(/ISO 3166-1/);

    const badEmail = 'not-an-email-address';
    let caught = '';
    try {
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nordic',
        CHAPTER_SLUG: 'nordic',
        CHAPTER_COUNTRY: 'DK',
        FIRST_LEAD_EMAIL: badEmail,
      });
    } catch (error) {
      caught = error instanceof Error ? error.message : String(error);
    }
    expect(caught).toContain('valid email address');
    expect(caught).not.toContain(badEmail);
  });
});

describe('verifyProductionLive', () => {
  it('waits until health returns 200 nucleate.app, then checks demo 404 and indexable root', async () => {
    let healthTries = 0;
    let clock = 0;
    /** @type {typeof fetch} */
    const mockFetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === `${production}/api/health`) {
        healthTries += 1;
        if (healthTries === 1) return Promise.reject(new Error('TLS handshake pending'));
        if (healthTries === 2) return Promise.resolve(new Response('starting', { status: 525 }));
        return Promise.resolve(jsonResponse({ app: 'nucleate.app' }, 200));
      }
      if (url === `${production}/api/demo/people`) {
        return Promise.resolve(new Response('Not Found', { status: 404 }));
      }
      if (url === `${production}/`) {
        return Promise.resolve(new Response('<!doctype html>', { status: 200 }));
      }
      return Promise.reject(new Error(`Unexpected URL ${url}`));
    };

    await verifyProductionLive({
      fetch: mockFetch,
      origin: production,
      timeoutMs: 10_000,
      intervalMs: 1000,
      wait: (ms) => {
        clock += ms;
        return Promise.resolve();
      },
      now: () => clock,
    });
    expect(healthTries).toBe(3);
  });

  it('retries transient 500 and network errors on /api/demo/people before succeeding with 404', async () => {
    let demoTries = 0;
    let clock = 0;
    let waitCalls = 0;
    /** @type {typeof fetch} */
    const mockFetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === `${production}/api/health`) {
        return Promise.resolve(jsonResponse({ app: 'nucleate.app' }, 200));
      }
      if (url === `${production}/api/demo/people`) {
        demoTries += 1;
        if (demoTries === 1) return Promise.resolve(new Response('cold edge', { status: 500 }));
        if (demoTries === 2) return Promise.reject(new Error('edge reset'));
        return Promise.resolve(new Response('Not Found', { status: 404 }));
      }
      if (url === `${production}/`) {
        return Promise.resolve(new Response('<!doctype html>', { status: 200 }));
      }
      return Promise.reject(new Error(`Unexpected URL ${url}`));
    };

    await verifyProductionLive({
      fetch: mockFetch,
      origin: production,
      timeoutMs: 10_000,
      intervalMs: 1000,
      wait: (ms) => {
        waitCalls += 1;
        clock += ms;
        return Promise.resolve();
      },
      now: () => clock,
    });
    expect(demoTries).toBe(3);
    expect(waitCalls).toBe(2);
  });

  it.each([200, 401])(
    'fails immediately without waiting or retrying if /api/demo/people responds with %i',
    async (leakedStatus) => {
      let demoTries = 0;
      let waitCalls = 0;
      /** @type {typeof fetch} */
      const mockFetch = (input) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url === `${production}/api/health`) {
          return Promise.resolve(jsonResponse({ app: 'nucleate.app' }, 200));
        }
        if (url === `${production}/api/demo/people`) {
          demoTries += 1;
          return Promise.resolve(new Response('leaked', { status: leakedStatus }));
        }
        return Promise.resolve(new Response('ok', { status: 200 }));
      };

      await expect(
        verifyProductionLive({
          fetch: mockFetch,
          origin: production,
          timeoutMs: 10_000,
          intervalMs: 1000,
          wait: () => {
            waitCalls += 1;
            return Promise.resolve();
          },
          now: () => 0,
        }),
      ).rejects.toThrow(new RegExp(`demo guard failed.*${leakedStatus}.*expected 404`));
      expect(demoTries).toBe(1);
      expect(waitCalls).toBe(0);
    },
  );

  it('retries transient 503 and network errors on / before succeeding with 200', async () => {
    let homeTries = 0;
    let clock = 0;
    let waitCalls = 0;
    /** @type {typeof fetch} */
    const mockFetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === `${production}/api/health`) {
        return Promise.resolve(jsonResponse({ app: 'nucleate.app' }, 200));
      }
      if (url === `${production}/api/demo/people`) {
        return Promise.resolve(new Response('Not Found', { status: 404 }));
      }
      if (url === `${production}/`) {
        homeTries += 1;
        if (homeTries === 1) return Promise.resolve(new Response('warming', { status: 503 }));
        if (homeTries === 2) return Promise.reject(new Error('edge timeout'));
        return Promise.resolve(new Response('<!doctype html>', { status: 200 }));
      }
      return Promise.reject(new Error(`Unexpected URL ${url}`));
    };

    await verifyProductionLive({
      fetch: mockFetch,
      origin: production,
      timeoutMs: 10_000,
      intervalMs: 1000,
      wait: (ms) => {
        waitCalls += 1;
        clock += ms;
        return Promise.resolve();
      },
      now: () => clock,
    });
    expect(homeTries).toBe(3);
    expect(waitCalls).toBe(2);
  });

  it('fails immediately on X-Robots-Tag noindex without retrying, and fails once deadline expires on persistent 5xx', async () => {
    let homeTries = 0;
    let waitCalls = 0;
    /** @type {typeof fetch} */
    const noindexFetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === `${production}/api/health`) {
        return Promise.resolve(jsonResponse({ app: 'nucleate.app' }, 200));
      }
      if (url === `${production}/api/demo/people`) {
        return Promise.resolve(new Response('', { status: 404 }));
      }
      homeTries += 1;
      return Promise.resolve(
        new Response('<html></html>', { status: 200, headers: { 'X-Robots-Tag': 'noindex' } }),
      );
    };

    await expect(
      verifyProductionLive({
        fetch: noindexFetch,
        origin: production,
        timeoutMs: 10_000,
        intervalMs: 1000,
        wait: () => {
          waitCalls += 1;
          return Promise.resolve();
        },
        now: () => 0,
      }),
    ).rejects.toThrow(/noindex/);
    expect(homeTries).toBe(1);
    expect(waitCalls).toBe(0);

    let healthClock = 0;
    await expect(
      verifyProductionLive({
        fetch: () => Promise.resolve(new Response('', { status: 503 })),
        origin: production,
        timeoutMs: 2000,
        intervalMs: 1000,
        wait: (ms) => {
          healthClock += ms;
          return Promise.resolve();
        },
        now: () => healthClock,
      }),
    ).rejects.toThrow(/did not return 200/);

    let demoClock = 0;
    await expect(
      verifyProductionLive({
        fetch: (input) => {
          const url =
            typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
          if (url === `${production}/api/health`) {
            return Promise.resolve(jsonResponse({ app: 'nucleate.app' }, 200));
          }
          return Promise.resolve(new Response('still 500', { status: 500 }));
        },
        origin: production,
        timeoutMs: 2000,
        intervalMs: 1000,
        wait: (ms) => {
          demoClock += ms;
          return Promise.resolve();
        },
        now: () => demoClock,
      }),
    ).rejects.toThrow(/demo guard failed.*500.*expected 404/);

    let homeClock = 0;
    await expect(
      verifyProductionLive({
        fetch: (input) => {
          const url =
            typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
          if (url === `${production}/api/health`) {
            return Promise.resolve(jsonResponse({ app: 'nucleate.app' }, 200));
          }
          if (url === `${production}/api/demo/people`) {
            return Promise.resolve(new Response('', { status: 404 }));
          }
          return Promise.resolve(new Response('still 503', { status: 503 }));
        },
        origin: production,
        timeoutMs: 2000,
        intervalMs: 1000,
        wait: (ms) => {
          homeClock += ms;
          return Promise.resolve();
        },
        now: () => homeClock,
      }),
    ).rejects.toThrow(/root check failed.*503.*expected 200/);
  });
});

describe('provisionChapterIfRequested & formatStepSummary', () => {
  const chapter = {
    name: 'Nordic Chapter',
    slug: 'nordic',
    country: 'DK',
    leadEmail: demoLead,
  };
  const operatorToken = 'c'.repeat(64);

  it('skips without calling fetch when no chapter was requested', async () => {
    let called = false;
    const result = await provisionChapterIfRequested({
      fetch: () => {
        called = true;
        return Promise.resolve(new Response('', { status: 201 }));
      },
      origin: production,
      operatorToken: undefined,
      chapter: undefined,
      say: () => undefined,
    });
    expect(result).toEqual({ status: 'skipped' });
    expect(called).toBe(false);
  });

  it('creates a chapter matching the real Worker schema with no Origin header, retrying transient 502/401, and prints zero PII/secrets', async () => {
    let attempts = 0;
    let clock = 0;
    /** @type {string[]} */
    const output = [];
    /** @type {unknown} */
    let capturedBody;
    /** @type {Record<string, string> | undefined} */
    let capturedHeaders;
    /** @type {RequestRedirect | undefined} */
    let capturedRedirect;

    /** @type {typeof fetch} */
    const mockFetch = (_input, init) => {
      attempts += 1;
      capturedHeaders = /** @type {Record<string, string>} */ (init?.headers);
      capturedRedirect = init?.redirect;
      capturedBody = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
      if (attempts === 1) return Promise.resolve(new Response('', { status: 502 }));
      if (attempts === 2) return Promise.resolve(new Response('', { status: 401 }));
      return Promise.resolve(new Response(null, { status: 201 }));
    };

    const outcome = await provisionChapterIfRequested({
      fetch: mockFetch,
      origin: production,
      operatorToken,
      chapter,
      say: (line) => output.push(line),
      retryMs: 10_000,
      intervalMs: 1000,
      wait: (ms) => {
        clock += ms;
        return Promise.resolve();
      },
      now: () => clock,
    });

    expect(outcome).toEqual({ status: 'created' });
    expect(attempts).toBe(3);
    expect(capturedRedirect).toBe('error');
    expect(capturedHeaders?.Authorization).toBe(`Bearer ${operatorToken}`);
    expect(capturedHeaders?.Origin).toBeUndefined();
    // Wire payload must parse cleanly through the real Worker schema.
    const parsed = chapterStartSchema(homeCurrencyOf).parse(capturedBody);
    expect(parsed).toEqual({
      name: 'Nordic Chapter',
      slug: 'nordic',
      currency: 'DKK',
      lead: demoLead,
    });
    expect(output).toEqual([
      `Chapter "Nordic Chapter" (nordic) created at ${production} and first lead invitation sent.`,
    ]);
    expect(output.join('\n')).not.toContain(demoLead);
    expect(output.join('\n')).not.toContain(operatorToken);
  });

  it('treats HTTP 409 as an idempotent skip', async () => {
    /** @type {string[]} */
    const output = [];
    const outcome = await provisionChapterIfRequested({
      fetch: () => Promise.resolve(jsonResponse({ refused: 'taken' }, 409)),
      origin: production,
      operatorToken,
      chapter,
      say: (line) => output.push(line),
    });

    expect(outcome).toEqual({ status: 'exists' });
    expect(output).toEqual([
      `Chapter "nordic" already exists at ${production} — skipped chapter creation.`,
    ]);
  });

  it('throws a redacted error on non-retryable failures and never prints secrets or any casing of lead email', async () => {
    let caught = '';
    try {
      await provisionChapterIfRequested({
        fetch: () =>
          Promise.reject(
            new Error(
              `Rejected token ${operatorToken} for ${demoLead}, ${demoLeadMixed}, and ${demoLead.toUpperCase()}`,
            ),
          ),
        origin: production,
        operatorToken,
        chapter,
        rawLeadEmail: demoLeadMixed,
        say: () => undefined,
        retryMs: 0,
      });
    } catch (error) {
      caught = error instanceof Error ? error.message : String(error);
    }
    expect(caught).toContain('[OPERATOR_TOKEN]');
    expect(caught).toContain('[FIRST_LEAD_EMAIL]');
    expect(caught).not.toContain(operatorToken);
    expect(caught).not.toContain(demoLead);
    expect(caught).not.toContain(demoLeadMixed);
    expect(caught).not.toContain(demoLead.toUpperCase());
  });

  it('formats a non-secret GitHub step summary for deploy-only and chapter runs', () => {
    const createdSummary = formatStepSummary({
      origin: production,
      databaseId: realUuid,
      databaseCreated: true,
      preservedSessionSecret: false,
      chapter,
      chapterOutcome: 'created',
    });
    expect(createdSummary).toContain(production);
    expect(createdSummary).toContain(realUuid);
    expect(createdSummary).toContain('created in EU');
    expect(createdSummary).toContain('generated on first deploy');
    expect(createdSummary).toContain(
      'Created **Nordic Chapter** at https://dk.nucleate.app/nordic',
    );
    expect(createdSummary).not.toContain(demoLead);

    const deployOnlySummary = formatStepSummary({
      origin: production,
      databaseId: realUuid,
      databaseCreated: false,
      preservedSessionSecret: true,
      chapter: undefined,
      chapterOutcome: 'skipped',
    });
    expect(deployOnlySummary).toContain('reused existing');
    expect(deployOnlySummary).toContain('preserved existing sessions');
    expect(deployOnlySummary).toContain('Not requested (deploy only)');
  });
});
