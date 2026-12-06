# NA-51 · Start a focus session

**Verdict — send back, first review.** At `2be6ba7` (the code of `story/na-51`; the branch's later commits change documents and the board alone), the fresh code reviewer approved all four criteria with no must-fix. The fresh design reviewer found one must-fix: the keyboard is left on the page's body when the control it was on is taken away. The checks of step 6 were not run, because a must-fix stands.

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
