import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cloudflare, resultOf } from './cloudflare.mjs';
import { inTheEu } from './gallery-store.mjs';
import { galleryBucket, galleryProject } from './published.mjs';

/**
 * The gallery's function, as the repository has it. It is sent whole, as one file.
 * @returns {string}
 */
const theFunction = () =>
  readFileSync(new URL('../../apps/gallery/_worker.js', import.meta.url), 'utf8');

/** What a deployment of the function is called: a mark by which the same function is known again. */
export const nameOf = (/** @type {string} */ source) =>
  `The gallery's function ${createHash('sha256').update(source).digest('hex').slice(0, 12)}`;

/**
 * @typedef {object} Project the parts of a Pages project that say how the gallery is served
 * @property {{ production?: { r2_buckets?: Record<string, { name?: string, jurisdiction?: string } | undefined> } }} [deployment_configs]
 * @property {{ deployment_trigger?: { metadata?: { commit_message?: string } } } | null} [canonical_deployment] what answers at the gallery's address
 */

/**
 * What the gallery's home still lacks, of the two things `makeHome` can give it.
 * @param {Project} project the gallery's Pages project as Cloudflare has it
 * @param {string} source the function as the repository has it
 */
export function missingFrom(project, source) {
  const bound = project.deployment_configs?.production?.r2_buckets?.EVIDENCE;
  const serving = project.canonical_deployment?.deployment_trigger?.metadata?.commit_message;
  const binding =
    bound?.name !== galleryBucket || bound.jurisdiction !== inTheEu['cf-r2-jurisdiction'];
  // A function reads the bucket it was deployed with: a new binding needs a new deployment.
  return { binding, deployment: binding || serving !== nameOf(source) };
}

/** @param {string} path @param {Parameters<typeof cloudflare>[1]} [request] */
const pages = (path, request) => cloudflare(`/pages/projects${path}`, request);
const json = { 'Content-Type': 'application/json' };

/**
 * Makes sure the gallery has its home in Cloudflare: its bucket, in the EU; its Pages project,
 * which reads that bucket and no other; and, at the gallery's address, the function as the
 * repository has it. What is there already is left as it is, so this is safe to run every time.
 * A deployment made here is one function and no files: a plain request with the account's token.
 * @param {(words: string) => void} say
 */
export async function makeHome(say) {
  const bucket = await cloudflare(`/r2/buckets/${galleryBucket}`, { headers: inTheEu });
  if (bucket.status === 404) {
    say(`Creating the bucket ${galleryBucket}, in the EU`);
    const created = await cloudflare('/r2/buckets', {
      method: 'POST',
      headers: { ...inTheEu, ...json },
      body: JSON.stringify({ name: galleryBucket }),
    });
    await resultOf(created, 'Creating the gallery’s bucket');
  } else await resultOf(bucket, 'Asking for the gallery’s bucket');

  let found = await pages(`/${galleryProject}`);
  if (found.status === 404) {
    say(`Creating the Pages project ${galleryProject}`);
    found = await pages('', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ name: galleryProject, production_branch: 'main' }),
    });
  }
  const project = /** @type {Project} */ (
    await resultOf(found, 'Asking for the gallery’s project')
  );
  const source = theFunction();
  const missing = missingFrom(project, source);
  if (missing.binding) {
    say('Letting the gallery’s function read the gallery’s bucket');
    const reads = {
      EVIDENCE: { name: galleryBucket, jurisdiction: inTheEu['cf-r2-jurisdiction'] },
    };
    const bound = await pages(`/${galleryProject}`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ deployment_configs: { production: { r2_buckets: reads } } }),
    });
    await resultOf(bound, 'Binding the gallery’s bucket');
  }
  if (!missing.deployment) return;

  say('Deploying the gallery’s function');
  const form = new FormData();
  form.set('manifest', '{}');
  form.set('branch', 'main');
  form.set('commit_message', nameOf(source));
  form.set(
    '_worker.js',
    new Blob([source], { type: 'application/javascript+module' }),
    '_worker.js',
  );
  const sent = await pages(`/${galleryProject}/deployments`, { method: 'POST', body: form });
  const { id } = /** @type {{ id: string }} */ (
    await resultOf(sent, 'Deploying the gallery’s function')
  );
  for (let waited = 0; waited < 60; waited += 2) {
    const asked = await pages(`/${galleryProject}/deployments/${id}`);
    const { latest_stage: stage } =
      /** @type {{ latest_stage?: { name: string, status: string } }} */ (
        await resultOf(asked, 'Asking how the deployment went')
      );
    if (stage?.name === 'deploy' && stage.status === 'success') return;
    if (stage?.status === 'failure') break;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(
    'The gallery’s function was sent, and Cloudflare did not deploy it within a minute.',
  );
}
