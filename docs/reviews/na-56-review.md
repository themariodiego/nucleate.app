# NA-56 · Story 8.2 · See the weekly leaderboard

## Third review

**Verdict — approve.** At `46c4398` (base `35c7dfc`; the last correction is `4640e8f..46c4398`), a fresh code reviewer and a fresh design reviewer each approve with no must-fix. The second review's must-fix and its three should-fix are closed; nothing closed before has come open again. All four criteria are proven by their tests, which the correction did not touch. The code reviewer read and ran nothing (its shell is limited to git); the design reviewer drove the local app at 320, 390 and 1440 and measured 108 choices.

**Checks at `46c4398`.** On the build machine: `pnpm typecheck` and `pnpm lint` exit 0, `pnpm test` 1,409 of 1,409 in 104 files, `pnpm check` exit 0 (shell 178.9 KB of 180), `e2e/na-56.spec.ts` 19 of 19 on the pinned browser. GitHub's Checks on [#24](https://github.com/themariodiego/nucleate.app/pull/24) passed at `4640e8f` and were running at this head when this was written.

**The second review's items.**

| Item | State | Evidence |
| --- | --- | --- |
| Must-fix 1, the choice leaves the window | closed | `apps/web/src/ui/stays-in-window.ts:12-36`, used at `apps/web/src/rank/rank-screen.tsx:35`, `:54-58`, `:65`, `:74`; `e2e/na-56.spec.ts:514-568` at 320 and 1440, both ways, pointer and keyboard. In the app, "Show me" keeps the pill at 0 px at all three sizes, the keyboard on it, the toast clear. |
| Should-fix 1, "Find a task" | closed | `apps/web/src/rank/rank-weeks.tsx:78`; `e2e/na-56.spec.ts:585-588`; the keyboard lands on Board's title. |
| Should-fix 2, no-answer words | closed | "No answer. Check your choice." (`apps/web/src/text/rank.ts:47`), whole at 320. |
| Should-fix 3, joined sentences | closed | `words.off(chapter)`, `apps/web/src/text/rank.ts:28`. |
| Nit, skeleton pills | closed | 102 px, as the tabs, at 1440. |

### Must-fix

None.

### Should-fix

Not taken in this story; for the product owner's answer to Q114 and the story that next touches these lines.

1. **"Leave me off" leaves a hole between the two cards** (1440 and 390). The room kept above the choice card is 183 px at 1440 and 90 px at 390 by keyboard or from the page's foot, and up to 313 px and 203 px by pointer near the window's foot; it stays until the next choice or the next reading. Q114 says "about 180 px" and that no room shows at 390: both understate it. `docs/DESIGN.md`, section 3, gaps between cards are 16 or 24. Right is Q114's option B: let the pill rise as far as the page runs out, with the keyboard kept on it; every rule the second review's must-fix rested on still holds.
2. **"Show me" in a small chapter on a window taller than the page moves the pill down** (11 px at 1440×900, 111 px at 1440×1000, 156 px at 1920×1080): the shell's `min-h-dvh` column (`apps/web/src/shell/chapter-shell.tsx:227`) absorbs the margin the hook adds. The pill stays in the window with the keyboard on it. Option B makes this moot.

### Nits

- A re-read after no answer and a later choice are still not ordered (`apps/web/src/rank/rank-screen.tsx:65`, `apps/web/src/use-member-rows.ts:29-32`).
- The hook's margin outlives its reason on a change of tab or a resize (`apps/web/src/ui/stays-in-window.ts:26`); it and `apps/web/src/ui/verified-panel.tsx:84-90` do a like thing in two places.
- "Only you see your XP here." is written twice in the catalogue (`apps/web/src/text/rank.ts:27-28`).
- "out." alone on a line at 320; the own row's initials without a disc; "Leave me off" shown as chosen in an opt-in chapter for a member who never chose.
- The new test does not measure 390.

## Second review

**Verdict — changes needed.** At `58246dd` (base `35c7dfc`; the correction is `a57943b..58246dd`), a fresh code reviewer approves with no must-fix; a fresh design reviewer finds one new must-fix that came with putting the board first. Every item of the first review is closed, save the display-size "−10", left as agreed. All four criteria are proven by their tests; the Rank-off step of AC3 and the no-answer step are stricter than before, and no test was weakened.

