# NA-51 · Start a focus session

**Verdict — approved for QA, second review.** At `f730764` (code `6206a52`), a fresh code reviewer and a fresh design reviewer both approved with no must-fix. The first review's one must-fix is closed, by code and by three browser tests that fail without it, and the design reviewer saw it closed in the real flow. All four criteria have a real test.

| Criterion | Test | Second code review |
| --- | --- | --- |
| AC1 | `AC1: from any screen I start a session on my own words or one of my tasks, for 25, 50 or 90 minutes or with no limit @phone` (`e2e/na-51.spec.ts:89`) | ok. "From any screen" is read as the Focus place in the rail and the bar, pressed from Board and from a task's page; Home's own question is not built (Q93, open). |
| AC2 | `AC2: the session screen shows the orb, the time, Pause and End, and nothing else @phone` (`:163`) | ok. Every word of the page is held, and no navigation, banner, link or textbox. The card also carries the state word and what the member is working on. |
| AC3 | `AC3: after a reload, and on another device, my session is still running with the right time @phone` (`:242`) | ok. The other device is the same page with cookies and storage cleared, a phone's window and a new sign-in link. |
| AC4 | `AC4: a session left running stops after four hours and asks me how long I really worked @phone` (`:282`) | ok. Proven for a session with no limit only; one with a length is complete at its length and is never asked (Q95, open). |

**The must-fix of the first review, closed.** Both session cards stand in the shared `KeyboardPlace` (`apps/web/src/focus/session-screen.tsx:199` to `219`). The tests: `e2e/na-51.spec.ts:380` (keyboard on Pause, the time runs out, End has it) and `:396` (keyboard on Pause or on End, four hours, the menu has it). The design reviewer ran it by keyboard in the real app at 1440 by 900 and 390 by 844: a whole session of 25 real minutes ends with the keyboard on End, also after Pause and Resume by Enter; a session that stops at four hours on a screen opened by its address gives the keyboard to the menu "How long did you really work?", and to the card's title after a reload of the screen Start led to. Never `<body>` in twelve runs. Screenshots: `test-results/design/na-51-second/`.

