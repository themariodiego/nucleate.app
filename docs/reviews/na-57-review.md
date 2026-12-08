# NA-57 · Story 8.3 · See my level, streak and milestones

## First review

**Verdict — approve.** At `d954868` (base `6e3037f`), a fresh code reviewer and a fresh design reviewer each approve with no must-fix. All three criteria are proven by their tests. The code reviewer read and ran nothing (its shell is limited to git); the design reviewer drove the local app at 320, 390 and 1440 in sixteen states.

**Checks at `d954868`.** On the build machine: `pnpm typecheck` and `pnpm lint` exit 0, `pnpm test` 1,424 of 1,424 in 106 files, `pnpm check` exit 0 (shell 179.0 KB of 180), `e2e/na-57.spec.ts` 11 of 11 on the pinned browser. A first run of `pnpm check` stopped when its own preview was refused a connection while the design reviewer started the local app; run alone it passes. GitHub's Checks on [#25](https://github.com/themariodiego/nucleate.app/pull/25) were running when this was written.

**Criteria.**

| Criterion | Test | Proves it |
| --- | --- | --- |
| AC1, level from all the XP earned, and how far to the next | `e2e/na-57.spec.ts:177`: level 1 with 50 to go, focus XP counted, a lead's +144 to level 3 with 150 to level 4, unchanged after 21 days | yes |
| AC2, a streak for every week with an approved task or a session; a missed week resets it quietly | `e2e/na-57.spec.ts:213`: a task alone and a session alone each count, 3 with this week, 0 after 14 empty days with no word of loss; week boundaries kept three days from the run | yes |
| AC3, five milestones | `e2e/na-57.spec.ts:251`: each turns Earned through its real source | yes |

**Isolation and privacy.** `GET /api/c/:chapter/progress` runs the membership check, then the expected-member check (412), and reads only its own chapter's store (`apps/worker/src/chapter/chapter-store.ts:1504-1515`); it is in the isolation suite. The route takes no member id, so a lead reads their own progress and nobody else's. `apps/worker/src/api/progress.test.ts:529-558` shows that what a lead and another member read is the same before and after a member's focus time. No second record: milestones are read from the ledger's kinds and from a playbook's first version.

**Earlier tests that changed**: one route added to the list in `apps/worker/src/isolation.test.ts`; nothing weakened.

### Must-fix

None.

### Should-fix

Not taken in this story; for the story that next touches these lines.

1. **The card imports its words past the one catalogue** (`apps/web/src/profile/progress-card.tsx:13`): every other lazy area is exported from `apps/web/src/text.ts` and read from there. The builder kept it out for the shell's budget (+0.5 KB, 179.0 of 180); the budget, not the rule, needs the answer.
2. **AC3's first step has no close-up** (`e2e/na-57.spec.ts:265-276`): five rows do not fit one, so its proof is read only on the whole screen (`docs/TEST_STRATEGY.md`, section 2).
3. **An earned milestone looks quieter than one not yet earned**: a bare 16 px tick against a full ring. `docs/DESIGN.md`, section 7, "Encourage, never shame". Right: a mark of at least the same weight, by shape and not by fill alone.
4. **The level bar can hardly be seen**: the track is 1.2 to 1 on the card and the fill about 1.5 to 1 on the track (1.3 with a yellow accent). The sentence says the same in words, so it is no contrast failure.

### Nits

- The bar has no `aria-valuetext`, so a screen reader says a percentage; "Milestones" is said twice (heading and list name).
- `min-h-two-lines` keeps an empty line at 1440 (`progress-card.tsx:89`); the skeleton writes a literal "50" (`:140`); the reader sits in the component, not in an area API module (`:22-27`).
- The comment at `e2e/na-57.spec.ts:255-256` counts some thirty requests; it is nearer sixty.
- `docs/GAMIFICATION.md:82` still says the level "never goes down" beside the paragraph that says a correction can take it down (Q116).
- "one." alone on a line at 390; the "0" of a streak after a missed week is the biggest thing in its part.
