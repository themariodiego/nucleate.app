# NA-56 · Story 8.2 · See the weekly leaderboard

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
