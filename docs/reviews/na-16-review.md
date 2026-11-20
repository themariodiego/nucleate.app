# Review of NA-16: Check every pull request

**Verdict: send back** (first review, 20 November 2026). Two must-fix items, both in the test for criterion 2.

Change set: `git diff 3c83582...story/na-16`, fifteen commits, about 1,350 lines added in 27 files, reviewed at head `55ec540`. A new `code-reviewer` subagent reviewed it without the builders' notes. No screen of the app changed, so no design reviewer ran. The reviewer read the code, the tests, the documents and the installed Playwright and ESLint sources, and made five read-only requests to GitHub (the rules for `main`, the list of runs, the jobs of three runs, the artifacts of two). It ran no command.

The orchestrator ran the checks on head `55ec540`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (82 tests), `pnpm e2e` (35 tests, 2.6 minutes), `pnpm check` (shell 101.1 KB of 180 KB) and `pnpm protection` (four rules on, exit code 0) all pass. On GitHub the run on the head is green in every step, in six minutes. Green checks do not answer the two must-fix items: both are about what the test accepts, not about whether it passes today.

A note on how this review was run. The orchestrator's brief told the reviewer it might read GitHub with `gh api`, which its own definition does not allow. The reviewer noticed after five requests, stopped, and said so. A launching agent's message cannot widen a subagent's limits; if reviewers are to read GitHub, that belongs in the reviewer's definition.

## Criteria to tests

All in `e2e/na-16.spec.ts`.

| Criterion | Test | Result |
| --- | --- | --- |
| AC1 | "AC1: when a pull request is opened, the lint, type, unit, database and browser checks and the backlog check run by themselves" (line 171) | ok. Solid inside a run on GitHub. Outside one it shows some finished run, not this commit's |
| AC2 | "AC2: when a check fails its log can be opened, and for a browser test the screenshot and the trace" (line 289) | weak. See must-fix 1 and 2 |
| AC3 | "AC3: a change pushed straight to main is refused, by GitHub's rules and by the hook of a build session" (line 421) | ok. It fails on no rules, on "not offered", and on any of the pull-request, force-push or deletion rules missing. It takes the bypass list on trust |
| AC4 | "AC4: the repository guide lists the protection settings for main, and a script reports whether they are switched on" (line 462) | ok |

No assertion of the older stories' specs was weakened, loosened, skipped or deleted.

## Must-fix

1. **The required check of one pull request can fail because of what another pull request's failed run left on GitHub.** `e2e/na-16.spec.ts:220-235`, `:342`, `:348-349`, `:366-367`. AC2 takes the newest run whose browser tests failed and which kept an artifact, then asserts that its log counts a failed test and that the first trace in the artifact has a screenshot beside it. Two kinds of failed run break that: one where Playwright stopped before any test (a `.only` left in a spec, a spec that throws on load, an app that does not start), which still keeps an artifact and has no such line in its log; and one where the only failed test is the window-focus test of story 1.2, which opens its own browser and leaves a trace and no screenshot. After either, the next run on any pull request goes red in AC2 whatever its commit holds, including the commit that fixes the first failure. Since the ruleset requires this check, that blocks a merge for a reason outside the change. Right: only open a failed run that is a specimen (its log counts a failed test; choose a trace that has a screenshot beside it) and say so when the newest is not one; or take the reading of another run's contents out of the gate that every run must pass and keep it as evidence. Reasoned from the code and Playwright's source, not run; the reviewer puts it at about 85%.
2. **Outside a run on GitHub, the test can pass having asserted nothing about the artifact.** `e2e/na-16.spec.ts:375-392`. A cloud session cannot download an artifact, so the test shows what a run on GitHub wrote when it opened the same artifact. If no run's log reports that, the page shows "No run on GitHub has opened it yet" and the test still passes. Right: outside a run, fail unless a run's log reports opening this very artifact, and assert that the report names a trace and a screenshot. Certain, by reading. Today three runs do report it, so today's evidence is not affected.

On the question the orchestrator put to the reviewer, whether a report of a proof made elsewhere is enough for criterion 2: yes, on two conditions. The evidence page says honestly that the artifact was not opened here and which run on GitHub opened it, which it does. And must-fix 2 is fixed, so that the test cannot pass while showing that no run has opened it.

## Should-fix

The orchestrator's choice of what the fix pass takes and what is carried is in the ticket's comment and in `docs/STATE.md`.

