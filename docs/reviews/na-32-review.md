# Review of NA-32, story 3.5: review submitted work

## First pass (27 November 2026)

Range `d256b83..99681f1` on `story/na-32`. A fresh code reviewer read from git; a fresh design reviewer looked at 320 by 568, 390 by 844, 1024 and 1280 by 800, at 200% and with forced colours emulated, as the reviewer, the holder, a coordinator and a lead on their own task, with axe clean on every state; the orchestrator ran the five checks alone on `5301465` (code head `99681f1`): typecheck pass, lint pass, 966 tests, 244 browser tests (13.8 minutes), `pnpm check` pass with isolation 134 of 134 and the shell at 157.9 KB of 180.

**Verdict: approved by both reviewers, no must-fix. Returned for one short pass** on the should-fix items below, as for stories 3.2 and 3.4: one touches a criterion's proof and four change what a film of a review will show.

Criteria: all four proven by their tests (`e2e/na-32.spec.ts:109, 171, 251, 337`), red before the code; the In review column stands by the newest submission's time; the holder, a coordinator and a lead on their own task get 403 at the store, every role in the permissions test; 50 XP once, held by the ledger's unique index (a second approve is 409); the holder told, the reviewer's 5 XP quiet; after a send-back the holder hands in again and the newest submission shows. Rule 1 holds: the review and feed routes sit under the membership check and in the isolation suite with bodies; the feed and the ledger are told to the chapter's members alone; migration `0011` adds one table. `can(actor, 'review-tasks', task)` is the one check (A38); a demoted publisher reviews nothing; the two moves are of the one table, and a move's method asks for its own `from` state beside it. One place for the XP rules; an entry per award; a later change of the chapter's settings leaves an award its value. Earlier tests adjusted, none weakened.

### Short pass (taken now)

1. `e2e/na-32.spec.ts:362`: criterion 4 says "with my comment at the top" and the test passes with the comment anywhere; assert that "Changes asked by …" precedes "Why it matters".
2. The sent-back comment is drawn exactly like "Why it matters" (same heading, same body); set it apart as "What done looks like" is (a tint with the tag's unseen edge), so the holder's next thing to do reads as new.
3. A done task loses "What was done" and "Proof": the evidence that was reviewed is gone from the page. Keep the last submission on a done task.
4. A reviewer's Home says "You have 10 XP." with no reason on screen, since the fast-review XP is credited quietly and the feed lists approvals alone; against the rule that XP is shown with its reason. A feed row, or a line in the member's own card, that says "5 XP for a fast review of “…”", told to the reviewer at least.
5. Approve is final with no Undo and nothing says so; add "This cannot be undone." to the consequence line. The correction of a wrong approval is a question for the product owner (below).
6. `apps/web/src/text.ts:565`: `settings.when` duplicates `text.when` (rule 9, carried from 3.3); `settings/history.tsx` and `settings/waiting.tsx` read `text.when` and the copy goes.
7. `apps/web/src/feed/feed-card.tsx:5` and `notifications-card.tsx`: `Bar` and `NotLoaded` imported from a screen in two files now; move them into `ui/` (the carried smell, also in `skeleton.tsx` and `board-screen.tsx`).
8. `feed-card.tsx:19`: `FeedRow` exported for a second use that does not exist; fold it in, or show the feed row on the components page.
9. `apps/worker/src/chapter/xp.ts:35`: a raw `sql` filter where every other query uses `and(eq(), eq())`.
10. Home's place card still says "Your tasks, your week and the feed will be here." while the Feed card stands below; drop "and the feed".
11. `docs/TEST_STRATEGY.md`: one line, never run a spec while the suite runs (two trace-file deaths cost the builder a round).

### Should-fix carried

- Story 3.6 (activity): a sent-back comment disappears for a new holder when a lead reassigns the task, since the newest event is no longer the send-back; the activity should keep it, with the send-back history and the done task's submissions.
- Gate: `told` still asks per-task queries (`approved`, `sentBack`, `givenBack`); `tasksFor` reorders in-review rows by index swapping, one comparator reads simpler; `tasks.ts:412` has a `from` check beside a `canBecome` that is then always true; a person should glance once at the contrast-theme look of the red error field and the tinted box, which this container's Chromium does not paint.
- Product owner: a wrong approval has no correction and no Undo (ENGINEERING section 5); "Correction by a lead" needs a ledger kind of its own, since the once-per-task index blocks a second `task-approved` row. Two different reviewers can each earn 5 XP on one task (one sends back fast, another approves fast), within A39's words.

### Nits

"Ask for changes" appears three times in one group at 320; the Board card shows the size without its XP where the page shows both (as 3.2 built it).

### Size

About 620 lines of product code against the aim of 400. Separable: the ledger with approve and send-back, then the feed (about 190 lines), with the `reviewers` once-per-board change (about 60) before either. Not split now; noted for the epic report.

## Second pass (27 November 2026)

Range `cc3f65b..fd27790` on `story/na-32`, the short pass. The same code reviewer read the diff from git; the same design reviewer looked again at 320, 390 and 1280 with axe clean; the orchestrator ran the five checks alone on `c7bfb4b`: typecheck pass, lint pass, 966 tests, the browser suite 243 of 244 in 13.5 minutes with the one failure in the demo inbox test's setup (a 409 starting a fresh chapter, the known short-name collision; it passed alone), `pnpm check` pass with isolation 134 of 134 and the shell at 158.1 KB of 180.

**Verdict: approved, In Review → In QA.** No must-fix from either reviewer.

What held: each of the eleven items has its test; criterion 4's comment is now asserted at the top and apart (its box above "Why it matters", its tint as "What done looks like"); a done task keeps its last submission, told to the same readers as before; the reader's own awards (`mine`) come from the ledger filtered by the actor behind the door, joining tasks alone; `Bar` and `NotLoaded` moved verbatim into `ui/` with fourteen importers repointed and no copy left; one `text.when`; the one earlier test changed (story 2.7's place-card sentence) adjusted, not weakened.

### Carried

- Story 3.6: a sent-back comment should stay visible after a reassign, with the send-back history and a done task's submissions in the activity.
- Gate: two components named `Bar` in `apps/web/src` (the phone's bottom bar in `shell/navigation.tsx`; rename it); `told`'s per-task queries; the in-review comparator; the redundant `from` check beside `canBecome`; a person's glance at forced colours.
- Product owner: a correction for a wrong approval, which needs a ledger kind of its own; two reviewers can each earn 5 XP on one task (within A39).
- Epic 4: the awards under "You have N XP." carry no time.
