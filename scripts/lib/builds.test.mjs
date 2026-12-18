import { expect, test } from 'vitest';
import {
  refusalToDeployToPreview,
  refusalToDeployToProduction,
  surroundingsOfABuild,
} from './builds.mjs';

/**
 * What a build for the preview writes down about itself, cut to what says where it would go and
 * what it could reach, with two of the many things Wrangler writes into every build.
 */
const forPreview = {
  name: 'nucleate-app-preview',
  account_id: 'e38e3f368f8ecc7f86e754703d5d1c44',
  targetEnvironment: 'preview',
  compatibility_date: '2026-11-19',
  vars: { ENVIRONMENT: 'preview' },
  routes: [{ pattern: 'demo.nucleate.app', custom_domain: true }],
  workers_dev: false,
  preview_urls: false,
  secrets: { required: ['SEED_TOKEN'] },
  d1_databases: [
    {
      binding: 'DIRECTORY',
      database_name: 'nucleate-directory-preview',
      database_id: '463e3982-7113-42c7-93f9-f8ea9338654f',
      migrations_dir: '../../../worker/migrations/directory',
    },
  ],
  durable_objects: { bindings: [{ name: 'CHAPTER', class_name: 'ChapterStore' }] },
  exports: { ChapterStore: { type: 'durable-object', storage: 'sqlite' } },
  // Kinds of binding the preview has none of, as Wrangler writes them: empty.
  kv_namespaces: [],
  r2_buckets: [],
  queues: { producers: [], consumers: [] },
};
/** @type {import('./builds.mjs').BuiltConfig} */
const forNoEnvironment = { ...forPreview };
delete forNoEnvironment.targetEnvironment;
/** @type {import('./builds.mjs').BuiltConfig} */
const withoutPreviewUrls = { ...forPreview };
delete withoutPreviewUrls.preview_urls;
/** @type {import('./builds.mjs').BuiltConfig} */
const withoutExports = { ...forPreview };
delete withoutExports.exports;
const [directory] = forPreview.d1_databases;

test('a build for the preview may be deployed to the preview', () => {
  expect(refusalToDeployToPreview(forPreview)).toBeUndefined();
});

test.each([
  ['made for no named environment', forNoEnvironment, 'built for no named environment'],
  ['made for production', { ...forPreview, targetEnvironment: 'production' }, '"production"'],
  ['that calls itself local', { ...forPreview, vars: { ENVIRONMENT: 'local' } }, '"local"'],
  ['that says no environment', { ...forPreview, vars: {} }, 'undefined'],
  [
    'whose configuration holds the demo door’s code',
    { ...forPreview, vars: { ...forPreview.vars, DEMO_CODE: 'k7mq-x2vd-9hpn' } },
    'DEMO_CODE, which must be in no file',
  ],
  ['with another Worker’s name', { ...forPreview, name: 'nucleate-app' }, '"nucleate-app"'],
  ['for another account', { ...forPreview, account_id: 'local-only-never-deployed' }, 'account'],
  ['with no address', { ...forPreview, routes: [] }, 'no address of its own'],
  [
    'with a second address',
    { ...forPreview, routes: [...forPreview.routes, { pattern: 'nucleate.app' }] },
    'demo.nucleate.app, nucleate.app',
  ],
  // Where the preview was until 24 November 2026 (answer A25). That address is kept for the
  // pilot's real members, so a build that names it, alone or beside the preview's own, stays here.
  [
    'for the address the preview had before',
    { ...forPreview, routes: [{ pattern: 'dk.nucleate.app', custom_domain: true }] },
    'it would answer at dk.nucleate.app, not at demo.nucleate.app alone',
  ],
  [
    'that keeps the address the preview had before beside its own',
    {
      ...forPreview,
      routes: [...forPreview.routes, { pattern: 'dk.nucleate.app', custom_domain: true }],
    },
    'it would answer at demo.nucleate.app, dk.nucleate.app, not at demo.nucleate.app alone',
  ],
  ['with a workers.dev address', { ...forPreview, workers_dev: true }, 'workers.dev'],
  [
    'with a database that is not the preview’s own',
    { ...forPreview, d1_databases: [{ ...directory, database_name: 'nucleate-directory' }] },
    '"nucleate-directory" is not the preview’s own',
  ],
  [
    // Wrangler binds a database by its id: the name is only what a person reads.
    'whose database has the preview’s name and another database’s id',
    {
      ...forPreview,
      d1_databases: [{ ...directory, database_id: '00000000-0000-4000-8000-000000000000' }],
    },
    'has the id "00000000-0000-4000-8000-000000000000", which is not the preview’s own',
  ],
  [
    'with a second database',
    {
      ...forPreview,
      d1_databases: [...forPreview.d1_databases, { ...directory, binding: 'OTHER' }],
    },
    'it binds 2 databases, not the preview’s one directory',
  ],
  ['with no database', { ...forPreview, d1_databases: [] }, 'it binds 0 databases'],
  [
    'whose chapter stores are another Worker’s',
    {
      ...forPreview,
      durable_objects: {
        bindings: [{ name: 'CHAPTER', class_name: 'ChapterStore', script_name: 'nucleate-app' }],
      },
    },
    'its chapter stores are not the preview’s own',
  ],
  // Wrangler's own schema (4.164.0, config-schema.json): `preview_urls` is whether each version of
  // the Worker is served at an address of its own at workers.dev. Cloudflare's documentation: left
  // out, Wrangler keeps whatever the Worker has. So only `false` says that there is none.
  [
    'that gives each version an address of its own',
    { ...forPreview, preview_urls: true },
    'it does not switch off an address for each version (preview_urls is true, not false): it must answer at demo.nucleate.app alone',
  ],
  [
    'that does not say whether each version gets an address',
    withoutPreviewUrls,
    'it does not switch off an address for each version (preview_urls is undefined, not false)',
  ],
  // The same schema lets an entry of `exports` hand a store to another Worker of the account, or
  // take one from it, and delete or rename one.
  [
    'that hands its chapter stores to another Worker',
    {
      ...forPreview,
      exports: {
        ChapterStore: {
          type: 'durable-object',
          state: 'transferred',
          transferred_to: 'nucleate-app',
        },
      },
    },
    'its exports are not the preview’s one chapter store: {"ChapterStore":{"type":"durable-object","state":"transferred","transferred_to":"nucleate-app"}}',
  ],
  [
    'that takes over the stores of another Worker',
    {
      ...forPreview,
      exports: {
        ...forPreview.exports,
        LinkStore: {
          type: 'durable-object',
          state: 'expecting-transfer',
          storage: 'sqlite',
          transfer_from: 'link-hub',
        },
      },
    },
    'its exports are not the preview’s one chapter store',
  ],
  [
    'that deletes its chapter stores',
    { ...forPreview, exports: { ChapterStore: { type: 'durable-object', state: 'deleted' } } },
    'its exports are not the preview’s one chapter store',
  ],
  [
    'that exports a second thing',
    { ...forPreview, exports: { ...forPreview.exports, Door: { type: 'worker' } } },
    'its exports are not the preview’s one chapter store',
  ],
  [
    'that exports nothing',
    withoutExports,
    'its exports are not the preview’s one chapter store: {}',
  ],
  [
    'with a bucket',
    { ...forPreview, r2_buckets: [{ binding: 'FILES', bucket_name: 'somebody-elses' }] },
    'it has "r2_buckets"',
  ],
  [
    'with a queue',
    { ...forPreview, queues: { producers: [{ binding: 'JOBS', queue: 'jobs' }], consumers: [] } },
    'it has "queues"',
  ],
  [
    'bound to another Worker',
    { ...forPreview, services: [{ binding: 'HUB', service: 'link-hub' }] },
    'it has "services"',
  ],
  [
    'with a kind of binding that did not exist when this was written',
    { ...forPreview, something_new: [{ binding: 'X' }] },
    'it has "something_new", which a build for the preview is not known to have',
  ],
])('a build %s is refused', (_, config, why) => {
  expect(refusalToDeployToPreview(config)).toContain(why);
});

