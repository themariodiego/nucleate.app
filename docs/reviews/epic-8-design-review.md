# Epic 8 · XP, ranks and perks · design review across the epic

**Verdict: approved as a set, with no must-fix.** This is the epic gate's design pass on 9 December 2026, by a fresh design reviewer, at `e692138`.

**Coverage**
- **Widths:** 320×568, 390×844 and 1440×900.
- **People:** a member, a coordinator and a lead of Alpha, plus a second member for leaving Rank and for a final season board.
- **Compared with earlier screens:** Home, Board, Focus, My week, People and the task form.

## What was looked at
- **8.1 XP:** Home's XP line and award lines, XP history, Correct XP (also reached from People's Change sheet by keyboard).
- **8.2 Rank:** This week and Last week, empty and filled, including ties and a long name; the choice card with its toast; the perks card; the waiting and failed states.
- **8.3 Profile → Your progress:** empty, filled, waiting and failed.
- **8.4 Seasons:** Rank → Season with no season, running and empty, running with places, the End season sheet and the final board; the new-season page.
- **8.5 Perks:** empty, filled, and every standing state; the Asked for card; the Confirm sheet; the new-perk page.

## What holds across the set
- **Page titles** are 24 px at 320 and 32 px at 1440.
- **Cards** have 20 / 32 padding and 24 / 32 corners on all 13 screens measured, the same as earlier epics.
- **Tap targets:** every control in the main area is at least 44 px high. The only smaller targets are links inside sentences, the feed's own pattern.
- **Week dates** match My week. Negative XP on Rank and Home has a true minus sign.
- **Empty states** use the spheres and one line. **Failures** are one line and Try again. **Skeletons** keep their room. **Toasts** fit at 320.
- **Keyboard:**
  - Both sheets open on Cancel, keep Tab inside them, and return the keyboard to their opener on Escape.
  - "Ask for it" and Confirm hand the keyboard to the sentence that replaces them.
  - Correct XP opens on its title and returns to the row's Change on People.
  - After a season starts the keyboard is on the Season tab, and after it ends, on Start a season.

## Accessibility
The checks used axe-core through `@axe-core/playwright` 4.14.0, as `e2e/support/accessibility.ts` does: WCAG 2.0, 2.1 and 2.2 A and AA, failing on violations and on incomplete results.
- **Coverage:** 235 scans of 81 screen states on 13 screens. The five core screens per role, the three lead pages, and every error, waiting, failed and refused state were scanned at all three widths. A few states caught mid-flow were scanned at one or two widths.
- **Result:** 0 violations, 0 incomplete, 0 left unresolved.
- **Limits:** axe checks only part of WCAG, and no forced-colours theme was scanned.

## Should-fix (none blocking)
1. **NA-59 · Perks: a negative season XP is written with a hyphen.** Perks reads "You have -10 of 40 XP this season." while Rank says "−10". Pass the figure through `text.xp` (`apps/web/src/perks/perks-screen.tsx:65`, `words.short` in `apps/web/src/text/perks.ts`).
2. **NA-58 · Rank → Season: the dates put a year on one date only** ("Wed 9 Dec to Sun 31 Jan 2027"). My week avoids this, and DESIGN's own example has no year. Write both dates alike (`apps/web/src/rank/rank-season.tsx:140-153`).
3. **NA-58 · Rank → Season: the season's words say "board"**, which DESIGN and `text/rank.ts` reserve for the tasks' Board. DESIGN's Season paragraph prescribes these strings, so this is asked as Q125.
4. **NA-58 · Rank → Season, ended, 320: the suffix breaks inside itself** ("Final" / "board"). Join " · Final board" and " · Starts soon" with no-break spaces, as Perks does (`seasonDays` in `apps/web/src/text/rank.ts`). The third review of NA-58 found the same.
5. **NA-59 · Perks, Asked for: the request line has no full stop** ("Aksel Example asked for “Lab tour”"), while the line under it does. Home's notifications end with one (`askedFor` in `apps/web/src/text/perks.ts`).

## Nits
- **NA-56:** your own row's initials sit on the accent tint over a row of the same tint, so the circle disappears (`apps/web/src/rank/rank-weeks.tsx:43,48`).
- **NA-55:** Correct XP's failure says "This page could not be loaded." where the others name their subject (`apps/web/src/text/xp.ts`, `correct.failed`).
- **NA-59:** "10000" is hard to read without digit grouping. The app groups digits nowhere, so this would be one change in `text.xp` for the whole product.
- **NA-55:** XP history's empty state offers no next step, where Rank's empty week offers "Find a task".
- **Forms:** the three Epic 8 forms make Cancel a secondary button, as the playbook editor does, while the task form's is quiet. One rule would help.
- **Outside Epic 8:**
  - At 390, a two-digit count on the bell spills below its circle.
  - On the reading-column pages, the bell lines up with the form column's edge rather than the card's.
