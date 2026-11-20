# Review of NA-17: Watch the evidence and accept from my phone

**Verdict: send back** (first review, 20 November 2026). One must-fix, from the code reviewer: the test for criterion 4 passes although a real merge would mark nothing Done. The security reviewer found nothing that blocks the first deploy, and the design reviewer approves.

Change set: `git diff 2e34ada...story/na-17`, about 4,600 lines added in some 80 files, reviewed at head `c0d61c9`. Three new subagents reviewed it without the builders' notes: a `code-reviewer`, a `design-reviewer`, and a `security-reviewer`, started for this story because it puts the first things on the public internet and gives a GitHub workflow a Cloudflare token. The design reviewer opened the live gallery at five sizes, played a video per story and read stills of all seventeen. The security reviewer attacked the live gallery with read-only requests, ran the local app and the preview build, and read the installed Wrangler. The preview itself has never been deployed, so nothing was tried against it.

The orchestrator ran on the joined head: `pnpm typecheck`, `pnpm lint`, `pnpm test` (247 tests) and `pnpm check`, all passing.

## Criteria to tests

All in `e2e/na-17.spec.ts`. Each test splits what it proves into what this commit holds, which can fail any run, and what is outside this commit, which a fast run reports and a recording requires (`scripts/lib/outside.mjs`).

| Criterion | Test | Result |
| --- | --- | --- |
| AC1 | "AC1: the epic's pull request links to a preview of the app that holds demo data only" (line 226) | ok. Proven only by a recording, and none can pass before the first deploy and the line in the pull request |
| AC2 | "AC2: each story's evidence videos can be watched on a phone from a link in the pull request" (line 497) | ok. A recording plays and seeks a video on the real gallery |
| AC3 | "AC3: the board page shows every story's status and evidence links, and changes with each move" (line 628) | ok |
| AC4 | "AC4: merging an epic's pull request moves its stories waiting for acceptance to Done under my name" (line 691) | weak. See the must-fix |
| AC5 | "AC5: a comment `send back NA-<number>: <reason>` ..." (line 731) | ok, with limits. Proves the script on a demo board and that GitHub ran the step in a rehearsal. The real job has never run and cannot before the workflow is on `main` |

No assertion of stories 1.1 to 1.4 was loosened, other than the two that tested the demo door's token, which this story's design removed.

## Must-fix

