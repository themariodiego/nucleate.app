# NA-58 · Story 8.4 · Run a season

## Third review

**Verdict: approve.** This review is at `5d29c1a` (base `4d3e74f`; the second review was at `58492d5`). A fresh code reviewer and a fresh design reviewer both approve, with no must-fix items.

**Checks at `5d29c1a`.**
- On the review machine, `pnpm typecheck` and `pnpm lint` exit 0.
- `pnpm test` passes 1,436 of 1,436, and `pnpm check` exits 0.
- `e2e/na-58.spec.ts` passes 28 of 28 on the pinned browser.
- GitHub's checks on `5d29c1a` pass.
- The shell is 179.4 KB of its 180 KB budget.

**The second review's items, all resolved and each with a test.**
- **Must-fix: the keyboard after a return.** After a verification return, a sheet reopens only if the keyboard stayed on the page. It reopens with the keyboard on Cancel, never on End season (`verified-panel.tsx:92-115`, `ask-sheet.tsx:53`; `e2e/na-58.spec.ts:537-593`). If the keyboard moved, the sheet closes and the keyboard stays where the person put it, as on People.
- **Must-fix: the ellipsis.** The test proves at 320 wide that the long name overflows the menu and that `text-overflow` is `ellipsis`. The design reviewer saw "Konstantinopoulou Autu…" drawn in the menu.
- **Should-fix: the running season with nobody placed.** The lead sees End season alone at the left edge, and members see Find a task.
- **Should-fix: `lastDay`.** `endSeason` never sets the last day before the first day (`seasons.ts:71-78`, `seasons.test.ts:206`).
- **Should-fix: the first day.** The season form keeps no empty first day in its draft.
- **Nits.** The `ARCHITECTURE.md` contradiction is fixed. The sheet trap's limits are noted beside the code.

**Decisions made in this round, recorded under Q119.**
- A reopened sheet always starts on Cancel.
- The lead's Find a task is dropped on an empty running season.
- The reopened sheet's start control is marked with `data-sheet-start`.

**Should-fix, left open for a later change (not blocking).**
- `apps/worker/src/chapter/seasons.ts:78`. If the chapter's time zone moves east before a lead ends a season near its last day, the stored last day can fall after the season's set last day. Example: set in UTC−12, ended after a move to Pacific/Kiritimati, it reads "to Mon 30 Mar" for a season set to end on 28 March. The fix is to clamp the stored last day to `season.lastDay` as well, with a Worker test.
- Rank → Season at 320 wide. The status wraps inside itself: "· Starts" / "soon" and "· Final" / "board". Keep " · Starts soon" and " · Final board" on one line (`apps/web/src/text/rank.ts:82-83`, `apps/web/src/rank/rank-season.tsx:152-154`). Screenshots are in the review machine's scratchpad and are not kept.

**Nits.**
- A season across New Year reads "Sat 12 Dec to Fri 8 Jan 2027", with the year on one date only (`rank.ts:82`).
- On an empty season, End season sits at the left edge under the centred sentence. DESIGN.md asks for this; the product owner may want to look.
- The comment at `seasons.ts:61` is too long, and the comment at `sheet.tsx:50-52` reads like a to-do list.
- The ellipsis assertion proves the declared overflow; QA's close-up shows that it is drawn.
- Outside this story: at 1440 wide, with any sheet open, a strip about 15 px wide at the right edge is not dimmed (`Sheet`'s scrollbar gutter).

**Earlier tests that changed:** none were weakened, skipped or deleted.

## Second review

**Verdict — changes needed (second return, the last).** At `58492d5` (base `4d3e74f`, first review at `204a955`), a fresh code reviewer and a fresh design reviewer both find the first review's must-fix items fixed, and both find one new must-fix that the fix brought in.

**Checks at `58492d5`.** On the build machine: `pnpm typecheck` and `pnpm lint` exit 0, `pnpm test` 1,435 of 1,435, `pnpm check` exit 0 (shell 179.3 KB of 180), `e2e/na-58.spec.ts` 22 of 22 on the pinned browser.

**First review's items.** Clearing First day: fixed, proven in unit, Worker and browser tests. The sheet keeps Tab and leaving keeps the tab, season, Last week and the open sheet: fixed and tested; the other sheets (components page, More, People's change and confirm) still go round their own controls. Chapter's calendar for the default and in a Worker test (Pacific/Kiritimati): fixed. A start refused as changed is sent again under a fresh id: fixed and tested. The 40-letter hint, the 12 px gap, the 9999 date: fixed. The ellipsis shows at 320 and 390 but no test proves it.

**Earlier tests that changed**: one Worker expectation for a season ended before its first day (the agreed new behaviour) and the menu's accessible name in `e2e/na-58.spec.ts`; nothing weakened.

### Must-fix

1. **After a return, the keyboard can land on End season** (`apps/web/src/ui/verified-panel.tsx:85-95`, `keepsSheets`). Open the End season sheet (keyboard on Cancel), leave the window, and while Rank is covered on the way back press Tab so the keyboard is on Board in the navigation. When Rank comes back `showModal()` reopens the sheet and the browser puts the keyboard on its first button, End season; the next Enter, meant for Board, ends the season, which cannot be undone. `docs/DESIGN.md`, section 4: the button that changes nothing has the keyboard. Right: if the keyboard moved elsewhere while covered, close the sheet as People does and leave the keyboard where the person put it; whenever a sheet is reopened, the keyboard goes to Cancel, never to End season. A test step that moves the keyboard off the page while covered. Both reviewers found it (screenshots `design-na-58-r2/J-rank-after-s390.png`, `J-rank-after-s1440.png`).
2. **Nothing proves the ellipsis** (`apps/web/src/ui/select.tsx:4`, `e2e/na-58.spec.ts:589`): a native select clips its own text, so deleting `truncate` keeps every test green. At 320 assert `text-overflow: ellipsis` and that the name overflows, with a close-up of the menu.

### Should-fix

1. **A running season with nobody placed** (lead, all sizes): Find a task still centred with End season under it at the left. Line them up, or drop Find a task for a lead here.
2. **A season begun can end before its first day after a time-zone change** (`apps/worker/src/chapter/seasons.ts:75-76`): keep `lastDay` at least `firstDay`.
3. **A draft can keep an empty first day** (`apps/web/src/rank/season-form.tsx:129`) if Start is pressed before the chapter's today is known: store `first` only when not empty, or wait for today.

### Nits

- `docs/ARCHITECTURE.md:196` says both that a lead's end moves `last_day` to the first day and that such a season is begun and ended that day; drop the first.
- The sheet's trap (`apps/web/src/ui/sheet.tsx:54`) leaves out `[tabindex="0"]`, `summary` and radio groups; use a tabbable query or say the limit beside it.
- "Tue 8 Dec to Tue 8 Dec · Final board" for a season ended before it began reads as a day's run.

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
