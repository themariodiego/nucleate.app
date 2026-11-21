# Review of NA-17: Watch the evidence and accept from my phone

The newest review is first.

## Fifth review: approve

**Verdict: approve** (21 November 2026). No must-fix. A review of one change to a test, made on a round the product owner allowed (answer A16), after QA's second pass.

What QA found: the helper `expectTheStoryPage` in `e2e/na-17.spec.ts` demanded "Passed" and a video for every criterion of every story on the gallery. The gallery shows "No video yet" for a criterion without a passed video, by design, and this story's own page cannot be whole before Epic 1 is merged (criteria 4 and 5, answer A14). The change: the test asks of a story's page exactly what the board says is published for it.

Change set: `git diff bbdde5f..2b4e2a7`, six files and the board, 299 lines added and 62 removed. Reviewed by a new `code-reviewer`, who read only, with one question above all: can the changed assertion pass on a page that is wrong. The orchestrator ran on `2b4e2a7`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (342 tests), `pnpm check` and `pnpm e2e` (48 of 48), all passing.

### The eight points asked

1. **Where the test learns what is published: the board,** not the page in disguise. A criterion has a video when the newest evidence entry QA posted for it says pass (`scripts/lib/board-evidence.mjs:18-25`). Those entries are written by QA's own command after it judged the frames; the page is written by the publish from the recording's results. The reviewer walked the sequence for this story (today; QA's recording; after its post and publish; a later recording; after the merge) and found the test passes where it should in each. It passes wrongly only where the board is wrong in the same way as the page.
2. **A criterion that should have a video: nothing dropped.** The words, "Passed", the controls, `playsinline`, the MP4 source, the poster and its type are asked as before, and a comparison of the whole page with the board is new on top.
3. **A criterion that should not:** the gallery's own words, imported from the gallery's source, and no video. A video where the board has no pass fails.
4. **NA-13 to NA-16 are still held in full,** by name, in every run (`e2e/na-17.spec.ts:833-834`): stronger than before.
5. **The new every-run test,** "What is asked of a story's page in the gallery fails on a page that is wrong" (`:931-980`), calls the same helper as the live check; no case is vacuous.
6. **The press on play** stands on a video that exists.
7. **Nothing else changed.** `scripts/lib/gallery.mjs` exports the words and writes the same page, letter for letter. No test skipped, deleted or weakened.
8. **The documents are true:** nine of the spec's eleven tests must pass in a recording.

### Should-fix

1. `e2e/na-17.spec.ts:833-834`. The line fails wrongly, in every run, when one of the four first stories is legitimately recorded again with a failed criterion: its own builder could then not get `pnpm e2e` green. Right: hold in full those the board has In Acceptance or Done, and ask a returned one as far as the board says.
2. After the merge of Epic 1 the whole spec must be recorded and then published, not criteria 4 and 5 alone: a publish writes a story's page from the last recording only. The orchestrator corrected the three sentences that said otherwise with this review (`docs/TEST_STRATEGY.md`, `docs/PREVIEW.md`, `docs/STATE.md`).

### Nits

- `e2e/na-17.spec.ts:774` cannot fail once the whole-page comparison has passed. `:785-787`: the poster may be any criterion's file. `:694-700`: the index's "n of m criteria on video" is not asked. `:822-825`: the comment says each, the line asks the first.
- `docs/TEST_STRATEGY.md:141`: "the board and the gallery speak of the same recording" is not true of NA-13 to NA-15, whose gallery files were recorded anew without a QA post.
- `scripts/lib/board-evidence.test.mjs:38-41`: the clean-up removes an empty path after two tests.

### Not checked by the reviewer

It ran nothing and could not open the live gallery. It saw the builder's hand-over comment in the board's diff and says so; every statement rests on lines it read itself.

## Fourth review: approve

**Verdict: approve** (21 November 2026). No must-fix. A review of one fix, made on a round the product owner allowed beyond the limit (answer A15), after QA's return.

What QA and the orchestrator found on the real preview: Cloudflare adds its Web Analytics script to every HTML page it proxies for the zone, the app's content security policy refuses it, and the recording of criterion 1 fails at "The pages' content security policy refused nothing". The fix: the app sends its HTML pages with `no-transform` in `Cache-Control`, which Cloudflare's documentation says stops the proxy from altering them.

Change set: `git diff a54084d..d0f5711`, eleven files and the board, 305 lines added and 35 removed. Reviewed by a new `code-reviewer`, who read only and did not see the builder's notes. No screen changed, so no design review. The orchestrator ran on `d0f5711`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (339 tests), `pnpm check` and `pnpm e2e` (47 of 47), all passing. Whether Cloudflare honours the header for a page that a Worker's static assets serve is proven only by the deploy that follows the merge; the result is in the ticket and in `docs/STATE.md`.

### The six points asked

1. **`no-transform` is on every page and only on pages.** `packages/shared/src/headers.ts:32` (page) and `:40` (file); `apps/web/vite.config.ts:32-39` writes two rules into the build's `_headers`: `/*` with the page's value, then `/assets/*`, which removes the header and sets the file's own. The reviewer read the rule syntax, the limits and the order in which rules are applied in the installed Wrangler and miniflare: right. The API goes to the Worker first and gets no such rule.
2. **Each new test would fail without the fix.** `scripts/check-builds.mjs:110-123` compares every header by value for five page addresses and every built file, and holds that `no-transform` is on a page and nowhere else.
3. **The assertion that the policy refused nothing is unchanged** (`e2e/na-17.spec.ts:341`), and nothing filters Cloudflare's script out of it.
4. **The new reading of the preview** (`e2e/na-17.spec.ts:603-615`, `scripts/lib/outside.mjs:91-138`) names each added script and the page's `Cache-Control`, stays green in a fast run and fails a recording.
5. **Nothing else changed.** No test weakened, skipped or deleted. One edge, rated low: an address under `/assets/` that is no file's gets the page under a file's header, without `no-transform`; the policy still refuses anything added.
6. **The documents are true**, but for one stale count, which the orchestrator corrected with this review (`docs/PREVIEW.md`: eight of ten tests, four of the demo page).

### Criteria to tests

AC1 to AC5 as in the third review; no line of them was removed or changed.

### Should-fix

1. `scripts/lib/outside.mjs:124-126`. A script counts as the app's own whenever it comes from the page's own host, so one that Cloudflare adds from `/cdn-cgi/` would read as the app's. Right: own means under `/assets/`, with a test.
2. `e2e/na-17.spec.ts:603-615`, `docs/PREVIEW.md:115`. Nothing reads, on the preview, what a script is served with. If the deployed asset code applied the two rules otherwise, the 322 KB script would carry `no-transform` and go out uncompressed, and no test would show it. The orchestrator reads it by hand after this deploy.

### Nits

- `docs/PREVIEW.md:115` states as fact what is a condition. `docs/SECURITY_PRIVACY.md:54` does not name the `/assets/` edge.
- `packages/shared/src/headers.ts:12-13`: "every file" is not true of a request with `Authorization` or `Range`. `:46`: `forbidsChange` has no test of its own. `index.ts:3` exports what nothing imports by the package's name.
- `scripts/lib/outside.mjs:94`: `\bsrc` also matches `data-src=`.
- `e2e/na-17.spec.ts:608`: only `/` is asked for as a browser asks; one deep link would show the fallback page too.

### Not checked by the reviewer

It ran nothing and could not open Cloudflare's documentation. That the asset code Cloudflare runs applies the rules as the installed miniflare does, and that `no-transform` stops the injection, are for the deploy to show.

## Third review: approve

**Verdict: approve** (20 November 2026). No must-fix. The second review's must-fix is fixed: each of the demo page's three failure toasts shows whole at 320, 360, 390, 430 and 1440 wide, next step included.

Change set: `git diff 14df4f4..e30fa78`, 17 files, 483 lines added and 73 removed, in eleven commits. Reviewed by two new subagents who saw neither the build nor the builder's notes: a `code-reviewer`, who read, and a `design-reviewer`, who opened the local app at five widths, drew the merge comment and the tracker's README at 390 wide, and measured the live gallery. The orchestrator ran on `e30fa78`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (333 tests), `pnpm check` and `pnpm e2e` (47 of 47), all passing. `pnpm check` is also what proves the one thing the code reviewer could not run: the real preview build passes the stricter refusal of the deploy.

### The eight items of the take list

| Item | Result | Test |
| --- | --- | --- |
| 1. Toasts whole on a phone | Done, by shorter words: "The server failed. Try again.", "Not in the demo data. Reload.", "Offline. Connect, then try again." They need 186, 199 and 211 px of the 240 a toast's line has at 320 wide. The toast component is unchanged | `e2e/na-17.spec.ts:451`, at 320, 360, 390 and 430 wide. It measures the box that cuts and fails with the old words |
| 2. No GitHub login in anything shown | Done: the step's line is read back and shown with the name left out | `scripts/lib/outside.test.mjs:292`, `:314`, `:343`; `scripts/lib/acceptance.test.mjs:147`, `:176` |
| 3. The deploy refuses other `exports` and a `preview_urls` that is not false | Done, checked by the reviewer against the installed Wrangler's own schema | `scripts/lib/builds.test.mjs:99-154`, seven cases |
| 4. The security document's sentence | Done: `docs/SECURITY_PRIVACY.md:74` names Node, pnpm and Wrangler, and says build code shares the machine | A document |
| 5. The comment after a merge | Done: "Two presses are left" first and alone in bold, then the two presses, then what was done | `scripts/lib/acceptance.test.mjs:186`, `:211`; `scripts/acceptance.test.mjs:176` |
| 6. The gallery's logo link 44 high | Done, and live: 230 by 44 at three widths, nothing else moved | `e2e/na-17.spec.ts:622`, on the index and every story page |
| 7. The tracker's README | Done: the product owner's two presses stand first, in less than half a phone screen | A document |
| 8. The accepting step from a one-commit clone | Done. It passed as written: no fault to fix | `scripts/acceptance.test.mjs:230` |

Nothing outside the eight changed. No test is deleted, skipped or weakened.

### Criteria to tests

AC1 to AC5 in `e2e/na-17.spec.ts` (lines 251, 678, 829, 976, 1028): all ok, as in the second review. AC2 now also holds the logo link on every gallery page. For AC4 and AC5 a real run counts only if its line names somebody; a rehearsal still reads "Only a rehearsal has run" and fails a recording. Both go to acceptance named as not proven before the merge of Epic 1 (answer A14).

### Should-fix

1. `scripts/lib/outside.mjs:249`. The reading takes any non-empty word as the name. Right: count the run only when the name is the login GitHub gives as the run's actor, and show neither. To do before criteria 4 and 5 are recorded again after the merge of Epic 1.
2. `/demo`, the toast "Not in the demo data. Reload." is whole but is two fragments: it does not say who is not there or what to reload (`apps/web/src/demo-door/words.ts:16`). "No such person. Reload the page." fits with 12 px to spare at 320 wide. It shows only when the demo data changed under an open page.

### Nits

- The merge comment's first line ends in a builder's phrase, "the board's change is not on `main` yet"; "before the board says Done" is what he sees (`scripts/lib/acceptance.mjs:114`).
- `docs/tracker/README.md:56`, "That is all the product owner does", leaves out his other act, the comment that returns a story; and the block changes from "you" to "the product owner".
- `scripts/lib/outside.mjs:249`: a parameter named `read` hides the reader of the function around it. `scripts/lib/acceptance.mjs:78`: `branch` and `by` are read by tests only.
- `scripts/lib/builds.mjs:169`: the comment on what Wrangler does when `preview_urls` is left out may not be true of the installed Wrangler. The refusal is right either way.
- `apps/web/src/demo-door/words.ts:15` says the spec measures each sentence, but the spec keeps its own list of three.
- `.github/workflows/preview.yml:12` now reads thinner than the security document.
- `e2e/na-17.spec.ts` is 1,074 lines.

### Not checked

- The toasts were measured in Chromium with a font of Arial's widths. No real phone and no Roobert file were there; the longest sentence would still be whole in a font 7% wider.
- The comment and the README were drawn on this machine with GitHub's stylesheet, not on GitHub.
- GitHub's settings, and the preview, which has never been deployed.

## Second review: send back

**Verdict: send back** (20 November 2026, the story's second return of two). One must-fix, from the design reviewer: on a phone, two of the three new failure messages of the demo page are cut off before the part that says what to do. The code reviewer approves. The security reviewer found no must-fix and nothing that blocks the first deploy.

Change set: `git diff origin/epic/1-foundations...story/na-17`, about 6,900 lines in 91 files; the fix pass alone is `git diff c0d61c9..9a60335`, about 2,600 lines. Reviewed at head `9a60335` by three new subagents who did not see the build or the builders' notes: a `code-reviewer`, a `design-reviewer` and a `security-reviewer`. The design reviewer opened the live gallery and the local app at 320, 390 and 1440 wide, with touch, keyboard and reduced motion. The security reviewer read only, within its definition.

The orchestrator ran on `2d8ca8f`, which is `9a60335` plus two commits to skill files: `pnpm typecheck`, `pnpm lint`, `pnpm test` (319 tests), `pnpm check` and `pnpm e2e`, all passing. It also settled three things the reviewers could not reach:

- **`queue: max` is real.** GitHub's workflow syntax page documents the `queue` property of `concurrency`: "max: Up to 100 jobs or workflow runs can be pending in the concurrency group." The last two runs of the Acceptance workflow on GitHub, with the key in the file, are green.
- **The gallery's redirect is closed on the internet.** `//example.com/x` and `/na-13//x` answer 404 with no `Location`; `/na-13` answers 308 to `/na-13/`.
- **The must-fix is real.** In the design reviewer's picture at 390 wide the toast reads "This person is not in the demo data right no…".

### Criteria to tests

All in `e2e/na-17.spec.ts`.

| Criterion | Test | Result |
| --- | --- | --- |
| AC1 | "AC1: the epic's pull request links to a preview of the app that holds demo data only" (line 251) | ok. Every run fails if the workflow stops deploying on `epic/**`, if the demo page offers anyone but the ten demo people, or if the door opens for a stranger. The pull request's line, the deploy and the preview are outside the commit: reported in a fast run, required in a recording |
| AC2 | "AC2: each story's evidence videos can be watched on a phone from a link in the pull request" (line 580) | ok. Every run draws the gallery's pages as this commit writes them at phone size. A recording plays and seeks a real video and probes it as H.264 at 1280 by 720 |
| AC3 | "AC3: the board page shows every story's status and evidence links, and changes with each move" (line 727) | ok |
| AC4 | "AC4: merging an epic's pull request moves its stories waiting for acceptance to Done under my name" (line 874) | ok. Every run runs the real script on a demo board against a bare repository: two stories are Done on `accept/epic-1` and `main` is byte for byte as it was. Outside, only a run that a `pull_request` event started, in the job "A merge accepts", with the note written after a successful push, counts. A rehearsal reads as "Only a rehearsal has run", which fails a recording. It cannot pass on a rehearsal or on nothing |
| AC5 | "AC5: a comment `send back NA-<number>: <reason>` …" (line 926) | ok. Same rule as AC4, for `issue_comment` and the job "A comment returns" |

By the product owner's answer A14, criteria 4 and 5 go to acceptance named as not proven before the merge of Epic 1.

No test of stories 1.1 to 1.4 is skipped, deleted or weakened. The twelve tests of the deleted `checks-workflow.test.mjs` are all in `scripts/workflows.test.mjs`.

### Must-fix

1. **Demo page, failure toasts, every phone width: the next step is cut off.** `apps/web/src/demo-door/words.ts:13-15`, `apps/web/src/ui/toast.tsx:35`. "This person is not in the demo data right no…" loses "Load the page again." at 320, 360, 390 and 430 wide (it needs 448 px and has 310 at 390). "The server did not answer as it should. Try …" is cut at 320, 360 and 390. "You are offline. Connect, then try again." is cut at 320. The toast holds one line, leaves after four seconds, and nothing else on the page repeats the words. The words came with the fix for item 15 of the first review; the story's test reads them at desktop size only. Right: each of the three sentences whole at 320 to 430 wide, the next step included, and a test at phone width that fails when one is cut. Pictures: `demo-toast-no-such-person.phone.png`, `demo-toast-server-error.phone.png`, `demo-toast-offline.narrow.png` in the review's scratch folder.

### Security findings

Blocks the first deploy: no. No fault was found that lets a stranger, a fork or a look-alike branch cause a write, reach the Cloudflare token, cross chapters or reset the preview.

Of the first review's seven: 1 (the gallery's redirect) fixed, and confirmed on the internet by the orchestrator. 2 (the token's reach) accepted by the product owner, A12. 3 (sessions) fixed in part: a reset ends every session; the door still has no limit. 4 (database id) fixed. 5 (a session and the acceptance script) closed by the product owner's lock, A13, with the gaps below. 6 (merge by branch prefix) fixed: the branch must be exactly the board's name for the epic, and a fork is refused in both jobs. 7 (notes) in part.

Should-fix, none before the merge:

1. **The deploy's refusal passes `exports` and `preview_urls` without reading them.** `scripts/lib/builds.mjs:130`, `:132`, `:165`, `:174-177`. The installed Wrangler lets an `exports` entry name a transfer from or to another Worker, and `preview_urls: true` gives each version an address of its own. Harmless today: the committed configuration says neither. Right: hold `exports` to exactly the one chapter store and `preview_urls` to `false`, with a test for each.
2. **The build and the deploy share one machine, and the token passes through pnpm.** `.github/workflows/preview.yml:67-80`, `scripts/lib/wrangler.mjs:14`. Build code could leave a process running or rewrite what the last step runs. `docs/SECURITY_PRIVACY.md`, section 6, says the command "hands the token to Wrangler alone", which is not so. Right: build in a job of its own and hand the build over as an artifact; until then, correct the sentence.
3. **The videos of criteria 4 and 5 will show the owner's GitHub login on the public gallery once they are recorded after the real merge.** `scripts/lib/outside.mjs:246-249`, `scripts/lib/acceptance.mjs:65-68`, `e2e/na-17.spec.ts:132`. Rule 5: no real names in videos. Right: assert on the name and show the line with the name left out.
4. **The acceptance step takes a follow-up branch as it finds it,** and on an open pull request runs the epic branch's own `scripts/board.mjs` with the writing token. `scripts/acceptance.mjs:152-158`, `:167-179`, `:96-101`. Both need push rights to this repository. Right: go on with a waiting branch only if it changes `docs/tracker/` alone; run the default branch's copy of the board script.
5. **The demo door still makes sessions without limit.** `apps/worker/src/demo/demo.ts:136-146`. Low; to decide together with Q32.

Notes:

- **The lock of A13 has gaps a text guard cannot close.** `gh api --method=PUT …`, with an equals sign, matches no rule, and neither does `gh api …/comments -f body=…`, a POST by default. In this session `gh` can only read, because the proxy signs no write; another session's set-up may differ. And any pushed branch can carry a workflow that asks for `contents: write`; GitHub's own token could then merge a pull request whose check is green, since the ruleset asks for no approval. Not tried. What closes this is on GitHub's side.
- A merge by anyone with write access accepts under that person's login; only the return job asks for the owner.
- The first gallery function probably still answers at its own deployment address, redirect and all, until that deployment is deleted in the dashboard. Not guessable, not checked.
- A branch name goes raw into one line of the pull request comment (`scripts/acceptance.mjs:126`).
- Any branch named `epic/*` is given the token (A12).

Held: no event text reaches a shell; the job cannot write to `main`; `--force-with-lease` names one follow-up branch at the commit the job saw; the secret is in one job and one step, with no cache and no install scripts; the seed token is random, kept outside the repository, removed and never printed; every chapter route passes `signedIn` and `inChapter`; no secret in any added line.

Not checked by the security reviewer: GitHub's settings (the environment and its secret, the ruleset, who has write access), and the preview, which has never been deployed.

### Should-fix

The orchestrator's choice of what the fix pass takes and what is carried is in the ticket's comment and in `docs/STATE.md`.

Code:

1. `scripts/acceptance.test.mjs:214-243`, `scripts/lib/demo-board.mjs:20-31`. The test that merges two epics' acceptance branches in both orders runs on a board laid out more loosely than the real one, where the last story of one epic and the first of the next are neighbours.
2. `scripts/acceptance.test.mjs:312-344`. Three paths of the write-back have no test: the refused push retried on the path after a merge; a return whose branch conflicts and is run again; and a start from the one-commit clone that `actions/checkout` gives, where every test starts from a full clone.
3. `scripts/acceptance.mjs:176`. A return after the merge, when a second epic was merged meanwhile, is built on a `main` where the story still waits; its pull request and the acceptance's then conflict, and the comment the owner gets does not say to run the job again.
4. `scripts/lib/outside.mjs:181`. The reading looks at the 20 newest runs. Once the workflow is on `main`, every closed pull request and every comment starts one, so the real merge falls out of the window and a later recording says "Only a rehearsal has run", untrue by then.
5. `scripts/lib/outside.mjs:246-249`, `e2e/na-17.spec.ts:921`. After the first real merge a recording of AC4 passes as soon as `accept/epic-<n>` is written, while the board on `main` still shows the stories waiting. A14 names the follow-up pull request as part of the proof.
6. `docs/STATE.md`: lines the change set made untrue (the orchestrator's page).
7. Size: 6,900 lines against a guide of 600. It would have split into five. `e2e/na-17.spec.ts` is 972 lines.

What a person sees:

8. Gallery story page at phone width, video at rest: the still's last line of words lies under the player's controls.
9. Gallery, the logo as a link: 230 by 32, under the guide's 44 by 44 for anything tapped (`scripts/lib/gallery.mjs:145-146`).
10. Board page at phone width: the bold line that says what waits is on the first screen for Epic 1, but the page is ten screens long and Epic 12's heading is eight and a half down. Right, without a line every branch changes: say it in the epic's own heading, for example "(2/4 done, 2 waiting for you)".
11. The comment after a merge (`scripts/lib/acceptance.mjs:68-71`, `:92-106`): the two steps are clear to someone who is not a developer, but the bold first line says the stories "are Done … on the branch" while two presses are still owed. Right: the first line says what is left.
12. `docs/tracker/README.md`, "Acceptance from GitHub": nearly six phone screens; the product owner's two presses are items 3 and 4 of a list that starts with what the job does, and the table's middle column is for builders.

### Nits

- `scripts/lib/outside.mjs:199-208`: a run whose jobs GitHub refuses to list is passed over in silence.
- `.github/workflows/acceptance.yml:11` and `docs/tracker/README.md:61`, `:74`, `:77` say two different things about what a push with GitHub's own token starts.
- No job of `acceptance.yml` sets up Node, while the other workflows pin it.
- A `send back` after a blank line starts nothing and says nothing. A second `send back` for a story already returned fails with the board's own sentence and posts nothing.
- `scripts/check-builds.mjs:99-100`: `@ts-expect-error` where the spec uses a typed cast for the same thing.
- `scripts/lib/gallery.mjs:134-136`, `:151`: more token values copied by hand; commands set at a size outside the type scale.
- Gallery: Tab brings the third video in with the lower side of its focus ring cut. The date is "20 November 2026" where the guide's style is "Fri 20 Nov". The criterion of NA-13 says `pnpm setup` where the video's title says `app:setup`; the criterion is the product owner's text.
- Board page: the first line speaks to two readers as "you"; the four links in the bold line are all named "watch".
- The demo page still says "This is a preview" in the local app.

### The first review's items

- Must-fix: fixed. The write-back goes to `accept/epic-<n>` and pushes nothing to `main`; the test asks for a real merge's run and names a rehearsal as one.
- Code 1 to 7 and 9: fixed, each read by the code reviewer. Code 5 has no test of its own. Code 8 (the two held stories) is carried.
- What a person sees, 10 to 16: 10, 11, 12, 13 and 16 fixed. 14 fixed in another place, which works for Epic 1 (should-fix 10 above). 15 fixed in its words and broken on a phone: the must-fix.

### What holds

- The acceptance tests run the real script against a real bare repository: a second epic's branch, a return after acceptance, three kinds of re-run, and a refused push retried on the epic branch.
- Each chapter on its own: the only new routes read static demo data or sign in demo people.
- The gallery looks like Nucleate at 320, 390 and 1440, plays and seeks by touch and by keyboard, and every link and video takes a focus ring. "Passed · recorded on 20 November 2026" stands above each video.
- The demo page: skeletons that take the room of the ten people, a "could not load" card with one black button, buttons 44 high, and after a failure from the keyboard the keyboard stays on the person pressed.

## First review: send back

**Verdict: send back** (first review, 20 November 2026). One must-fix, from the code reviewer: the test for criterion 4 passes although a real merge would mark nothing Done. The security reviewer found nothing that blocks the first deploy, and the design reviewer approves.

Change set: `git diff 2e34ada...story/na-17`, about 4,600 lines added in some 80 files, reviewed at head `c0d61c9`. Three new subagents reviewed it without the builders' notes: a `code-reviewer`, a `design-reviewer`, and a `security-reviewer`, started for this story because it puts the first things on the public internet and gives a GitHub workflow a Cloudflare token. The design reviewer opened the live gallery at five sizes, played a video per story and read stills of all seventeen. The security reviewer attacked the live gallery with read-only requests, ran the local app and the preview build, and read the installed Wrangler. The preview itself has never been deployed, so nothing was tried against it.

The orchestrator ran on the joined head: `pnpm typecheck`, `pnpm lint`, `pnpm test` (247 tests) and `pnpm check`, all passing.

### Criteria to tests

All in `e2e/na-17.spec.ts`. Each test splits what it proves into what this commit holds, which can fail any run, and what is outside this commit, which a fast run reports and a recording requires (`scripts/lib/outside.mjs`).

| Criterion | Test | Result |
| --- | --- | --- |
| AC1 | "AC1: the epic's pull request links to a preview of the app that holds demo data only" (line 226) | ok. Proven only by a recording, and none can pass before the first deploy and the line in the pull request |
| AC2 | "AC2: each story's evidence videos can be watched on a phone from a link in the pull request" (line 497) | ok. A recording plays and seeks a video on the real gallery |
| AC3 | "AC3: the board page shows every story's status and evidence links, and changes with each move" (line 628) | ok |
| AC4 | "AC4: merging an epic's pull request moves its stories waiting for acceptance to Done under my name" (line 691) | weak. See the must-fix |
| AC5 | "AC5: a comment `send back NA-<number>: <reason>` ..." (line 731) | ok, with limits. Proves the script on a demo board and that GitHub ran the step in a rehearsal. The real job has never run and cannot before the workflow is on `main` |

No assertion of stories 1.1 to 1.4 was loosened, other than the two that tested the demo door's token, which this story's design removed.

### Must-fix

1. **The test for criterion 4 cannot see the criterion fail.** `e2e/na-17.spec.ts:726`, `.github/workflows/acceptance.yml:49-59`, `:112`. The job a merge starts changes the board and then pushes it straight to `main`, which the ruleset refuses. The test asks GitHub only whether the step that runs the script ran, and the rehearsal job carries the same step name on purpose. So a recording passes on a push, and the test would stay green after a real merge that marked nothing Done. Right: the write-back changed so that it can work under the ruleset (the product owner's answers A10 and A11); the test asks GitHub for the write step of a run started by a real merge, and names a rehearsal as a rehearsal on the evidence page; and `docs/TEST_STRATEGY.md:137`, "no video of a criterion exists that does not show the real thing", made true.

### Security findings

None blocks the first deploy. Held: no stranger can cross chapters, reset the preview or reach the Cloudflare token; the deploy refuses anything but the preview's Worker, account, address and environment; the seed token is made per deploy, kept in a file outside the repository and removed; every method but GET and HEAD is refused by the gallery, and nothing outside its bucket can be read; the comment of a `send back` travels through the environment to an argument list and never a shell.

1. **The gallery redirects to any site.** `apps/gallery/_worker.js:78-80`. Reproduced on the live gallery: `//example.com/x` answers 308 with `Location: //example.com/x/`. A phishing aid aimed at the one person who trusts that address; no data is at risk. Right: refuse a path with an empty segment.
2. **The token in GitHub reaches more than demo data.** With its permissions, whatever runs in the deploy step could attach any address of `nucleate.app`, the live link hub among them, to a Worker; the installed Wrangler overrides an existing record without asking when it has no terminal. The deploy command's refusal of any address but `dk.nucleate.app` is what stands in the way. `docs/SECURITY_PRIVACY.md`, section 6, understated this. The product owner accepted it for Epic 1 on 20 November (answer A12); production gets an account of its own before real members exist.
3. **Sessions outlive every reset, and the demo door makes them without limit.** `apps/worker/src/demo/demo.ts:28`, `:131-141`. Low today, when a signed-in person can only read their own demo name.
4. **The deploy's refusal checks a database's name; Wrangler binds by id.** `scripts/lib/builds.mjs:136`. A section named rightly with another database's id would be migrated and reset. Other kinds of binding are not looked at.
5. **A session can make the board say Done through the acceptance script**, by setting the variable that says it runs on GitHub. `scripts/acceptance.mjs:36`. The guard does not see it. And this session's GitHub tools act as the owner's account, so "a comment by the owner" and "merged by the owner" cannot tell the person from a session. The product owner is adding a lock to the settings and the guard himself (answer A13).
6. **A merge accepts by branch prefix.** `.github/workflows/acceptance.yml:34-37`. Any pull request from a branch named `epic/1-<anything>`, merged into `main`, marks every waiting story of Epic 1 Done. The return job does not check that the pull request's branch is in this repository.
7. Notes: the build step can read the token from its parent process; the workflow's concurrency group can drop a waiting acceptance; the gallery's function is deployed from whatever branch publishes videos; epic branches have no ruleset.

### Should-fix

The orchestrator's choice of what the fix pass takes and what is carried is in the ticket's comment and in `docs/STATE.md`.

#### Code

1. `.github/workflows/acceptance.yml:29`. The concurrency group is on the whole workflow, so a third event cancels a waiting accept or return without a trace. The push has no retry.
2. `scripts/acceptance.mjs:62`. A comment that starts `send back` and does not parse ends green with "Nothing changed", and the owner believes the story went back.
3. `e2e/na-17.spec.ts:557-571`, `:608`, `:660-664`. In a fast run, which is the required check, AC2 and AC3 visit every published story on the live gallery inside one 60-second test. A slow gallery, or enough stories, turns the check red for every pull request.
4. `scripts/deploy-preview.mjs:83-90`. From the second deploy on, the reset can reach an edge still on the old version, which refuses the new token: a red run, old data, and a token nobody holds.
5. `scripts/check-builds.mjs:113`. The check proves the policy refuses nothing, which a build with no headers at all also passes.
6. `scripts/board.mjs:72`. Every change writes the minute into the board's page, so any two branches that touched the board conflict there, and a pull request in conflict gets no check.
7. `.github/workflows/acceptance.yml:105-120`. The rehearsal runs on the real board and returns NA-13; it goes red once NA-13 is Done.
8. `scripts/acceptance.mjs:50-54`. A merge accepts the stories of the branch's epic number only. The two held stories, 4.3 and 4.5, built on a later epic's branch, are accepted by no merge.
9. `README.md:50-53` and `.claude/skills/epic-gate/SKILL.md:20-21`, `:30` say things this story made untrue.

#### What a person sees

10. Gallery story page: nothing says a criterion passed or when it was recorded.
11. Gallery `/na-13/`: Markdown backticks are shown raw.
12. Gallery cards and links, and the sign-in screen's demo link: no hover or pressed state.
13. Gallery story page at phone width: the only way back is at the top of a page two and a half screens long.
14. `docs/tracker/board.md`: nothing at the top says what waits for the product owner.
15. Demo page: one toast, "You are not signed in. Try again.", for a server error, for being offline and for a person who no longer exists.
16. The video of NA-13's first criterion shows the sign-in screen as it was before this story moved its demo link.

### Nits

- The same secret-name rule in three places, and the stand-in token written twice.
- `scripts/lib/workflow-files.mjs:67-68`: a folded `run: >` block would escape the test that forbids an event's text inside a command.
- `scripts/board.mjs:83`: "n/m pass" counts criteria that have a recording, not the story's criteria.
- `docs/PREVIEW.md:63` says seven minutes where `docs/TEST_STRATEGY.md:46` says six.
- The gallery's stylesheet repeats token values by hand. Its logo is not a link to the index. A path over 1,024 bytes answers Cloudflare's bare 500.
- The demo page says "This is a preview" in the local app too.
- `e2e/na-17.spec.ts` (765 lines) and `scripts/workflows.test.mjs` (437) are over the 300-line guide. The story is 4,600 lines against a guide of 600; it would have split into five.

### What holds

- **The gallery** looks like Nucleate and works at every size tried. All seventeen videos are H.264 at 1280 by 720, play inline at phone width and can be sought. Nothing private was found in the pages, the list or the stills: demo people only, GitHub addresses with the account left out.
- **The way in to the preview**: the demo page says it is a preview with two invented chapters, lists ten people by chapter and role, and is built from the shared components with tokens only. The sign-in screen is unchanged apart from one line.
- **Each chapter on its own**, reproduced: as a member of Alpha, Beta, a missing chapter and a traversal all answer the same 404.
- **Headers**: the pages' policy allows their own files and `data:` pictures and nothing else, with no inline script; the API sends no-store.
- **The workflows**: least rights per job, actions pinned to commits that match their release tags, no secret outside the one deploy job, and a test file that holds all of it; eighteen deliberate breakages each turned it red.
- **The join with story 1.4**: one GitHub client, one place that tests workflow files, one build check, one inner-run helper.