1. **The test for criterion 4 cannot see the criterion fail.** `e2e/na-17.spec.ts:726`, `.github/workflows/acceptance.yml:49-59`, `:112`. The job a merge starts changes the board and then pushes it straight to `main`, which the ruleset refuses. The test asks GitHub only whether the step that runs the script ran, and the rehearsal job carries the same step name on purpose. So a recording passes on a push, and the test would stay green after a real merge that marked nothing Done. Right: the write-back changed so that it can work under the ruleset (the product owner's answers A10 and A11); the test asks GitHub for the write step of a run started by a real merge, and names a rehearsal as a rehearsal on the evidence page; and `docs/TEST_STRATEGY.md:137`, "no video of a criterion exists that does not show the real thing", made true.

## Security findings

None blocks the first deploy. Held: no stranger can cross chapters, reset the preview or reach the Cloudflare token; the deploy refuses anything but the preview's Worker, account, address and environment; the seed token is made per deploy, kept in a file outside the repository and removed; every method but GET and HEAD is refused by the gallery, and nothing outside its bucket can be read; the comment of a `send back` travels through the environment to an argument list and never a shell.

1. **The gallery redirects to any site.** `apps/gallery/_worker.js:78-80`. Reproduced on the live gallery: `//example.com/x` answers 308 with `Location: //example.com/x/`. A phishing aid aimed at the one person who trusts that address; no data is at risk. Right: refuse a path with an empty segment.
2. **The token in GitHub reaches more than demo data.** With its permissions, whatever runs in the deploy step could attach any address of `nucleate.app`, the live link hub among them, to a Worker; the installed Wrangler overrides an existing record without asking when it has no terminal. The deploy command's refusal of any address but `dk.nucleate.app` is what stands in the way. `docs/SECURITY_PRIVACY.md`, section 6, understated this. The product owner accepted it for Epic 1 on 20 November (answer A12); production gets an account of its own before real members exist.
3. **Sessions outlive every reset, and the demo door makes them without limit.** `apps/worker/src/demo/demo.ts:28`, `:131-141`. Low today, when a signed-in person can only read their own demo name.
4. **The deploy's refusal checks a database's name; Wrangler binds by id.** `scripts/lib/builds.mjs:136`. A section named rightly with another database's id would be migrated and reset. Other kinds of binding are not looked at.
5. **A session can make the board say Done through the acceptance script**, by setting the variable that says it runs on GitHub. `scripts/acceptance.mjs:36`. The guard does not see it. And this session's GitHub tools act as the owner's account, so "a comment by the owner" and "merged by the owner" cannot tell the person from a session. The product owner is adding a lock to the settings and the guard himself (answer A13).
6. **A merge accepts by branch prefix.** `.github/workflows/acceptance.yml:34-37`. Any pull request from a branch named `epic/1-<anything>`, merged into `main`, marks every waiting story of Epic 1 Done. The return job does not check that the pull request's branch is in this repository.
7. Notes: the build step can read the token from its parent process; the workflow's concurrency group can drop a waiting acceptance; the gallery's function is deployed from whatever branch publishes videos; epic branches have no ruleset.

## Should-fix

The orchestrator's choice of what the fix pass takes and what is carried is in the ticket's comment and in `docs/STATE.md`.

### Code

1. `.github/workflows/acceptance.yml:29`. The concurrency group is on the whole workflow, so a third event cancels a waiting accept or return without a trace. The push has no retry.
2. `scripts/acceptance.mjs:62`. A comment that starts `send back` and does not parse ends green with "Nothing changed", and the owner believes the story went back.
3. `e2e/na-17.spec.ts:557-571`, `:608`, `:660-664`. In a fast run, which is the required check, AC2 and AC3 visit every published story on the live gallery inside one 60-second test. A slow gallery, or enough stories, turns the check red for every pull request.
4. `scripts/deploy-preview.mjs:83-90`. From the second deploy on, the reset can reach an edge still on the old version, which refuses the new token: a red run, old data, and a token nobody holds.
5. `scripts/check-builds.mjs:113`. The check proves the policy refuses nothing, which a build with no headers at all also passes.
6. `scripts/board.mjs:72`. Every change writes the minute into the board's page, so any two branches that touched the board conflict there, and a pull request in conflict gets no check.
7. `.github/workflows/acceptance.yml:105-120`. The rehearsal runs on the real board and returns NA-13; it goes red once NA-13 is Done.
8. `scripts/acceptance.mjs:50-54`. A merge accepts the stories of the branch's epic number only. The two held stories, 4.3 and 4.5, built on a later epic's branch, are accepted by no merge.
9. `README.md:50-53` and `.claude/skills/epic-gate/SKILL.md:20-21`, `:30` say things this story made untrue.

### What a person sees

10. Gallery story page: nothing says a criterion passed or when it was recorded.
11. Gallery `/na-13/`: Markdown backticks are shown raw.
12. Gallery cards and links, and the sign-in screen's demo link: no hover or pressed state.
13. Gallery story page at phone width: the only way back is at the top of a page two and a half screens long.
14. `docs/tracker/board.md`: nothing at the top says what waits for the product owner.
15. Demo page: one toast, "You are not signed in. Try again.", for a server error, for being offline and for a person who no longer exists.
16. The video of NA-13's first criterion shows the sign-in screen as it was before this story moved its demo link.

## Nits

- The same secret-name rule in three places, and the stand-in token written twice.
- `scripts/lib/workflow-files.mjs:67-68`: a folded `run: >` block would escape the test that forbids an event's text inside a command.
- `scripts/board.mjs:83`: "n/m pass" counts criteria that have a recording, not the story's criteria.
- `docs/PREVIEW.md:63` says seven minutes where `docs/TEST_STRATEGY.md:46` says six.
- The gallery's stylesheet repeats token values by hand. Its logo is not a link to the index. A path over 1,024 bytes answers Cloudflare's bare 500.
- The demo page says "This is a preview" in the local app too.
- `e2e/na-17.spec.ts` (765 lines) and `scripts/workflows.test.mjs` (437) are over the 300-line guide. The story is 4,600 lines against a guide of 600; it would have split into five.

## What holds

- **The gallery** looks like Nucleate and works at every size tried. All seventeen videos are H.264 at 1280 by 720, play inline at phone width and can be sought. Nothing private was found in the pages, the list or the stills: demo people only, GitHub addresses with the account left out.
- **The way in to the preview**: the demo page says it is a preview with two invented chapters, lists ten people by chapter and role, and is built from the shared components with tokens only. The sign-in screen is unchanged apart from one line.
- **Each chapter on its own**, reproduced: as a member of Alpha, Beta, a missing chapter and a traversal all answer the same 404.
- **Headers**: the pages' policy allows their own files and `data:` pictures and nothing else, with no inline script; the API sends no-store.
- **The workflows**: least rights per job, actions pinned to commits that match their release tags, no secret outside the one deploy job, and a test file that holds all of it; eighteen deliberate breakages each turned it red.
- **The join with story 1.4**: one GitHub client, one place that tests workflow files, one build check, one inner-run helper.
