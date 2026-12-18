import { describe, expect, it } from 'vitest';
import { chapterStartSchema } from '../../packages/shared/src/chapter.ts';
import { homeCurrencyOf } from '../../packages/shared/src/home-currency.ts';
import { resultOf } from './cloudflare.mjs';
import { withoutValues } from './demo-code.mjs';
import {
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
  provisionChapterIfRequested,
  readExistingSecretNames,
  verifyProductionLive,
} from './production-deploy.mjs';
import { account, previewDirectory, production } from './published.mjs';

const realUuid = '11111111-2222-4333-8444-555555555555';
const demoLead = 'lead@example-chapter.org';
const demoMaintainer = 'maintainer@example-chapter.org';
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
  account_id: account,
  targetEnvironment: 'production',
  vars: {
    ENVIRONMENT: 'production',
    APP_ORIGIN: production,
    EMAIL_PROVIDER: 'resend',
    RESEND_FROM: 'Nucleate <noreply@nucleate.app>',
  },
  routes: [{ pattern: 'dk.nucleate.app' }],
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

describe('ensureProductionDirectory', () => {
  it('reuses an existing EU D1 database matched strictly by exact name', async () => {
    /** @type {string[]} */
    const calls = [];
    const cloudflare = (/** @type {string} */ path) => {
      calls.push(path);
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
    expect(calls).toEqual([`/d1/database?name=${encodeURIComponent(productionDirectoryName)}`]);
  });

  it('creates an EU D1 database with weur hint when no exact match exists', async () => {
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
            result: { name: productionDirectoryName, uuid: realUuid },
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
          primary_location_hint: 'weur',
        }),
      },
    ]);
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

  it('generates SESSION_SECRET and OPERATOR_TOKEN on first deploy', () => {
    let counter = 0;
    const generateSecret = () => `${String(++counter).padStart(2, '0')}${'a'.repeat(62)}`;

    const plan = planProductionSecrets({
      existingSecretNames: [],
      resendApiKey: fakeResendKey,
      creatingChapter: false,
      generateSecret,
      cloudflareApiToken: fakeCloudflareToken,
      maintainerEmail: demoMaintainer,
      chapterLeadEmail: demoLead,
    });

    expect(plan.preservedSessionSecret).toBe(false);
    expect(plan.secretsToUpload).toEqual({
      RESEND_API_KEY: fakeResendKey,
      SESSION_SECRET: `01${'a'.repeat(62)}`,
      OPERATOR_TOKEN: `02${'a'.repeat(62)}`,
    });
    expect(plan.operatorToken).toBe(`02${'a'.repeat(62)}`);
    // Every secret and email is covered by the redaction map.
    const rawLog = [
      fakeCloudflareToken,
      fakeResendKey,
      plan.secretsToUpload.SESSION_SECRET,
      plan.secretsToUpload.OPERATOR_TOKEN,
      demoLead,
      demoMaintainer,
    ].join(' | ');
    const redacted = withoutValues(rawLog, plan.unread);
    for (const sensitive of [
      fakeCloudflareToken,
      fakeResendKey,
      `01${'a'.repeat(62)}`,
      `02${'a'.repeat(62)}`,
      demoLead,
      demoMaintainer,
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
  it('patches database_id and optional MAINTAINER_EMAIL without mutating input config', () => {
    const input = validBuiltProductionConfig();
    const patched = patchBuiltProductionConfig(input, {
      databaseId: realUuid,
      maintainerEmail: `  ${demoMaintainer}  `,
    });

    expect(input.d1_databases?.[0]?.database_id).toBe(placeholderDatabaseId);
    expect(patched.d1_databases?.[0]?.database_id).toBe(realUuid);
    expect(patched.vars?.MAINTAINER_EMAIL).toBe(demoMaintainer);

    const withoutMaintainer = patchBuiltProductionConfig(input, {
      databaseId: realUuid,
      maintainerEmail: '   ',
    });
    expect('MAINTAINER_EMAIL' in (withoutMaintainer.vars ?? {})).toBe(false);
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
  ])('refuses to patch %s', (_, config, databaseId, pattern) => {
    expect(() => patchBuiltProductionConfig(config, { databaseId })).toThrow(pattern);
  });

  it('builds a D1 migration config with normalized path and refuses placeholder or preview IDs', () => {
    const migrate = d1MigrateConfig({
      databaseId: realUuid,
      migrationsDir: '/repo/apps/worker/migrations/directory',
    });
    expect(migrate).toEqual({
      name: 'nucleate-app-production',
      account_id: account,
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

describe('parseOptionalChapterRequest', () => {
  it('returns undefined when all four inputs are blank', () => {
    expect(parseOptionalChapterRequest({})).toBeUndefined();
    expect(
      parseOptionalChapterRequest({
        CHAPTER_NAME: '  ',
        CHAPTER_SLUG: '',
        CHAPTER_COUNTRY: '\t',
        CHAPTER_LEAD_EMAIL: '',
      }),
    ).toBeUndefined();
  });

  it('throws naming missing inputs when chapter inputs are partially filled', () => {
    expect(() =>
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nucleate Nordic',
        CHAPTER_SLUG: 'nordic',
      }),
    ).toThrow(/missing chapter_country, lead_email/);
  });

  it('validates and normalizes a complete chapter request', () => {
    expect(
      parseOptionalChapterRequest({
        CHAPTER_NAME: ' Nucleate Nordic ',
        CHAPTER_SLUG: ' nordic ',
        CHAPTER_COUNTRY: ' dk ',
        CHAPTER_LEAD_EMAIL: ` ${demoLead.toUpperCase()} `,
      }),
    ).toEqual({
      name: 'Nucleate Nordic',
      slug: 'nordic',
      country: 'DK',
      leadEmail: demoLead,
    });
  });

  it('rejects invalid chapter fields without echoing the lead email', () => {
    expect(() =>
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nordic',
        CHAPTER_SLUG: 'Bad_Slug',
        CHAPTER_COUNTRY: 'DK',
        CHAPTER_LEAD_EMAIL: demoLead,
      }),
    ).toThrow(/Chapter slug/);

    expect(() =>
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nordic',
        CHAPTER_SLUG: 'api',
        CHAPTER_COUNTRY: 'DK',
        CHAPTER_LEAD_EMAIL: demoLead,
      }),
    ).toThrow(/reserved/);

    expect(() =>
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nordic',
        CHAPTER_SLUG: 'nordic',
        CHAPTER_COUNTRY: 'ZZ',
        CHAPTER_LEAD_EMAIL: demoLead,
      }),
    ).toThrow(/ISO 3166-1/);

    const badEmail = 'not-an-email-address';
    let caught = '';
    try {
      parseOptionalChapterRequest({
        CHAPTER_NAME: 'Nordic',
        CHAPTER_SLUG: 'nordic',
        CHAPTER_COUNTRY: 'DK',
        CHAPTER_LEAD_EMAIL: badEmail,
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

  it('fails if /api/demo/people ever responds with anything other than 404', async () => {
    /** @type {typeof fetch} */
    const mockFetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === `${production}/api/health`) {
        return Promise.resolve(jsonResponse({ app: 'nucleate.app' }, 200));
      }
      if (url === `${production}/api/demo/people`) {
        return Promise.resolve(new Response('Unauthorized', { status: 401 }));
      }
      return Promise.resolve(new Response('ok', { status: 200 }));
    };

    await expect(
      verifyProductionLive({ fetch: mockFetch, origin: production, timeoutMs: 1000 }),
    ).rejects.toThrow(/demo guard failed.*401.*expected 404/);
  });

  it('fails if / carries X-Robots-Tag noindex or health times out', async () => {
    /** @type {typeof fetch} */
    const noindexFetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === `${production}/api/health`) {
        return Promise.resolve(jsonResponse({ app: 'nucleate.app' }, 200));
      }
      if (url === `${production}/api/demo/people`) {
        return Promise.resolve(new Response('', { status: 404 }));
      }
      return Promise.resolve(
        new Response('<html></html>', { status: 200, headers: { 'X-Robots-Tag': 'noindex' } }),
      );
    };

    await expect(
      verifyProductionLive({ fetch: noindexFetch, origin: production, timeoutMs: 1000 }),
    ).rejects.toThrow(/noindex/);

    let clock = 0;
    await expect(
      verifyProductionLive({
        fetch: () => Promise.resolve(new Response('', { status: 503 })),
        origin: production,
        timeoutMs: 2000,
        intervalMs: 1000,
        wait: (ms) => {
          clock += ms;
          return Promise.resolve();
        },
        now: () => clock,
      }),
    ).rejects.toThrow(/did not return 200/);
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

  it('throws a redacted error on non-retryable failures and never prints secrets or email', async () => {
    let caught = '';
    try {
      await provisionChapterIfRequested({
        fetch: () => Promise.reject(new Error(`Rejected token ${operatorToken} for ${demoLead}`)),
        origin: production,
        operatorToken,
        chapter,
        say: () => undefined,
        retryMs: 0,
      });
    } catch (error) {
      caught = error instanceof Error ? error.message : String(error);
    }
    expect(caught).toContain('[OPERATOR_TOKEN]');
    expect(caught).toContain('[CHAPTER_LEAD_EMAIL]');
    expect(caught).not.toContain(operatorToken);
    expect(caught).not.toContain(demoLead);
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