1. `e2e/na-16.spec.ts:318-331`. When no failed run with a kept artifact exists, from 27 November 2026 unless something fails, AC2 passes on its first step alone. It says so. What then holds "the workflow keeps the screenshot and trace" is `scripts/checks-workflow.test.mjs:42-50`, which holds neither the artifact's name nor the action.
2. `.github/workflows/checks.yml:23-24` with `scripts/lib/protection.mjs:6`. The ruleset requires the check by the name `Checks`, and nothing holds the job to that name. A renamed job leaves every pull request into `main` waiting for a check that never reports.
3. `scripts/checks-workflow.test.mjs:10-50`. Nothing ties the six step names to their commands, or forbids `continue-on-error`, an `if:` or `|| true` on them. AC1 reads names and results only, so a step named "Lint" that runs something else passes every test.
4. `eslint.config.js:56`. `import test from '@playwright/test'` gets round the rule that specs take `test` from `e2e/support/`: Playwright exports it as the default too.
5. `eslint.config.js:37`. The bracket rule does not refuse `[padding:13px]` or `!p-[13px]`, while `docs/DESIGN.md:107` says lint refuses a bracketed value anywhere in the app.
6. `playwright.config.ts:12`, `:18`. The tag `@inner` leaves a test out of every ordinary run. Nothing stops a test named `AC<n>` from carrying it and never running.
7. `docs/STATE.md` against `.github/workflows/checks.yml:81-84`. The carried item about traces holding the seed token and a session cookie was answered with a reason, not done. The reason holds for this workflow: both are made by the run, for the app on its own machine, and are worthless after it. Of the carried lines about a second machine, only the font and the tag were taken. Not taken: the measured durations in `e2e/na-15.spec.ts:80-85`, the film that refuses a screenshot 2% larger than the window, human pace against the test's timeout, the evidence page's type, and all seven items of story 1.3's third review.
8. `e2e/na-16.spec.ts:419`, `:447`, `:492` and `scripts/lib/protection.mjs:92`. Two things the evidence claims more firmly than was read. The bypass list cannot be read, yet the caption says "Main takes a change only through a pull request" and the script says "On." And if the requirement of the check `Checks` is taken out of the ruleset, no test fails.
9. `e2e/na-16.spec.ts:90`. The test knows it is inside a run by a variable that every workflow sets, not only this one. A later workflow that runs the browser suite would make AC1 look for these six steps in its own run. It fails safe.
10. `e2e/na-16.spec.ts:69`, `:157`. Outside a run AC1 looks at the ten newest finished runs, cancelled ones included. Ten cancelled runs in a row are possible with a push after every commit; AC1 then fails on every builder's machine.
11. `e2e/na-16.spec.ts:229-231`, `:362`. An artifact GitHub still lists but no longer hands over, at the seven-day edge, fails AC2 on every pull request at once.
12. `scripts/doctor.mjs:24-32`. AC2 needs the `unzip` command, which `pnpm app:doctor` does not check.
13. Size: 1,350 lines against a guide of 600. It would have been three changes: the workflow with the database check; the tests that read GitHub with the protection script; and the carried items.

## Nits

- `docs/PLAN.md:234`, `:268`, `:285` and two lines of `docs/STATE.md` still said `main` is unprotected (corrected by the orchestrator with this review).
- `docs/TEST_STRATEGY.md:93`: the browser is kept between runs of one pull request only, not between pull requests.
- `.github/workflows/checks.yml:71-74`: the database check runs twice per run. `:86`: a run that hits its 20-minute limit keeps nothing.
- `scripts/check-migrations.mjs:11-14`: no time limit on a command that can ask a question.
- `scripts/lint-rules.test.mjs:6` breaks on a checkout path with a space.
- `scripts/lib/local-settings.mjs:36-40`: a person's own name ending in `_TOKEN` with an empty value gets a random secret written.
- `scripts/lib/github.mjs:6` needs Node 22.21; `package.json` allows 22.13.
- `docs/handoff/questions.md:62`: a line added under the product owner's answer, not marked as written by the build session.
- `e2e/support/evidence.ts:303`: commands a test runs get the whole environment, so in a run the read-only token reaches the install in a fresh clone.
- `e2e/na-16.spec.ts:52`: GitHub's answers are cast, not validated.
- The workflow was committed before its tests.

## What holds

- **The workflow.** One job with `contents: read` and `actions: read`. The token is not left in the checkout and is handed to one step. A pull request from a fork gets the same read-only token and no secret. All five actions are pinned to a full commit with the version said, and a test holds the format. The caches belong to one pull request. The check always reports, under a stable name. A newer push ends a superseded run. Each of the six checks the criterion names is really run.
- **What "database" checks:** the directory's migrations apply to an empty database, and generating migrations from both schemas creates no new file. It does not apply the chapter store's migrations and checks no data.
- **Secrets.** No repository secret is used, and a test holds that. The run's token travels in the environment and a header, never in output. Nothing of the product owner's is shown: the account name is cut from addresses, and paths are rewritten.
- **AC1, AC3 and AC4 cannot pass having read nothing.** An unreachable GitHub, a refusal, an empty list of runs or rules, and an unknown state each fail.
- **Criterion 3** is held to GitHub's own rules and proven by reading, not by attempting a push, which an agent must not do.
- **The timeout fix** for the lint rule's test is at the cause: the first lint pays for loading the configuration and opening the one TypeScript project, and that now happens once, in a set-up step.
- **`app:setup`**: both changes are right and tested as a pure function.
- **The house rules.** One GitHub client, one settings module, one inner-run helper. No new package. Demo data only. The repository guide, the engineering standards, `CLAUDE.md` and `DECISIONS.md` are true.