**Checks at `58246dd`.** On the build machine: `pnpm typecheck` and `pnpm lint` exit 0, `pnpm test` 1,409 of 1,409 in 104 files, `pnpm check` exit 0 (shell 178.9 KB of 180), `e2e/na-56.spec.ts` 17 of 17 on the pinned browser. GitHub's Checks on [#24](https://github.com/themariodiego/nucleate.app/pull/24) passed at `a57943b` and were running at this head when this was written.

**The first review's items.** Must-fix 1 closed: the board is the first card, its skeleton runs down to the member's own figures, and what differs with the setting comes under them; `e2e/na-56.spec.ts:417-446` measures four states at 320 and 1440. Should-fix 1 to 10 closed (`rankedXpKinds` in `packages/shared/src/xp.ts:47`; `listedOnRank` in `packages/shared/src/rank.ts:57` with `permissions.ts` back to the base; "Top ten this week" always ten rows and "Around your place" its own list; Q113 and two documents name that Rank tells a listed member's corrections). Nits closed, save the "−10".

### Must-fix

1. **Choosing "Show me" pushes its own control out of the window** (320, 390 and 1440; keyboard and pointer). The board's list comes back above the choice card and the radio that has the keyboard ends at 1043 px in a 568 px window at 320 (1263 in 844 at 390, 1278 in 900 at 1440); only the toast is on screen. "Leave me off" moves the other way, 74 px up at 390 and 167 px at 1440, from under the pointer. `docs/DESIGN.md`, section 4, Toast, Room ("The page keeps whatever the keyboard is on 96 pixels clear of the window's bottom edge"), and section 8. Right: keep the chosen pill where it stands in the window when the board above it grows or shrinks, and a test that chooses both ways in a full chapter at 320 and 1440 and measures the pill's place before and after.

### Should-fix

To take in the same correction.

1. **"Find a task" leaves the keyboard on the body** (empty week, 320 and 1440): `document.activeElement` is `<body>` after Enter. Section 4, "Where the keyboard goes when its control leaves". Right: pass `state: { pressed: true }` as the other in-content buttons do.
2. **"No answer. Choose again." after the choice was kept** (`apps/web/src/text/rank.ts:47`, `apps/web/src/rank/rank-screen.tsx:57-59`): Rank is read again and may show the new choice while the toast asks to redo it. Right: words that fit both outcomes, such as "No answer. Check your choice.".
3. **Two catalogue sentences joined in the component** (`apps/web/src/rank/rank-weeks.tsx:137`). One entry in `apps/web/src/text/rank.ts`.

### Nits

- The skeleton's week pills are 100 px wide and the tabs 102 at 1440; "Last week" shifts 2 px.
- The own row's dividers and rounded fill; with no photo the initials lose their disc (legible, acceptable).
- The choice hint leaves "out." alone on a line at 320; in an opt-in chapter "Leave me off" shows as chosen for a member who never chose.
- `apps/worker/src/chapter/rank.ts:36` runs past 120 columns; `loaded.refresh()` and a later choice are not ordered (`rank-screen.tsx:59`).
- `docs/GAMIFICATION.md:72-77`: "final" was taken out of the rule instead of noting the difference under "As built".

## First review

**Verdict — changes needed.** At `d4bc44c` (base `35c7dfc`), a fresh code reviewer approves with no must-fix; a fresh design reviewer finds one must-fix. All four criteria are proven by their tests. The code reviewer read and ran nothing (its shell is limited to git); the design reviewer drove the local app at 320, 390 and 1440 in fourteen states.

**Checks at `d4bc44c`.** On the build machine: `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm check` exit 0 (shell 178.9 KB of 180; Rank's screen in its own 2.9 KB chunk), `e2e/na-56.spec.ts` 15 of 15 on the pinned browser. GitHub's Checks on [#24](https://github.com/themariodiego/nucleate.app/pull/24) were running when this was written.

**Criteria.**

| Criterion | Test | Proves it |
| --- | --- | --- |
| AC1, top ten, then my place with the people just above and below | `e2e/na-56.spec.ts:132`, fourteen people, own place 13th; edges in `packages/shared/src/rank.test.ts` | yes |
| AC2, starts again on the chapter's first day, last week viewable | `e2e/na-56.spec.ts:183`; time zone and a Thursday start in `apps/worker/src/api/rank.test.ts:157` | yes |
| AC3, follows the chapter's setting; not taking part means not listed and only own numbers | `e2e/na-56.spec.ts:235`; `apps/worker/src/api/rank.test.ts:238` | yes |
| AC4, same XP shares a place | `e2e/na-56.spec.ts:303`, 1st, 1st, 3rd | yes |

**Isolation and privacy.** Both routes sit under the chapter's membership check (`apps/worker/src/api/api.ts:122`) and reach only that chapter's store; both are in the isolation suite. Rank leaves focus XP out for everybody; places are counted among listed members only, so leaving Rank leaves no gap; the API says nothing about a member who is not listed. A Worker test compares what a lead and another member read before and after an hour of focus.

**Earlier tests that changed**, none weakened: the counts in `chapter-store.test.ts` (one table, one migration), added checks in `isolation.test.ts` and `permissions.test.ts`, `e2e/support/gamma.ts` gains `joined`, and `e2e/na-25.spec.ts` moves its empty-place steps from Rank to Growth.

### Must-fix

1. **Rank jumps as it loads in a chapter with Rank off** (320 and 1440). The first card's skeleton always draws the member's choice; with Rank off one sentence replaces it, the card shrinks from 284 to 188 px at 320 (281 to 185 at 1440) and the second card moves up 96 px on every visit. `docs/DESIGN.md`, section 4: "A skeleton takes exactly the room of what replaces it, so that nothing moves". Right: keep the shape of the last reading, as Focus does for its task choice, or keep the choice's room in the off state; and a test that measures the off case, since the story's own measures only the opt-out case.

### Should-fix

To take in the same correction.

1. **Corrections can be worked out from Rank** (`docs/handoff/questions.md`, Q113). The weekly figure less the awards the feed shows is a member's corrections for the week; until now a correction was told only to its member and to the leads (`docs/ARCHITECTURE.md`, story 8.1; `docs/SECURITY_PRIVACY.md`). Q113 says only "A correction counts". Name the disclosure in Q113 and in the two documents so that the product owner decides it knowingly.
2. **Focus is left out by a deny-list** (`apps/worker/src/chapter/rank.ts:22`, `ne(xpLedger.kind, 'focus')`). A private kind added later would go onto Rank by default. Right: an allow-list of the kinds that may be ranked, beside `xpKinds` in `packages/shared/src/xp.ts`.
3. **A second decision function beside `can`** (`packages/shared/src/permissions.ts:195`, `listedOnRank`), against rule 9. Make it an action of `can`, or, if it is not a permission, move it to `packages/shared/src/rank.ts` and correct `docs/ARCHITECTURE.md`.
4. **Words built in the component** (`apps/web/src/rank/rank-weeks.tsx:39-40`): `${words.you} · ` and the literal "XP". They belong in `apps/web/src/text/rank.ts`.
5. **"Top ten this week" names a list of 11 to 13 rows** when the member's neighbours touch tenth place (`apps/web/src/rank/rank-weeks.tsx:61`, `packages/shared/src/rank.ts:81`). Name the list for what it holds, or keep "Around your place" as its own list.
6. **The member's choice comes before the board** at 320 and 390: not one row of the board is above the bar, and two black pills compete. `docs/DESIGN.md`, section 1, "One thing per screen". Right: board first, the choice in a quieter card under it.
7. **The same thing said twice**: the empty week ("Finished work this week takes you a place." and the empty state, with no way to the Board; section 4 asks for one button for the first step), and the off and opted-out states ("Only you see your own XP" in both cards).
8. **Words**: "takes you a place" and "You took no place last week." are not plain English; the member's hint says "members who choose it" where the lead's setting says "opt in". One word per thing (section 7).
9. **The member's own row hardly stands out** (canvas fill on white, about 1.04 to 1) and its fill runs 12 px past the list's dividers.
10. **The Rank row is not on the components page.**

### Nits

- A tie at 320: "Your place, shared" pushes "1st" under the XP figure, and the head is then 82 px taller than its skeleton.
- No visible label parts the top ten from "Around your place".
- Below nought, a display-size "−10" heads the card; "Encourage, never shame" (section 7).
- When no answer comes to the choice, the old one is shown though the server may hold the new one; reading Rank again would show what is true (`apps/web/src/rank/rank-screen.tsx:71-73`).
- Last week's board is computed live, so a change of the week's first day or of the time zone changes it; `docs/GAMIFICATION.md:72-77` calls it final.
- `e2e/na-56.spec.ts:188-197` can fail if UTC midnight falls between two of its lines.
- The 14-day "new" mark of `docs/GAMIFICATION.md:75` is not built; Q113's "Meanwhile" should say that the document states it as a rule.
- Size: about 600 product lines, at the guide's limit.
