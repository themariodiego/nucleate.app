// pnpm check:isolation: each chapter is on its own. Two parts, and both always run.
//   1. The Worker's source reaches a chapter's store through the membership check, or at one of
//      the known places where there is no member to check yet, and in no other way.
//   2. The isolation suite: every route the Worker lists and every tool its connector lists,
//      asked as Alpha's lead for Beta's records, is refused, and nothing of Beta's is reached.
// A route that reaches chapter data without checking membership first fails one of them or both.
import { spawnSync } from 'node:child_process';
import { faultsIn, suite, workerSources } from './lib/isolation.mjs';

const checkout = new URL('..', import.meta.url);
const faults = faultsIn(workerSources(checkout));
if (faults.length > 0) {
  process.stderr.write(
    `\nThe Worker’s source reaches a chapter’s store by a way that is not known:\n${faults.map((fault) => `  ${fault}\n`).join('')}`,
  );
}

const suitePassed =
  spawnSync('pnpm', ['exec', 'vitest', 'run', '--project', 'worker', suite], {
    cwd: checkout,
    stdio: ['ignore', 'inherit', 'inherit'],
  }).status === 0;
if (!suitePassed) process.stderr.write('\nThe isolation suite failed. See above.\n');

if (faults.length > 0 || !suitePassed) {
  process.stderr.write('\nEach chapter is not on its own. See above.\n');
  process.exit(1);
}
process.stdout.write(
  '\nEach chapter is on its own. The Worker’s source opens a chapter’s store through the membership check alone, bar the known places with no member to check, and Alpha’s lead was refused Beta’s records at every route and by every connector tool.\n',
);
