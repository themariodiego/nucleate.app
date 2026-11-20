import { expect, test } from 'vitest';
import { refusalToDeployToPreview, surroundingsOfABuild } from './builds.mjs';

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
  routes: [{ pattern: 'dk.nucleate.app', custom_domain: true }],
  workers_dev: false,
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
const [directory] = forPreview.d1_databases;

test('a build for the preview may be deployed to the preview', () => {
  expect(refusalToDeployToPreview(forPreview)).toBeUndefined();
});

test.each([
  ['made for no named environment', forNoEnvironment, 'built for no named environment'],
  ['made for production', { ...forPreview, targetEnvironment: 'production' }, '"production"'],
  ['that calls itself local', { ...forPreview, vars: { ENVIRONMENT: 'local' } }, '"local"'],
  ['that says no environment', { ...forPreview, vars: {} }, 'undefined'],
  ['with another Worker’s name', { ...forPreview, name: 'nucleate-app' }, '"nucleate-app"'],
  ['for another account', { ...forPreview, account_id: 'local-only-never-deployed' }, 'account'],
  ['with no address', { ...forPreview, routes: [] }, 'no address of its own'],
  [
    'with a second address',
    { ...forPreview, routes: [...forPreview.routes, { pattern: 'nucleate.app' }] },
    'dk.nucleate.app, nucleate.app',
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
