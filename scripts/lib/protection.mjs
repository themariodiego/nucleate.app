// Whether a branch is protected on GitHub, worked out from GitHub's own answer. `pnpm protection`
// asks and prints; the README lists the same settings for the person who switches them on.
import { refusal } from './github.mjs';

/**
 * The check a pull request must pass: the name of the job in .github/workflows/checks.yml, which
 * scripts/checks-workflow.test.mjs holds the job to.
 */
export const requiredCheck = 'Checks';

/**
 * The settings that protect `main`, in the words of GitHub's page for a ruleset, each with the
 * type of the rule GitHub reports for it. A ruleset and not classic branch protection, because
 * anyone who can read the repository can read which rules apply to a branch. The README lists the
 * same four, and story 1.4's test holds it to that.
 * @type {{ rule: string, setting: string, check?: string }[]}
 */
export const settings = [
  { rule: 'pull_request', setting: 'Require a pull request before merging' },
  {
    rule: 'required_status_checks',
    setting: 'Require status checks to pass',
    check: requiredCheck,
  },
  { rule: 'non_fast_forward', setting: 'Block force pushes' },
  { rule: 'deletion', setting: 'Restrict deletions' },
];

/** @param {unknown} rule one rule from GitHub's list @returns {string | undefined} its type, if it counts */
function typeOf(rule) {
  if (typeof rule !== 'object' || rule === null || !('type' in rule)) return undefined;
  if (rule.type !== 'required_status_checks') return String(rule.type);
  // Status checks count only if the project's own check is among them.
  const required =
    /** @type {{ parameters?: { required_status_checks?: { context?: string }[] } }} */ (rule)
      .parameters?.required_status_checks;
  return required?.some(({ context }) => context === requiredCheck) ? rule.type : undefined;
}

/**
 * @typedef {object} Protection
 * @property {'on' | 'partly' | 'off' | 'not offered' | 'unknown'} state `not offered`: GitHub does
 *   not protect this repository on its plan. `unknown`: GitHub did not say.
 * @property {string[]} on the rules, by type, that are switched on
 * @property {string} why GitHub's own words, when it refused
 */

/**
 * What GitHub's answer to "which rules apply to this branch" (`/rules/branches/<branch>`) means.
 * @param {{ status: number, body: unknown }} answer
 * @returns {Protection}
 */
export function protectionOf(answer) {
  const { status, body } = answer;
  if (status === 200 && Array.isArray(body)) {
    const applying = body.map(typeOf);
    const on = settings.map(({ rule }) => rule).filter((rule) => applying.includes(rule));
    const state = on.length === settings.length ? 'on' : on.length === 0 ? 'off' : 'partly';
    return { state, on, why: '' };
  }
  const said = typeof body === 'object' && body !== null && 'message' in body ? body.message : '';
  if (status === 403 && /upgrade to github/i.test(String(said))) {
    return { state: 'not offered', on: [], why: String(said) };
  }
  return notKnown(refusal('the rules that apply to the branch', answer));
}

/**
 * GitHub did not say, or could not be asked.
 * @param {string} why
 * @returns {Protection}
 */
export const notKnown = (why) => ({ state: 'unknown', on: [], why });

/** The exit code of `pnpm protection`: 0 when all is on, 1 when not, 2 when GitHub did not say. */
export const exitCodeOf = (/** @type {Protection} */ { state }) =>
  state === 'on' ? 0 : state === 'unknown' ? 2 : 1;

/**
 * The report a person reads: each setting as on or off, then what that means for the branch.
 * @param {string} branch
 * @param {Protection} protection
 */
export function report(branch, { state, on, why }) {
  const title = `Protection of ${branch} on GitHub\n\n`;
  if (state === 'unknown') {
    return `${title}Could not find out. ${why}\nNothing is known about ${branch}: it may be protected or not.\n`;
  }
  const lines = settings.map(
    ({ rule, setting, check }) =>
      `  ${on.includes(rule) ? 'on ' : 'off'}  ${setting}${check ? `: ${check}` : ''}`,
  );
  const guide = 'README.md, “Protect main”, lists the steps.';
  const verdict = {
    // GitHub shows a ruleset's bypass list only to someone who may change the ruleset, so what is
    // on is said, and what could not be read is said beside it.
    on:
      `On. GitHub refuses a change to ${branch} that does not come through a pull request that has passed its checks.\n` +
      'Not read: who may bypass these rules. GitHub shows that list only to someone who may change the ruleset. README.md, “Protect main”, says where to look.',
    partly: `Partly on. Switch on what is off: ${guide}`,
    off: `Off. A change pushed straight to ${branch} is not refused by GitHub. To switch it on: ${guide}`,
    'not offered':
      `Off. GitHub does not protect a private repository on this plan. It said: “${why}”\n` +
      `A change pushed straight to ${branch} is not refused by GitHub. In a build session the hooks refuse it.\n` +
      `When the plan allows it: ${guide}`,
  }[state];
  return `${title}${lines.join('\n')}\n\n${verdict}\n`;
}
