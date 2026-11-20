import { expect, test } from 'vitest';
import { refusalToDeployToPreview, surroundingsOfABuild } from './builds.mjs';

/** What a build for the preview writes down about itself. */
const forPreview = {
  name: 'nucleate-app-preview',
  account_id: 'e38e3f368f8ecc7f86e754703d5d1c44',
  targetEnvironment: 'preview',
  vars: { ENVIRONMENT: 'preview' },
  routes: [{ pattern: 'dk.nucleate.app', custom_domain: true }],
  workers_dev: false,
  d1_databases: [{ database_name: 'nucleate-directory-preview' }],
};
/** @type {import('./builds.mjs').BuiltConfig} */
const forNoEnvironment = { ...forPreview };
delete forNoEnvironment.targetEnvironment;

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
    { ...forPreview, d1_databases: [{ database_name: 'nucleate-directory' }] },
    '"nucleate-directory" is not the preview’s own',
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