test('a build is told the environment it is for, whatever the shell names, and never the Cloudflare token', () => {
  const shell = { PATH: '/usr/bin', CLOUDFLARE_ENV: 'production', CLOUDFLARE_API_TOKEN: 'a-token' };

  expect(surroundingsOfABuild(shell, 'preview')).toEqual({
    PATH: '/usr/bin',
    CLOUDFLARE_ENV: 'preview',
  });
  expect(surroundingsOfABuild(shell)).toEqual({ PATH: '/usr/bin' });
  // The shell itself is left as it was: the deploy that follows a build still needs its token.
  expect(shell.CLOUDFLARE_API_TOKEN).toBe('a-token');
});

const forProduction = {
  name: 'nucleate-app-production',
  account_id: 'e38e3f368f8ecc7f86e754703d5d1c44',
  targetEnvironment: 'production',
  vars: {
    ENVIRONMENT: 'production',
    APP_ORIGIN: 'https://dk.nucleate.app',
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
      database_name: 'nucleate-directory-production',
      database_id: '00000000-0000-0000-0000-000000000000',
    },
  ],
  durable_objects: { bindings: [{ name: 'CHAPTER', class_name: 'ChapterStore' }] },
  exports: { ChapterStore: { type: 'durable-object', storage: 'sqlite' } },
};

test('a production build with valid Resend vars, required secrets, and isolated DB is accepted', () => {
  expect(refusalToDeployToProduction(forProduction)).toBeUndefined();
});

test.each([
  [
    'missing RESEND_FROM',
    { ...forProduction, vars: { ...forProduction.vars, RESEND_FROM: '' } },
    'RESEND_FROM',
  ],
  [
    'missing SESSION_SECRET in required secrets',
    { ...forProduction, secrets: { required: ['OPERATOR_TOKEN', 'RESEND_API_KEY'] } },
    'omit SESSION_SECRET',
  ],
  [
    'including SEED_TOKEN in required secrets',
    {
      ...forProduction,
      secrets: { required: ['OPERATOR_TOKEN', 'SESSION_SECRET', 'RESEND_API_KEY', 'SEED_TOKEN'] },
    },
    'SEED_TOKEN',
  ],
  [
    'reusing preview directory database_id',
    {
      ...forProduction,
      d1_databases: [
        {
          binding: 'DIRECTORY',
          database_name: 'nucleate-directory-production',
          database_id: '463e3982-7113-42c7-93f9-f8ea9338654f',
        },
      ],
    },
    'matches the preview directory’s id',
  ],
  [
    'carrying DEMO_CODE',
    { ...forProduction, vars: { ...forProduction.vars, DEMO_CODE: 'abc' } },
    'DEMO_CODE',
  ],
])('a production build %s is refused', (_, config, why) => {
  expect(refusalToDeployToProduction(config)).toContain(why);
});
