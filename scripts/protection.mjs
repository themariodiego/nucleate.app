// pnpm protection: asks GitHub which rules apply to `main` and says whether the settings the README
// lists under "Protect main" are switched on. It ends with 0 when all are on, 1 when not, and 2
// when GitHub could not be asked or did not say.
import { GitHubNotReached, readGitHub } from './lib/github.mjs';
import { exitCodeOf, notKnown, protectionOf, report } from './lib/protection.mjs';

const branch = 'main';

/** GitHub's answer put into words, or the reason there was none. */
async function protection() {
  try {
    return protectionOf(await readGitHub(`/rules/branches/${branch}`));
  } catch (error) {
    if (!(error instanceof GitHubNotReached)) throw error;
    return notKnown(error.message);
  }
}

const found = await protection();
process.stdout.write(report(branch, found));
process.exitCode = exitCodeOf(found);
