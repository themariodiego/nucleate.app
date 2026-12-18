// The files in .github/workflows/, read as text: every one of them, its jobs and their steps, and
// the names a test or a person looks for on GitHub. A workflow runs with a token of GitHub's on a
// machine nobody watches, so what must stay true of each is held by tests that read it here
// (scripts/workflows.test.mjs). The names of the checks' own parts are in checks-workflow.mjs.
import { readdirSync, readFileSync } from 'node:fs';

const folder = new URL('../../.github/workflows/', import.meta.url);

/** The workflow that deploys the preview, and its step that runs the deploy command with the token. */
export const previewWorkflow = { file: 'preview.yml', deployStep: 'Deploy the preview' };

/** The workflow that deploys production, and its step that runs the deploy command with the secrets. */
export const productionWorkflow = {
  file: 'deploy-production.yml',
  deployStep: 'Deploy production',
};

/**
 * The workflow that accepts and returns stories. Each of the two acts is one step, which changes
 * the board and writes the change to a branch. The step has the same name in the job that a
 * person's own act starts and in the rehearsal, so the jobs' names are here too: a test that asks
 * GitHub what ran tells the one from the other by the job, and by what started the run.
 */
export const acceptanceWorkflow = {
  file: 'acceptance.yml',
  mergeJob: 'A merge accepts',
  mergeStep: 'A merge accepts the stories of its epic',
  commentJob: 'A comment returns',
  commentStep: 'A comment returns one story',
  rehearsalJob: 'A rehearsal',
};

/**
 * The text of a workflow file.
 * @param {string} name the file's name in .github/workflows/, such as `preview.yml`
 */
export const workflowNamed = (name) => readFileSync(new URL(name, folder), 'utf8');

/** Every workflow GitHub runs for this repository, by the name of its file, with its text. */
export const workflowFiles = () =>
  readdirSync(folder)
    .sort()
    .map((name) => ({ name, text: workflowNamed(name) }));

/**
 * A workflow without its comments: a comment explains, and may name what the workflow itself must
 * not do. It is not what GitHub runs.
 * @param {string} workflow the text of a workflow's file
 */
export const saidIn = (workflow) => workflow.replace(/^\s*#.*\n/gm, '');

/**
 * The jobs of a workflow, each as its own text from the left edge, without the comments: its id,
 * what it says above its steps (`head`: its name, its condition, its rights, its environment), and
 * its steps. A step starts with its `name:`, or with `uses:` when it has none.
 * @param {string} workflow the text of a workflow's file
 */
export function jobsIn(workflow) {
  const [, jobs = ''] = /^jobs:\n([\s\S]*)$/m.exec(saidIn(workflow)) ?? [];
  return jobs
    .split(/^ {2}(?=\S)/m)
    .slice(1)
    .map((job) => {
      const [first = '', ...rest] = job.split('\n');
      const [head = '', steps = ''] = rest.join('\n').split(/^ {4}steps:\n/m);
      return {
        id: first.replace(/:\s*$/, ''),
        head: head.replace(/^ {4}/gm, '').trimEnd(),
        steps: steps
          .split(/^ {6}- /m)
          .slice(1)
          .map((step) => step.replace(/^ {8}/gm, '').trimEnd()),
      };
    });
}

/**
 * The command a step runs, whole, or nothing when it uses an action instead.
 * @param {string} step a step's own text, as `jobsIn` gives it
 */
export const commandOf = (step) =>
  /^run: (\|\n(?: {2}.*(?:\n|$)|\n)+|.*)/m.exec(step)?.[1]?.trimEnd() ?? '';
