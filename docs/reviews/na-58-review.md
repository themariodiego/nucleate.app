# NA-58 · Story 8.4 · Run a season

## First review

**Verdict — changes needed.** At `204a955` (base `4d3e74f`), the fresh code reviewer approves with no must-fix; the fresh design reviewer finds two must-fix faults a lead meets on the new screens. Both criteria are proven by their tests. The code reviewer read and ran nothing (its shell is limited to git); the design reviewer drove the local app at 320, 390 and 1440 as a lead and as a member.

**Checks at `204a955`.** On the build machine: `pnpm typecheck` and `pnpm lint` exit 0, `pnpm test` exit 0, `pnpm check` exit 0 (shell 179.1 KB of 180), `e2e/na-58.spec.ts` 12 of 12 on the pinned browser. GitHub's Checks on [#26](https://github.com/themariodiego/nucleate.app/pull/26) were running when this was written.

**Criteria.**

| Criterion | Test | Proves it |
| --- | --- | --- |
| AC1, a lead starts and ends a season with a name and dates; Rank has a Season tab | `e2e/na-58.spec.ts`, `AC1: …`: started through the page, shown with its days, a member sees no End button, ending asks first in a sheet, the ended season reads "Final board" | yes |
| AC2, the final board is kept, the next season starts at zero, levels carry on | `e2e/na-58.spec.ts`, `AC2: …`: Winter shows 10 not 70, Autumn keeps 60/40 after days pass and more XP, the profile still counts the 70; `apps/worker/src/api/seasons.test.ts` adds time-zone change, removal, leaving Rank and focus XP | yes |

**Isolation and privacy.** Both routes sit under `/api/c/:chapter` and are in the isolation suite, with a body for the start route and Beta's season id tried at Alpha's address. Permission only through `can(actor, 'run-seasons')`. The season board reuses `rankedXpKinds`, `listedOnRank` and `boardOf`; `seasons` holds nothing about members.

**Earlier tests that changed**: table and migration counts in `chapter-store.test.ts`, Beta's season and the two routes in `isolation.test.ts`, the `run-seasons` row in `permissions.test.ts`, cases in `rank.test.ts`; nothing weakened.

### Must-fix

1. **Clearing First day breaks the Start a season page** (every size). Press Start season with First day empty: an uncaught "Invalid time value", the keyboard stays on the button and "Choose the first day." never shows. Likely the two `.refine` checks of `newSeasonSchema` (`packages/shared/src/rank.ts:85-89`) calling `addDays` on an empty date. Right: the sentence under First day and the keyboard on that field, as the name error does. A test for this state.
2. **The End season sheet lets the keyboard out, and leaving resets Rank** (320 and 390). Tab from Cancel leaves the page to the browser's bar; the leave guard in `apps/web/src/use-tab-member.ts` covers and remounts Rank, the sheet is destroyed, the keyboard lands on the body, and on return Rank opens on This week with the chosen season lost; the cover is drawn as a week's waiting card. Right: Tab wraps inside the sheet as the components page's ask sheet does, and leaving the window keeps the chosen tab, the chosen season and the open sheet. A test for both. (Last week has the same reset since story 8.2.)

### Should-fix

1. **The form's first day comes from the device's calendar** (`apps/web/src/rank/season-form.tsx:51`), while the hint and the server use the chapter's. A lead ahead of the chapter's date starts tomorrow by default; one behind gets "That day has passed." Default from the chapter's time zone.
2. **No test proves the chapter's calendar rather than UTC** (`apps/worker/src/api/seasons.test.ts`, `e2e/na-58.spec.ts:28`). Add a Worker case in a zone whose date differs from UTC (e.g. Pacific/Kiritimati): a past first day refused, a season's end at that zone's midnight, `lastDay` set to that zone's date when ended.
3. **A leftover draft id can claim a season it did not start** (`apps/web/src/rank/season-form.tsx:105`): after a start with no answer, a later new season is sent under the old id, refused as changed, and the page says "Already started, as first sent." Use a fresh id on changed, or say plainly what happened.
4. **Two buttons stack in a season with nobody placed** (lead, all sizes): "Find a task" centred and "End season" left under it; before the first day "Find a task" suggests work now will count. Before the first day say when it starts and drop Find a task; keep End season left-aligned.
5. **A long name is cut mid-letter in the season menu** at 320 and 390, with no ellipsis; also on the components page.
6. **Name stops taking letters at 40 without saying so**: say the limit in the hint or show what is left.

### Nits

- Ending a season before its first day reads as a future date marked final (`apps/worker/src/chapter/seasons.ts:74`).
- The season menu's accessible name "Season" repeats the tab's (`rank-season.tsx:130`); "Which season".
- A last day of 9999-12-31 makes `addDays` invalid and likely a 500 (`packages/shared/src/rank.ts:86`).
- Every `GET /rank` builds every season's board; nothing limits how many seasons there are.
- A doc comment at `apps/worker/src/chapter/rank.ts:38` is not rewrapped.
- The "Season started." toast stands over End season for its four seconds at 390; 8 px between the menu and the dates leaves the focus ring near the dates; at 320 the form's two buttons wrap to rows of different widths.
- Shell 179.1 KB of 180 leaves 0.9 KB for story 8.5. Size about 1,700 lines without the migration snapshot.
