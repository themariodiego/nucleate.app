# State of the build

The orchestrator keeps this page true. It is the first thing a new session reads, so keep the top short.

**Updated:** 2026-11-20 by the orchestrator
**Phase:** 1, Epic 1. Phase 0 is done: the plan is `docs/PLAN.md` and the product owner said go.
**Current epic:** 1 Foundations, on `epic/1-foundations`
**Current stories:** NA-16 (story 1.4) is In Progress on `story/na-16`: built, and its checks are green on GitHub since 20 November ([themariodiego/nucleate.app#2](https://github.com/themariodiego/nucleate.app/pull/2)). It still needs its final round here, its videos and a review. NA-17 (story 1.5) is In Progress on `story/na-17`, from the epic branch without story 1.4, with a builder: the gallery is live at https://nucleate-app-evidence.pages.dev, the preview waits for the Cloudflare token in GitHub. The two stories share this one checkout and one port, so they are finished one after the other. Then NA-18
**Waiting for acceptance:** NA-13, NA-14 and NA-15 (stories 1.1 to 1.3). Their videos went to the product owner as MP4. The videos of 1.1 and 1.2 were made before captions were sized for a phone; the gallery of story 1.5 records them anew. They are accepted with the epic's pull request, [themariodiego/nucleate.app#1](https://github.com/themariodiego/nucleate.app/pull/1)

## Needs a human

Things only a person can do. Newest first. Remove a line when it is done.

- [ ] **Blocks story 1.5's preview.** GitHub deploys the preview (answer A9) and needs a Cloudflare API token as the secret `CLOUDFLARE_API_TOKEN`: a second token made for GitHub, by the recipe of `docs/PLAN.md`, section 8, step 7, so that the session's and GitHub's can be revoked apart. It goes into an environment named `preview`, limited to branches `epic/*` (repository Settings, Environments).
- [ ] Advised, not confirmed: an Actions budget of about $10 (Billing and licensing, Budgets and alerts). Pro added $6 of room for November, and another private repository of the account draws from the same pot.
- [ ] Story 1.5, question Q32: whether a stranger may go in to the preview as a demo person. Open for now, because the preview holds demo data only. Decide before Epic 2 lets a signed-in person write.
- [ ] Story 1.5, for the guard in `.claude/hooks/guard-bash.mjs`, which agents cannot change: `scripts/acceptance.mjs` accepts and returns stories for a person. It refuses the board of a checkout anywhere but on GitHub, and a line in the guard that refuses any command naming it would close the door properly.
- [ ] Story 1.5: `send back NA-<number>: <reason>` works only once `.github/workflows/acceptance.yml` is on `main`: GitHub starts a workflow for a comment from the default branch alone. For Epic 1's own pull request that means a small pull request to `main` first, with the workflow and its scripts, for you to merge. Without it a comment on Epic 1's pull request changes nothing by itself.
- [ ] During story 1.6: add the preview connector in Claude and say what `who_am_i` answers. Steps: `docs/PLAN.md`, section 8, step 8.
- [ ] When you have it: `Nucleate-brand-kit.zip` from the HQ shared drive into `brand/nucleate/`, through GitHub's "Upload files". Until then the app icon is the black rounded square from the design guide.
- [ ] Ask HQ whether the Roobert licence covers a web app. Until then the app uses Arial, the brand's fallback.
- [ ] Optional: report to Playwright that its video recorder keeps the frame that arrived last, not the one taken last. The session does not, because nothing leaves the repository on its own. The project no longer uses that recorder (decision S16).

## Environment

- A Claude Code cloud session in the `nucleate-app` environment. The machine is temporary: push after every stage. See `docs/ORCHESTRATION.md`, section 11.
- Linux, 4 processors, 16 GB of memory. Node 22.23, pnpm 10.28, git 2.43.
- Playwright 1.63 with Chromium only. `PLAYWRIGHT_BROWSERS_PATH` is already set. Never run Playwright's install command here.
- ffmpeg with H.264 and VP9, and ffprobe, are installed. `pnpm e2e` needs them since story 1.3. Arial is not: Liberation Sans stands in.
- GitHub is reached through the session's GitHub tools. The `gh` command has no sign-in. Code on this machine can also read GitHub's API for this repository (a plain GET to `api.github.com`, or `gh api`): the proxy adds the session's sign-in. Writing goes through the tools. The account is on GitHub Pro since 20 November 2026 and `main` is protected by the ruleset "Protect main": nothing reaches it but a pull request whose check `Checks` is green.
- Cloudflare: `nucleate.app` is on Cloudflare's nameservers since 19 November 2026. `nucleate.app` and `link-dk.nucleate.app` still point to the link hub on Vercel, DNS only. `dk.nucleate.app` has no record and waits for the preview. The API token was checked on 19 November 2026 and reaches Workers, D1, Pages, KV, R2 and the zone. It is a network secret of the `nucleate-app` environment for `api.cloudflare.com`: the proxy adds it to requests, no variable holds it, and a tool that insists on one gets a placeholder. It is an account token, so it is verified under the account, not under the user. The account already holds one R2 bucket that is not ours: leave it alone.

## Log

One line per story or event, newest first: date, key, what happened, rounds, send-backs.

| Date | Key | What happened | Rounds | Send-backs |
| --- | --- | --- | --- | --- |
| 2026-11-20 | NA-17 | The gallery is live: stories 1.1 to 1.3 recorded anew and published to storage from the session. The orchestrator opened it at a phone's size: a video plays and can be sought. The builder was stopped once by the usage limit and resumed | | |
| 2026-11-20 | NA-16 | First real runs on GitHub. One: every check green but the protection test, rightly, until the ruleset was on. Two: a unit test of the lint rule timed out, because its first case paid for starting the linter; fixed in a set-up step by a builder in a working copy of its own. Three: all green, 8.5 minutes | 2 | |
| 2026-11-20 | Product owner | Moved to GitHub Pro, after which GitHub starts runs again, and protected `main` with a ruleset: a pull request and the check `Checks` are required, deletions and force pushes are blocked | | |
| 2026-11-20 | Product owner | Chose that GitHub deploys the preview (answer A9). Asked what to buy for GitHub: advised Pro and an Actions budget of about $10, after his billing page showed the included usage used up by another repository | | |
| 2026-11-20 | NA-17 | Built by a fresh builder: the preview's own settings and storage, the deploy and publish commands, the demo page, the headers, the board's evidence links, the acceptance workflow and its board logic. About 2,500 lines. Stopped at a blocker: a cloud session cannot upload files to Cloudflare. In Progress | 2 | |
| 2026-11-20 | Product owner | Asked whether GitHub Pro fixes the refused runs (only maybe; the billing page shows which cause it is) and chose to look at billing first while story 1.5 carries on. Allowed the gallery's address, `nucleate-app-evidence.pages.dev`, in the environment | | |
| 2026-11-20 | NA-16 | Built by a fresh builder: the workflow, `pnpm protection`, `pnpm db:check`, two lint rules, tests that read GitHub's real state. Stopped at a blocker: GitHub starts no run (billing). Draft pull request [themariodiego/nucleate.app#2](https://github.com/themariodiego/nucleate.app/pull/2) into the epic branch. In Progress | 1 | |
| 2026-11-20 | NA-15 | QA, second round: all four criteria pass, read at a phone's width. In Acceptance. Merged into the epic branch, videos sent | 8 in all | 2 in all |
| 2026-11-20 | NA-15 | Third review: approved, no must-fix. The orchestrator ran every check green, one whole recording (14 of 14) and the failed criterion's recording ten times running. In QA | | |
| 2026-11-20 | NA-15 | Fix pass by a fresh builder. Cause: the browser refuses to start filming a page that is between two documents, Playwright drops the refusal, and the film never got a picture; about once in a hundred tests. A test now gets its page only once it is being filmed, and recordings play one test at a time. In Review | 1 | 2 |
| 2026-11-20 | NA-15 | QA: criteria 1, 2 and 4 pass, read at a phone's width. Criterion 3 fails with no video: the catch-up in the recording support timed out after five seconds on a results page. Returned | | 2 |
| 2026-11-20 | NA-15 | Second review: approved by both reviewers, no must-fix. The orchestrator ran every check green, and the story's spec three more times. In QA | | |
| 2026-11-20 | NA-15 | Fix pass by three builders in turn, because the machine restarted twice: the project now films and cuts its own videos, with captions drawn for the frame; eighteen should-fix items; two faults found under load. In Review | 3 | 1 |
| 2026-11-19 | NA-15 | First review, with a security reviewer added: returned. Must-fix: a caption filmed in a narrow window cannot be read on a phone. No finding from the code or the security review blocks | | 1 |
| 2026-11-19 | Cloudflare | The product owner moved `nucleate.app` to Cloudflare's nameservers and saved an API token through the secure form. Checked read-only | | |
| 2026-11-19 | NA-15 | Built by a fresh builder: the recording mode, the first session, the demo sign-in, a first home screen, `pnpm look`. About 1,700 lines. In Review | 4 | |
| 2026-11-19 | NA-14 | QA: all five criteria pass, each judged by its frames. In Acceptance. Merged into the epic branch, videos and pictures sent | 4 in all | 1 in all |
| 2026-11-19 | NA-14 | Second review: approved by both reviewers, no must-fix. The orchestrator ran every check green, and the two tests that might fail by turns 20 times each. In QA | | |
| 2026-11-19 | NA-14 | Fix pass by a fresh builder: the toast's keyboard rebuilt (no key is taken from the page; F8 goes to Undo), the orb redrawn, the page reordered, thirteen should-fix items. In Review | 2 | 1 |
| 2026-11-19 | NA-14 | First review: sent back by both reviewers. Must-fix: the toast can trap the keyboard, the toast can take the keyboard's place with it, and the orb's test proves nothing. The fix pass also takes thirteen should-fix items | | 1 |
| 2026-11-19 | Product owner | Answered three questions (he merges each epic himself; the XP guide wins; a team's coordinator reviews) and said minor questions are the orchestrator's. 23 settled, 5 open | | |
| 2026-11-19 | NA-14 | Built by a fresh builder: tokens, eight components, the components page, the sign-in screen rebuilt. About 2,000 lines. In Review | 2 | |
| 2026-11-19 | NA-13 | QA, second round: all four criteria pass, each judged by its frames. In Acceptance. Merged into the epic branch, videos sent | 4 in all | 2 in all |
| 2026-11-19 | NA-13 | Third review: approved by both reviewers, no must-fix. The orchestrator ran every check green before the move. In QA | | |
| 2026-11-19 | NA-13 | Fix pass by a fresh builder. Cause: the recorder showed a late-arriving old frame. Also fixed: the card was drawn before the logo in about half of loads. In Review | 2 | 2 |
| 2026-11-19 | NA-13 | QA: criteria 2, 3 and 4 pass. Criterion 1 fails: the video shows the sign-in card without the logo. Sent back | | 2 |
| 2026-11-19 | NA-13 | Second review: approved by both reviewers, no must-fix. In QA | | |
| 2026-11-19 | NA-13 | Fix pass by a fresh builder: three must-fix and eight should-fix items. In Review | 1 | 1 |
| 2026-11-19 | NA-13 | First review: sent back, three must-fix (demo routes cross chapters unrecorded, a word breaks on a phone, the logo's clear space in a short window) | | 1 |
| 2026-11-19 | NA-13 | Built in two passes: stopped at the size rule after four of six parts (Q24), then finished. All five spikes hold; no fallback. In Review | 1 | |
| 2026-11-19 | Phase 0 | Kit installed, harness and machine checked, plan written, four questions answered, `main` created | | |

## Carried from reviews

Should-fix items that a review left for a later story. Remove a line when its story has taken it. The detail is in the review file named.

- Story 1.4 (NA-16), from the review of NA-14: a lint rule that refuses bracketed values in class names (`p-[13px]`, `bg-[#123456]`), so that "tokens only" is enforced and not only said; the lint rule that specs take `test` from `e2e/support/`; and, from the reviews of NA-13, the rule that `app:setup` never overwrites a value, as a pure function with tests. (The last two were first carried to story 1.3 and moved here to keep that story small.) Also: the window-focus test of `e2e/na-14.spec.ts` needs full Chromium and its system libraries, so CI installs the browser with its dependencies and the test says so in plain words when the launch fails.
- Story 1.4 (NA-16), from the review of NA-15: CI installs ffmpeg, which `pnpm e2e` now needs; and before any trace is uploaded, a trace must not hold the seed token or a session cookie (every signed-in test sends one and receives the other).
- Story 1.4 (NA-16), from the second review of NA-15, all in the recording support and all about a second machine: one assertion of AC1 still compares two measured durations (`e2e/na-15.spec.ts:80-83`); the caption letters measure 41 pixels against a floor of 40 in this machine's font; a screenshot up to 2% larger than the window makes a film refuse to be cut (`e2e/support/film.ts:88-96`); human pace counts against the test's own timeout; the type on an evidence page is tested from styles, not from a frame; and the three tests that exist only to be filmed need a tag so that later loops can leave them out.
- Story 1.4 (NA-16), from the third review of NA-15, seven items in `docs/reviews/na-15-review.md` under "Third review": a page closed at once fails its film's start; nothing holds "quickly" by a number any more; the test of a film's start is probabilistic on the old code; the credit for a rest has no ceiling and a run no overall limit; nested recordings cut beside fast tests with one-second limits; two runs in one checkout share their results folder, the app and `look/`, which no document forbids; and a 120-second limit on a test that runs a whole nested recording.
- Story 1.5 (NA-17): Q26, including that `ENVIRONMENT` must not be `local` in anything a deploy can ship, and that traces record the seed token; the `exports` form of declaring the chapter store, which is not yet proven on a deploy.
- Story 1.5 (NA-17), from the third review: the logo is a `data:` picture. The content security policy must allow `data:` for pictures or the logo goes back to a file, with a test on the preview that the logo shows. The orb's grain is a `data:` picture too.
- Story 1.5 (NA-17), from the review of NA-14: the build switch reads the environment's name from the process only, and Cloudflare's plugin also reads settings files, so the two must be read the same way and a deploy to an environment other than the one built for must be shown to be refused; the font criterion is proven on the dev server only, so a test that a build with a font file carries and uses it; and settled question Q26 with Q29: the demo routes leave the production build by the same switch. Also, before anything deploys: `scripts/check-local-only.mjs` (once `check-components-page.mjs`) leaves its control build, which now carries the Worker with the demo doors, in `apps/web/dist/control/` and puts the deploy note back only if it lives to its end; delete the control build after reading it and build it before the real build.
- Story 1.5 (NA-17), from the security review of NA-15, before anything deploys: `apps/worker/wrangler.jsonc` has no section for the preview, so a preview build says its environment is `local` and the demo routes would answer with only the seed token in front of them. The preview gets its own section and values, the guard names the environments it serves, and the build check asserts the environment written into each build. Also: `sideEffects: false` on the whole Worker package drops any module imported only for its effect, so a narrower way or a test against the built Worker; security headers (`nosniff`, no caching of `/api`); the seed token must stay long and random, since nothing limits guesses and one token both signs in and wipes.
- Story 2.1 (NA-19), from the review of NA-14: the first real busy button. Assert that a busy button is `aria-disabled` and that a press while busy does not reach its handler.
- Story 2.1 (NA-19), from the security review of NA-15: one middleware that refuses any request other than GET or HEAD whose origin is not the app's own, before the first signed-in write, because the preview and the link hub are on the same site as production; an error handler that never logs a query's values; a sweep of expired sessions, and ending the old session at a new sign-in; a test that pins the cookie's exact name.
- Story 2.1 (NA-19), from the second review of NA-15: for a signed-in person the way in moves when the session answers (the waiting card has the sign-in form's size, and the page loads anew); the request has no time limit and the waiting card no words; after Try again by keyboard, focus falls to the body.
- Story 1.5 (NA-17), from the second review of NA-15, with the gallery: the AC1 video of story 1.3 stands still for 24 seconds while its inner recording runs, and the waiting-card video rests on one of its four widths.
- Story 2.2 (NA-20), from the security review of NA-15: the chapter slug's pattern and reserved names in the shared schema; and `replaceMembers` in the chapter store must not outlive the first real member methods.
- The first story that raises an Undo toast, from the review of NA-14: the main content keeps `tabIndex` after it has once taken the keyboard (`apps/web/src/ui/keyboard.ts`), and its ring reads as a drawing fault; Undo can arrive under the pointer that just pressed; a cancelled fade leaves a toast up; a toast replaced while the keyboard is on Undo. The detail is in `docs/reviews/na-14-review.md`.

## Decisions made without asking

Short list, newest first, each with the story key. The detail is in the ticket's hand-over comment.

- NA-17 was started while NA-16 is stopped, against the rule of one story at a time, because the product owner chose that and its first three criteria do not depend on story 1.4. It branches from the epic branch, not from `story/na-16`, so that story 1.4's two tests that fail on the billing note do not turn its loop red. The two branches meet when both are merged; expect small conflicts in the documents.
- After NA-13: the plan said to save the install steps as the cloud environment's setup script now. That waits until story 1.5, when the product owner is needed anyway for the Cloudflare steps: the script does nothing until `main` has the app, and saving it needs an approval that would hold the build while nobody is there.
- After NA-13: two skills changed. QA now looks at frames from every video, and the review runs the checks once before an approval. The reasons are in the commit.
- NA-13: the story stayed one ticket of about 1,500 lines after the builder stopped at the size rule (Q24). Field borders use a darker token so that they meet contrast (Q25). The commands are `pnpm app:setup` and `pnpm app:doctor`, because pnpm reserves the plain names (Q23). The two builders' own decisions are in the ticket's comments.
- Phase 0: the stack choices S4 to S13 in `DECISIONS.md`. The product owner read them in the plan before saying go.

## Things learned

What the next session should know that is not written anywhere else. Move anything lasting into `CLAUDE.md` or the right document, then delete it here.

- The Bash guard reads the text of a command, not what it does. It refuses any command whose text contains `sudo`, a dot-env file name, a bare `env`, `sh -c`, `eval`, or a Wrangler command that touches remote state without `--env preview`. Keep commands plain, and never put those words in an echo or a comment. The same holds for the board: a comment that contains the word "send-back" is refused as if it were the product owner's command, so write "sent back".
- The epic branch was created from `main` without tracking it. Always push with the branch name: `git push -u origin epic/1-foundations`.
- Evidence videos are filmed and cut by the project itself since story 1.3 (decision S16, `e2e/support/film.ts`). Playwright's own recorder had two faults for this use: it keeps the frame that arrived last, not the one taken last, and it scales a caption with the window under test. The detail of the first is in `docs/spikes/na-13-foundations.md`.
- Never run a fast run and a recording at once in one checkout: they share `test-results`, the one app and `look/`. A recording of one spec takes about six minutes since recordings play one test at a time; the fast suite takes under two.
- A recording that fails by turns is a fault to be found, not a run to be repeated. Twice in three stories the cause was something nobody had seen (frames arriving out of order; a refused start of filming that Playwright drops), and each time it was found by reproducing it outside the suite first.
- A passing test does not prove its video. QA looks at frames cut from every video (`ffmpeg`), and the orchestrator looks at a frame of anything QA fails before sending a story back.
- The code reviewer reads and does not run. Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e` and `pnpm check` once on the head before moving a story to QA.
- The machine restarted twice during the fix pass of NA-15 and stopped the builder each time. Files, commits, installed packages and scratch files survived; the running agent and its unfinished reasoning did not. So: a builder pushes after every commit or two, never only at the end; a pass is told what the pass before it left, and to check it instead of trusting it; and after a restart the orchestrator reads the branch and the ticket before starting anyone.
- Size. Stories 1.1 and 1.2 came to 1,500 and 3,100 lines against a guide of 600, and each was returned once or twice. Tests are half of it. From story 1.3 on, a builder is told the guide is real: build only what the criteria name, keep each test to what proves its criterion, and say at hand-over what was left out.
- A component that handles the keyboard gets its faults found by walking every way in and out (time, Escape, action, replaced, opener gone, nothing focused, window away). Give that list to the builder, not only to the reviewer.