**The checks, on `f730764`.** Run by the orchestrator on the build machine: `pnpm typecheck` and `pnpm lint` passed; `pnpm test` passed, 1,333 tests in 95 files; `pnpm check` passed (backlog 30 of 30 Must Have, the database, isolation, the builds and the budgets); the story's spec passed 14 of 14 on the pinned browser. The whole browser suite is GitHub's run on the same commit, because this machine starts a newer browser than the pinned one (see "The machine" below): [Checks on #16](https://github.com/themariodiego/nucleate.app/actions/runs/47722512132/job/146313193680) passed, 1,154 browser tests in 39.4 minutes, with lint, types, the unit and Worker tests, the database, the backlog check and the budgets. An earlier run, on the correction's commit `6206a52`, had 1,153 passed and one failed: `e2e/event-promotion-recovery.spec.ts:130` on desktop, whose own request to the local app ended with `read ECONNRESET`. It is a test of Epic 6, the story changes nothing under Events, and it passed in the phone project of that run and in both projects of the run on `f730764`. The builder's own whole-suite run on this machine also saw `e2e/wrap-notification-budget.spec.ts:36` fail once and pass on the next run and six times alone.

## Should-fix after the second review

None blocks. The builder may take them in a later story of this epic.

From the code review:

1. `apps/web/src/focus/session-screen.tsx:41` to `43` — the read after a sleep does nothing in a window that is not in front, the case the card was kept visible for (Q94): `guard.check` returns at once when the window is away (`apps/web/src/tab-member.ts:82`), and line 42 has already spent the one ask for that reading. `docs/ARCHITECTURE.md:208` says "once for each reading" with no such limit, and `e2e/na-51.spec.ts:449` tries the window in front only. Do not spend the ask when no read started, or say the limit in the document.
2. `apps/web/src/focus/use-focus.ts:36` with `session-screen.tsx:43` — when that read fails in a window in front (a network not yet back after waking), the session card gives way to "could not be loaded" with nobody pressing anything, and the keyboard is on `<body>` if it was on the card. A failed read that the tick asked for should leave the last verified card standing, or ask again.
3. `docs/DESIGN.md:166` — "when the card gives way to the four-hour question, its menu does" is true only for a screen opened by its address. Reached by Start, and after a reload of that screen, the title takes the keyboard. Say both, and add a test that starts by the form, puts the keyboard on Pause and lets 240 minutes pass.
4. `apps/web/src/focus/session-screen.tsx:58` to `67` and `focus-screen.tsx:117` to `121` — no test makes a change go unanswered, so the "That did not work…" line is held by nothing (NF7).
5. `apps/web/src/focus/focus-screen.tsx:49` with `use-focus.ts:29` — what is typed in "What are you working on?" is lost when a check on return to the tab fails and Try again is pressed, and on a reload (NF7: nothing typed is lost).
6. `e2e/na-51.spec.ts:137` — `closeUp(myTasks(page)).selectOption(…)` names the menu that is pressed, which is gone when the step rests on the session card. Name only what proves the step.
7. Size — about 1,500 changed lines of source and 1,100 of tests in 45 files, the migration snapshot apart, against an aim of under 400 and a limit of about 600. The correction added 222.

From the design review:

8. Focus, loading then filled, a member who holds a task, on the first open in a tab and on every reload — the skeleton is 94 px shorter than the form, so the pills and Start session drop when the answer comes. On a return in the same tab it now matches to the pixel. After a task is given back the skeleton is 94 px too tall, once. `sf8-first-open-skeleton.phone.png`, `sf8-form-with-task.phone.png`.
9. Session, a change with no answer, where the card fills the window — the card no longer moves, but the line hangs under it with no room of its own: at 320 by 568 with a label of four lines it ends on the window's bottom edge, and at 844 by 390 it is wholly under the fold. Keep 16 px under the line and bring it into view when it comes. `sf9-no-answer-tall-card.narrow.png`, `sf9-no-answer-tall-card.landscape.png`.
10. Focus, empty form, 320 by 568 — Start session is half under the bar as the page opens, and wholly under the window's foot for a member who holds a task. `focus-form.narrow.png`.
11. Focus, words typed — the field is one fixed line, so 80 letters show as about 30 and an ellipsis. The growing one-line field of a task's title is the right one.
12. Between Focus and the session — three pictures pass before the session: the form's skeleton, a bare empty window (about 300 ms locally), the session's skeleton. One skeleton, the session's, from the press to the session.
13. Session, could not be loaded — the card stands with no shell and offers only Try again. A second, quiet way out.

Nits that stand: the two sentences of "could not be loaded" say one thing twice, and say "focus session" where the rest says "session"; "That did not work." says less than the app's other no-answer lines; "Save time" reads as the idiom; End blinks grey while a pause is under way; the skeleton's pill for Start session is 159 px where the button is 148; `pending` and a change's `name` are `string` (`use-focus.ts:31`, `:57`); the pause and resume handlers are the same six lines twice (`apps/worker/src/api/focus.ts:39`); `removeWrap` now drops `focus_sessions` too (`apps/worker/src/api/migration-fixtures.ts:1`); `heldTasks` is a module-level map that is never emptied (`focus-screen.tsx:132`); a start refused with no task picked and no session to go to says nothing (`focus-screen.tsx:70`); one condition is written two ways (`focus-screen.tsx:179`, `session-screen.tsx:254`); `sessionMinutesPassSchema`, the local test helper's body, lives among the product's contracts (`packages/shared/src/focus.ts:117`).

Not looked at in the second design review: forced colours and the four accents, which the first review measured and the correction did not touch, and the pill choice on the components page. Everything was judged in the Arial fallback.

## First review

**Verdict — send back.** At `2be6ba7` (the code of `story/na-51`; the branch's later commits change documents and the board alone), the fresh code reviewer approved all four criteria with no must-fix. The fresh design reviewer found one must-fix: the keyboard is left on the page's body when the control it was on is taken away. The checks of step 6 were not run, because a must-fix stands.

| Criterion | Test | Code review |
| --- | --- | --- |
| AC1 | `AC1: from any screen I start a session on my own words or one of my tasks, for 25, 50 or 90 minutes or with no limit @phone` | ok. Started from Board and from a task's page, on words and on a held task, at all four lengths, each with its time read. It holds on the reading that the Focus place in the rail and the bar is "from any screen"; Home's own question is not built (Q93, open). |
| AC2 | `AC2: the session screen shows the orb, the time, Pause and End, and nothing else @phone` | ok. Every word of the page and the roles navigation, banner, link and textbox are held. The card also carries a state word ("Focusing") and what the member is working on. |
| AC3 | `AC3: after a reload, and on another device, my session is still running with the right time @phone` | ok. The other device is the same browser context with cookies and storage cleared, a phone's window and a new sign-in link. |
| AC4 | `AC4: a session left running stops after four hours and asks me how long I really worked @phone` | ok. Proven for a session with no limit only: one with a length is complete at its length and is never asked (Q95, open). |

## Must-fix

1. **The keyboard goes to nothing when its control leaves** (design; `apps/web/src/focus/session-screen.tsx`). When the time runs out while the keyboard is on Pause, where it stays after any Pause or Resume by keyboard, Pause is taken away and `document.activeElement` is `<body>`: no ring, Enter does nothing, nothing is said. One Tab then reaches End. Measured in the real flow at 1440 by 900 and 390 by 844 (Focus by keyboard, Start by Enter, Tab to Pause, wait). `docs/DESIGN.md`, section 4, "Where the keyboard goes when its control leaves": the keyboard goes to what now stands in that place, which is End. The same happens at four hours when the session screen was opened by a reload or by its address (AC3's way in) and the keyboard was on Pause or End: body, where the new card's title or its menu should take it. Arriving by Start it is right. Screenshots: `test-results/design/na-51/kbd-timeup-after.desktop.png`, `session-timeup-live.phone.png`, `session-stopped-live.phone.png`.

## Should-fix

From the code review:

1. `e2e/na-51.spec.ts:131` — the step presses End inside itself (line 141), so it rests on the Focus form and the proof (the task's title as the heading, the time counting up from 0:00) is never rested on in a close-up. End the session after the step, as the loop at lines 154 to 156 does.
2. `e2e/na-51.spec.ts:107` — the step's proof is four pills, but it names only "25 minutes"; a close-up centred there will probably cut "50 minutes" and "No limit". Name the radiogroup (`lengths(page)`).
3. `e2e/na-51.spec.ts:258` — the step names nothing, in a phone-sized window that takes 333 of the frame's 1280 pixels. Name Home's title with `closeUp`.
4. `e2e/na-51.spec.ts:320` — the chosen answer "1 hour 30 minutes" is named, then the screen leaves in the same step. Make the choice a step of its own and the saving the next.
5. `apps/web/src/focus/session-screen.tsx:26` — the page counts with `performance.now()` between two readings and reads again only on focus, visibility or a press. The reviewer is not sure this is wrong and did not look it up: if that clock stands still while a device sleeps and no focus or visibility event follows the wake, a session left running overnight shows a time that is behind until the next press. Wanted: a tick that notices the wall clock ran far ahead of the steady one and reads again, or a note of where this was looked up.
6. `apps/web/src/focus/focus-screen.tsx:83` — `maxLength={80}` is a raw number beside the shared limit. Use `focusLimits.label` from `@nucleate/shared/focus`, as `task-form.tsx:212` uses `taskLimits.title`.
7. Size — 1,427 changed lines of source in 27 files, plus about 1,000 lines of tests, against an aim of under 400 and a limit of about 600 (`docs/ENGINEERING.md`, section 3). The commits show the seams: the store and routes (`1b7e5d7`), the page's counting rule (`acda365`), the pill choice (`6f2aff7`), the screens (`25fc64d`). The pill choice with the colour choice's rewrite should have been a change of its own before the story.

From the design review:

8. Focus, loading then filled, for a member who holds a task — the skeleton has no room for "Or pick one of your tasks", so the card grows by 94 px and the pills and Start session drop by 94 px when the answer comes. A skeleton takes exactly the room of what replaces it. `focus-loading.phone.png`, `focus-tasks.phone.png`.
9. Session, a change with no answer — "That did not work. Check your connection and try again." adds two lines under the buttons, and the centred card jumps up 30 px on a phone (21 px on a computer). Keep the line's room, as the four-hour card does, or anchor the card. `session-notsent.phone.png`.
10. `docs/DESIGN.md`, section 5, says "Pause, quiet", but Pause is drawn as a secondary button, which is the right screen. Correct the guide's word to "secondary".
11. Focus, empty form, 320 by 568 — Start session is under the bar as the page opens. The main action should be seen without scrolling on the narrowest phone. `focus-kbd-field.small.png`, `focus-tasks.small.png`.
12. Focus, words typed — the field is one fixed line, so 80 letters show as about 30 with an ellipsis. Use the growing one-line field of a task's title. `focus-filled.phone.png`.
13. Focus pressed while in a session — three pictures pass in under a second before the session (the form's skeleton, an empty window, the session's skeleton), and the last two also after Start, although the server has just answered with the session. `flow-focus-while-in-session.phone-2.png` to `-4.png`.
14. Session, load failed — the card stands with no shell and offers only Try again. Add a second, quiet way out, such as a link to Home. `session-failed.phone.png`.

## Nits

- Session, load failed: the title and the sentence say one thing twice; the same sentence is shown on Focus to a member with no session; "focus session" here, "session" everywhere else.
- "That did not work." says less than the app's other no-answer lines ("No answer. Save again.").
- Four-hour card: "Save time" reads as the idiom; "Save this time" or "Keep this time" says what will happen.
- Pause or Resume under way: End turns grey for as long as the request takes, so the primary button blinks on every pause.
- Focus skeleton: the grey pill for Start session is 159 px wide on a phone where the button is 148.
- `apps/web/src/focus/use-focus.ts:31` and `:57`: `pending` and a change's `name` are `string`; a union of the four moves would let the compiler hold the comparisons in `session-screen.tsx`.
- `apps/worker/src/api/focus.ts:39`: the pause and resume handlers are the same six lines twice.
- `apps/worker/src/api/migration-fixtures.ts:2`: `removeWrap` now drops `focus_sessions` as well; the name no longer says what it removes.
- `apps/web/src/app.tsx:381` and `apps/web/src/shell/chapter-shell.tsx:282`: on a reload of the session's address the window is empty while the chapter is asked for and the screen's code arrives; the skeleton comes after. Deliberate (`2be6ba7`); see should-fix 13.
- The story branch took a merge of the epic branch during the review (`a49adff`: `docs/ORCHESTRATION.md`, `docs/STATE.md`, `docs/handoff/questions.md`). All code is as reviewed. `git diff 9d811ff...story/na-51` now shows those documents as if they were the story's.

## What holds

The design reviewer looked at Focus and the session at 390 by 844, 1440 by 900 and 320 by 568, in every state it could reach, and at the pill choice on the components page. Tokens only, no colour outside the palette, one primary button on each screen. The skeletons of the empty form and of the session card match to the pixel. Contrast near the orb is 6.2 to 1 for the soft ink and over 20 to 1 for the heading under all four accents. Every target is 44 px or more. Long labels and a 70-letter word wrap inside the card at 320, and `1:05:00` fits there. The orb and all transitions are still under reduced motion, a chosen pill is underlined under forced colours, and the keyboard goes to the title after Start and after End. Everything was judged in the Arial fallback.

## The machine

The Chromium this machine starts is 158, where Playwright pins 153. Eleven desktop tests of Epic 6 fail on it with or without this story (`docs/STATE.md`, "Needs a human"). GitHub's Checks on the draft pull request [#16](https://github.com/themariodiego/nucleate.app/pull/16) are the regression run for this story, and an approval waits for them.
