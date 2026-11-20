import { expect, test } from 'vitest';
import { missingFrom, nameOf } from './gallery-home.mjs';

const source = 'export default { fetch: () => new Response() };';
const reads = (/** @type {string} */ name, jurisdiction = 'eu') => ({
  deployment_configs: { production: { r2_buckets: { EVIDENCE: { name, jurisdiction } } } },
});
const serving = (/** @type {string} */ commit_message) => ({
  canonical_deployment: { deployment_trigger: { metadata: { commit_message } } },
});

test('a home that reads the gallery’s bucket and serves this function lacks nothing', () => {
  const project = { ...reads('nucleate-app-evidence'), ...serving(nameOf(source)) };

  expect(missingFrom(project, source)).toEqual({ binding: false, deployment: false });
});

test('a function that has changed is deployed again, and the binding is left alone', () => {
  const project = { ...reads('nucleate-app-evidence'), ...serving(nameOf('an older function')) };

  expect(missingFrom(project, source)).toEqual({ binding: false, deployment: true });
});

test('a project that has never served anything gets its binding and its first deployment', () => {
  expect(missingFrom({}, source)).toEqual({ binding: true, deployment: true });
  expect(missingFrom({ canonical_deployment: null }, source)).toEqual({
    binding: true,
    deployment: true,
  });
});

test('a home that reads any other bucket, or the gallery’s outside the EU, is bound anew and deployed anew', () => {
  for (const project of [reads('another-bucket'), reads('nucleate-app-evidence', 'default')]) {
    expect(missingFrom({ ...project, ...serving(nameOf(source)) }, source)).toEqual({
      binding: true,
      deployment: true,
    });
  }
});
