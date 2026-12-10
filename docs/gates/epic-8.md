# Epic 8: XP, ranks and perks

**Status:** waiting for acceptance. **Date:** 9 December 2026; the preview passed on 10 December 2026. **Pull request:** [#22](https://github.com/themariodiego/nucleate.app/pull/22).

Every check is green. On 9 December the gate stopped at the preview, because Cloudflare refused GitHub's token: it had expired. On 10 December you made a new token and put it in the `preview` environment's secret. The preview then deployed the epic, and its sign-in line was written (run 136).

## What you can do now
- **Members:**
  - They earn XP for reviewed work, and Home and an XP history show where every point came from.
  - Rank shows this week's and last week's top members, and each member chooses whether to be shown.
  - A member's profile shows their level, streak and milestones to them alone.
- **Leads:**
  - They correct a member's XP with a reason.
  - They run seasons: start one with a name and dates, and end it. The final board is kept, and the next season starts at zero.
  - They list perks that a member qualifies for by role or by season XP. A member asks for one, and another lead confirms it.

## Try it
- **Preview:** https://demo.nucleate.app/demo. Type the preview's code, then choose a demo person. It holds the epic at `837c2f1`.
- **Sign in as:** **Alma Example**, a member of Alpha; **Aksel Example**, a coordinator; **Asta Example**, a lead. Use a second browser or a private window for the lead.
- **Three things to try first:**
  1. **XP.** As Asta, approve a task Alma sent, then open Alma's Home: the XP and its line are there. Open **Rank**: Alma has a place this week. As Alma, choose **Leave me off**, and look at Rank again as Asta.
  2. **Seasons.** As Asta, open **Rank → Season → Start a season**, name it and give it dates. Earn XP as Alma, then **End season** as Asta. The final board stays, and a new season starts at zero.
  3. **Perks.** As Asta, follow **See the chapter's perks** at Rank's foot. List one perk by role (Coordinators) and one by season XP. As Aksel, ask for the role perk. As Asta, confirm it, and Aksel reads who confirmed it.

## Watch it
Evidence gallery: https://nucleate-app-evidence.pages.dev/

| Key | Story | Criteria | Passed | Videos |
| --- | --- | --- | --- | --- |
| NA-55 | 8.1 Earn XP for reviewed work | 4 | 4 | [na-55](https://nucleate-app-evidence.pages.dev/na-55/) |
| NA-56 | 8.2 See the weekly leaderboard | 4 | 4 | [na-56](https://nucleate-app-evidence.pages.dev/na-56/) |
| NA-57 | 8.3 See my level, streak and milestones | 3 | 3 | [na-57](https://nucleate-app-evidence.pages.dev/na-57/) |
| NA-58 | 8.4 Run a season | 2 | 2 | [na-58](https://nucleate-app-evidence.pages.dev/na-58/) |
| NA-59 | 8.5 Offer perks | 2 | 2 | [na-59](https://nucleate-app-evidence.pages.dev/na-59/) |

Each story's page has a video per criterion, 15 in all. I downloaded the first video of each story from the gallery and decoded it from the first frame to the last. All five are H.264 at 1280×720, 36 to 61 seconds long.

## Checks

All on the epic branch. The browser suite ran at `3b0d1b6`; the code is the same as at `e692138`, and the commits after it change only documents.

| Check | Result |
| --- | --- |
| Types, lint | Pass, from a clean install. |
| Unit and worker tests | Pass, from a clean install: 1,451 of 1,451 in 109 files. |
| Browser suite, desktop and phone | Pass on GitHub: 1,311 passed, none failed, in 1.0 hour ([run](https://github.com/themariodiego/nucleate.app/actions/runs/48376300548/job/148562038981)). |
| Backlog, isolation, bundle budget | Pass. All 72 stories are linked, and the 30 of 30 Must Haves are covered. The migrations match the schema. The isolation suite passes 248 tests, and the epic's 20 new routes are in its list. The shell is 179.5 KB of its 180 KB budget, and no route is over 60 KB. |
| Accessibility on the epic's screens | Pass. axe, WCAG 2.2 A and AA, ran 235 scans of 81 states across 13 screens at 320, 390 and 1440 wide. It found 0 violations and 0 incomplete results, and left 0 unresolved. |
| Design review across the epic | Approved as a set, with no must-fix and 5 should-fix. [Review](../reviews/epic-8-design-review.md) |
| Security review | No high finding. There are 2 medium findings from this epic (M1, M2, under "Needs you"), 1 medium carried from Epic 7 (Q109), and 5 low. [Review](../reviews/epic-8-security-review.md) |
| Performance against the preview | Not measured. Epic 7's gate explains why this session cannot measure it soundly: requests from the session go through a proxy, and nothing signed in may run against the preview. The epic adds nothing to the public pages that the budget measures. |
| Preview | Pass. GitHub's deploy of `837c2f1` (run 136, started by hand on 10 December) is green ([run](https://github.com/themariodiego/nucleate.app/actions/runs/48554942871)). It left its line "The demo door opened with its code: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again, and 404 for a name that is not in the demo data", and found that `dk.nucleate.app` no longer answers. From outside, the preview answers, and a stranger gets no further than the code's field (`e2e/na-17.spec.ts`, 16 of 16). The runs from `d4ce222` to `837c2f1` on 9 December had failed with Cloudflare's 401, because the token had expired. |

## Decisions made without asking
Each one is a question in `docs/handoff/questions.md`, with what was built meanwhile.

- **NA-55, Q110 to Q112.**
  - Focus time earns 1 XP per whole ten minutes, at most 6 a day.
  - A lead's correction takes what it asks, so a total can go under nought.
  - Home lists every XP entry, and the XP history has a page of its own.
- **NA-56, Q113 and Q114.**
  - The weekly figure leaves focus XP out and counts corrections. The security review recommends taking corrections out (M2).
  - Equal XP shares a place.
  - The choice to be shown is on Rank itself.
  - Rank keeps room under the choice so the pill stays under the pointer.
- **NA-57, Q115 to Q118.**
  - Level, streak and milestones are the member's alone.
  - A correction can lower a level.
  - A streak counts sessions of 25 minutes or more.
  - There are only the story's five milestones.
- **NA-58, Q119 to Q121.**
  - A season's name and dates follow set rules.
  - An ended season's board is read again from the ledger, not frozen. The security review notes that this lists whoever is listed now (M1).
  - A lead starts a season on a page of its own and ends it from the tab, after a sheet.
  - A sheet that comes back after a verification return starts on Cancel.
- **NA-59, Q122 to Q124.**
  - A role perk is for that exact role only.
  - Nobody qualifies by XP while no season runs.
  - A member asks once. There is no decline, no withdraw and no notification.
  - Only leads see requests.
  - A perk cannot yet be changed or removed. Q124 suggests a small story for that.
- **Epic gate, Q125.** A season's words say "board", as DESIGN prescribes, although DESIGN keeps "board" for the tasks' Board elsewhere.
- **The run itself.**
  - Each story's whole browser suite ran on GitHub, on a draft pull request from its branch into the epic branch, opened only for the checks. GitHub closed each one when the epic branch held its commits: [#23](https://github.com/themariodiego/nucleate.app/pull/23) to [#27](https://github.com/themariodiego/nucleate.app/pull/27).
  - Under your word of 8 December, NA-55 took a third correction, for its recording.

## Known gaps
1. **Should-fix the reviews left open, none blocking.** They are in `docs/reviews/na-55-review.md` to `na-59-review.md` and in `epic-8-design-review.md`. The ones a member would notice first:
   - At 320 wide, "· Final board" and "· Starts soon" break inside themselves.
   - A season that runs past New Year writes the year on one date only.
   - Perks writes a negative season XP with a hyphen, not a minus sign.
   - If the chapter's time zone moves east before a season ends, the stored last day can fall after the season's own last day.
2. **A perk cannot be changed, removed or withdrawn** (Q123, Q124).
3. **Rank and the seasons read the whole ledger once per season, and nothing limits how many seasons there are** (security review, low 3).
4. **NA-59 is about 1,220 changed lines**, over the guide of about 600. It was not split, because neither criterion stands without the other.

## Needs you
1. **Mark this pull request ready.** The session's guard refuses writes to GitHub, so this is yours: press **Ready for review** on #22. **The new Cloudflare token expires on 10 June 2027.** Set a reminder for early June: when it expires, the preview stops deploying with the same 401.
2. **Decide the two privacy findings before real members use Rank.**
   - **M1.** A member who never chose, and sees "Leave me off" selected, is put on Rank if a lead switches the chapter to opt-out. A member who left Rank, was removed and was invited back is listed again. In both cases their past seasons show too.
   - **M2.** Rank counts corrections, so other members can work out a member's corrections, and a short season can show one correction alone.
   - The review recommends storing "off" as a real choice, and leaving corrections out of Rank until Q113 is answered.
3. **Q109, carried from Epic 7.** "Working now" lets a watcher work out a member's focus time. Epic 7 is already on `main`, so this is open there now; Epic 8 does not make it worse.
4. **The open questions Q110 to Q125**, each built one way meanwhile.

## To accept or send back
- **Accept the epic:** merge this pull request with a merge commit. GitHub then comments here with a link: press it, press **Create pull request** and, when its check is green, **Merge pull request**. That brings the board's change to `main`.
- **Send one story back:** comment `send back NA-<number>: <reason>`.
