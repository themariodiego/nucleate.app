# Review of NA-31, story 3.4: submit my work

## First pass (27 November 2026)

Range `016c20d..24fc858` on `story/na-31`. A fresh code reviewer read from git; a fresh design reviewer looked at 320 by 568, 390 by 844, 1024 and 1280 by 800, at 200% and in forced colours, as a holder, the reviewer, another member and a lead, with axe clean on every state (one "incomplete" on the sheet's hover fill, no violation); the orchestrator ran the five checks alone on `7bc5a0c` (code head `24fc858`): typecheck pass, lint pass, 949 tests, 240 browser tests (13.4 minutes), `pnpm check` pass with isolation 129 of 129 and the shell at 156.4 KB of 180.

**Verdict: approved by both reviewers, no must-fix. Returned for one short pass** on the should-fix items below, as for story 3.2: three of them are what this epic's reviews returned stories 3.1 and 3.3 for (the components page, the keyboard on nothing) or what QA returned 3.3 for (a step proven without a close-up).

Criteria: all three proven by their tests (`e2e/na-31.spec.ts:91, 193, 264`), red without the code. The lock is in the store (nothing moves from `in review` yet) and at the route (409 `moved` for a second submission or a give-back); "unless it is sent back" holds truthfully today and its other half is story 3.5's. `reviewerOf` is the one rule of A7, read live (A37). Rule 1 holds: the route sits under the membership check and in the isolation suite with a body; links are kept as given past zod's trim, refused unless `https`, shown as their addresses with `rel="noopener noreferrer"`, nothing fetched; the reviewer told and nobody else; migration `0010` adds one table. The holder alone submits through `can()` and the one table; a task in review counts toward the three held and keeps its holder (S31, sound: a send-back lands in the same hands). Tokens only; one catalogue; the leave guard (S32) with Stay first keeps typed words. Earlier tests adjusted, none weakened; story 3.1's skeleton fix matches the form's change.

### Short pass (taken now)

1. `apps/web/src/tasks/task-form.tsx`: after Cancel, and after the guard's Leave, the Board follows with the keyboard on nothing; hand it to the Board's main as a publish does.
2. The leave guard on a phone (390): "Leave" rises exactly where "Board" was tapped, so a second tap loses the words; keep the second press from landing on Leave (one press per gesture, or room under the buttons).
3. The components page shows nothing of this story: the headed group, the locked sentence, the proof link list, the In review card with its reviewer line under "Rows", the leave sheet (`docs/DESIGN.md` says the card is shown there; story 3.1 was returned for the same).
4. `e2e/na-31.spec.ts:150, :306`: the Send steps prove themselves by "Sent for review." and the focused sentence with no close-up; a film must show the proof, not the press (QA returned story 3.3 twice for this).
5. `apps/web/src/tasks/submit-form.tsx:39`: every per-line refusal says "Every link must start with https://.", also for a 2049-letter link and `https://localhost/x`; one sentence per cause, or a true general one.
6. `apps/web/src/tasks/task-screen.tsx:91`: "Another lead will review it." is shown in no browser test; one step with the chapter's one lead holding a task they published.
7. Words: "Add at most five links." for "At most five links."; the holder's sent page says it twice ("You sent this for review." then "Sent for review. You can change it…"), say it once; a short link breaks mid-word at 320 (`wrap-anywhere`), prefer breaking at the address's own marks.
8. Duplicate links: decide once in the schema (refuse, or keep one).

### Should-fix carried

- Story 3.5: a browser test that a sent-back task's holder can hand in again and the newest submission shows; who approves where `reviewerOf` names nobody, and the "Another lead" sentence then; whether a publisher demoted to member may still review; `reviewerFor`'s three queries per held task on every board read; Approve reuses the locked line's keyboard place and the group pattern.
- Gate: a draft opened by its address waits at 720 as the reading page and the form arrives at 440 (a lead's case; carry the state in the link from "Drafts and suggestions"?); Settings has no leave guard; the hand-in fields are the widest in the app (656 at 1280).

### Nits

`linksIn` exported and used once; `submission.at` told to every member and read by nothing, `HeldState` exported and unused; `Part` branches on `typeof children === 'string'`; `told()` runs `reviewerFor` a second time in the same transaction; the address bar reads the Board's while the guard sheet stands after Back; two demo avatars read "AE".

### Size

About 730 lines of product code against the aim of 400. Separable: the carried items (leave guard with Cancel, the skeleton's room, the reading column, the phone gaps; about 170 lines) as a change before the story. Not split now; noted for the epic report.

## Second pass (27 November 2026)

Range `538c149..678fdc6` on `story/na-31`, the short pass. The same code reviewer read the diff from git; the same design reviewer looked again at 320, 390 and 1280 with axe clean; the orchestrator ran the five checks alone on `737dd9e`: typecheck pass, lint pass, 951 tests, 240 browser tests (13.3 minutes), `pnpm check` pass with isolation 129 of 129 and the shell at 156.7 KB of 180.

**Verdict: approved, In Review → In QA.** No must-fix from either reviewer.

What held: each of the eight items has its test, red before where behaviour changed. Cancel and the guard's Leave hand the keyboard to the Board's main; Stay stands last and with the keyboard, so a second tap on a phone lands on it (DECISIONS S32 now says so); the components page's fifteenth block "Task controls" shows the headed group (`ControlGroup`, a group with a label, no landmark), the locked sentence, the proof list, the In review card and the leave sheet; the Send steps close up on their proof; one refusal sentence per cause; a link given twice is refused by the schema after the trim, `https` still the only scheme and the kept value unchanged; links break at their own marks with the address untouched. One change outside the list: story 3.2's Worker order test resets on its own mocked clock, adjusted and not weakened. Nothing under the chapter's store, the routes, the permissions or the migrations changed.

### Carried

- Story 3.5: the first pass's list (a sent-back task handed in again; who approves where `reviewerOf` names nobody; a demoted publisher; `reviewerFor`'s queries; Approve reusing the locked line's keyboard place and the group pattern); the components page's proof list is `span`s where its words say "a link"; `ofTheList` typed as any string.
- Gate: the draft opened by its address waiting at 720 and arriving at 440; Settings without a leave guard; the hand-in fields' width.
- Story 3.5: the leave sheet's order (Leave, then the primary Stay last) is the reverse of the People change sheet (its primary first, Cancel last); DESIGN.md's Sheet entry should say which habit holds where, so 3.5's sheets follow one rule.
