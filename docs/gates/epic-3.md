# Epic 3: Task board

**Status:** waiting for acceptance · **Date:** 28 November 2026 · **Pull request:** [themariodiego/nucleate.app#7](https://github.com/themariodiego/nucleate.app/pull/7)

## What you can do now

A chapter's work lives on a board. A lead or coordinator publishes a task with a clear finish line (why it matters, what done looks like, a size, a team and a due date), or starts one from a template; a member suggests one. Everybody sees the board as four columns with counts, filters it by team, size and their own, and sees another person's move within a second without reloading. A member claims a task (three at most), gives it back with a reason, hands in their work with a note and links, and reads who will review it; a lead or coordinator assigns, takes back and reassigns, approves (the member earns the task's XP, the reviewer 5 XP for a fast review, and Home's feed says so) or asks for changes with a comment that lands at the top of the holder's page. Everyone can discuss a task where it is, with mentions that tell the person. The chapter's store nudges a holder two days before a due date and on the day, asks after a quiet week whether they are still on it, and returns the task to Open after three more days. Nobody reaches another chapter's tasks, and the isolation check that runs on every pull request holds for every new route.

## Try it

- Preview: https://demo.nucleate.app (demo data only, loaded afresh with each deploy). Each device is asked once for the door's code, at https://demo.nucleate.app/demo. The preview is at story 3.6 until GitHub starts workflows for the account again (below).
- Sign in as: on the demo page choose a person. **Asta Example** is a lead of Alpha, **Aksel Example** a coordinator, **Alma Example** a member; the people called Sample are in Beta.
- Three things to try first:
  1. As Asta on your phone: Board, **New task**, choose a template under "Start from a template", fill the due date, **Publish**. Then open the task and press **Assign to**, choose Alma. Open Home as Alma: she is told.
  2. As Alma: open the task, **Claim task**, then **Send for review** with a note and a link. As Aksel (the reviewer named on the page): Board, In review, open it, **Ask for changes** with a comment, then as Alma read it at the top of the task and hand in again; as Aksel **Approve**. Home's feed shows the XP.
  3. As anybody: comment on a task with an @ mention, edit it (the "Edited" mark), and as Asta delete somebody else's comment; Settings' history records it.

What you will notice, and why it is so: the nudges of story 3.7 need days to pass, so on the preview they are seen only in the films; Home's Notifications and Feed cards stand in for Epic 4 (your answer A4); Rank, Events, Playbooks and Growth still say what will be there.

## Watch it

Evidence gallery: https://nucleate-app-evidence.pages.dev

| Key | Story | Criteria | Passed | Videos |
| --- | --- | --- | --- | --- |
| NA-28 | 3.1 Create a task with a clear finish line | 5 | 5 | https://nucleate-app-evidence.pages.dev/na-28/ |
| NA-29 | 3.2 See the board | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-29/ |
| NA-30 | 3.3 Claim a task | 5 | 5 | https://nucleate-app-evidence.pages.dev/na-30/ |
| NA-31 | 3.4 Submit my work | 3 | 3 | https://nucleate-app-evidence.pages.dev/na-31/ |
| NA-32 | 3.5 Review submitted work | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-32/ |
| NA-33 | 3.6 Discuss a task | 3 | 3 | https://nucleate-app-evidence.pages.dev/na-33/ |
| NA-34 | 3.7 Get nudged about due and quiet tasks | 3 | 3 | https://nucleate-app-evidence.pages.dev/na-34/ |
| NA-35 | 3.8 Start from a template | 2 | 2 | https://nucleate-app-evidence.pages.dev/na-35/ |

29 of 29 criteria passed. Every story's films are from the day it passed QA (26 to 28 November 2026), recorded on its own final head; stories 3.3 and 3.8 were recorded again after QA returned a film. The gate did not record them again: the Board, the task page and Home gained parts with each story, so the films of 3.1 and 3.2 show those screens as they were.

## Checks

On `epic/3-task-board` at `d87bcb9`, from a clean install of the lockfile, on 28 November 2026.

| Check | Result |
| --- | --- |
| Types, lint | Pass: no type error, no lint or formatting finding |
| Unit and worker tests | Pass: 1031 tests in 68 files, the isolation suite's 160 among them |
| Browser suite, desktop and phone | Pass for the epic: 252 of 254 in 12.2 minutes. The two that failed are story 1.4's, which read GitHub's runs of the checks, and GitHub starts no run for the account since 27 November 2026 at 23:27 UTC ("recent account payments have failed or your spending limit needs to be increased"); they pass as soon as a run has started. Every browser test of this epic passed |
| Backlog, isolation, bundle budget | Pass: the backlog check, the migrations on an empty database (fifteen now), `pnpm check:isolation` (the source reading, then 160 of 160), both builds (a production build holds no demo route, demo page, demo inbox, days-pass route or components page), every served file's headers, and the shell at 163.1 KB of 180 KB (146.1 KB after Epic 2) |
| Accessibility on the epic's screens | Pass in every story's suite: axe (WCAG 2.2 A and AA) runs at 320, 390 and 1280 on every screen each story changed, in each state worth checking, with no violation; the design passes of the stories ran about 150 more. Forced colours could only be emulated in this container's browser, so the tinted boxes, the red error field and the quiet buttons should be looked at once in a real contrast theme. Not met until Epic 12: every screen's title is "nucleate.app" |
| Design review across the epic | Approved as one product, no rule broken (`docs/reviews/epic-3-design-review.md`): the Board is one screen at four widths, the form's groups, errors and sheets match Settings and Teams, the two ask sheets are one pattern, activity, notification and feed rows share one shape, 200% degrades to the phone layout with nothing cut; 90 axe runs clean. One thing you will notice, demo data rather than the epic: every Alpha person's avatar reads "AE" (under "Known gaps" and "Needs you"). Should-fix across stories, carried: the primary button has three widths across screens; the accent tint carries three meanings on a task page; a done task keeps an empty controls block; two hints leave a word alone on their last line |
| Security review | No high finding, no medium. Three low (`docs/reviews/epic-3-security-review.md`): a 401 for an unknown session deletes whatever cookie the browser holds; comment drafts and the board's filter stay in the browser after sign-out; request bodies have no size cap before the schema. Nothing lets a request cross chapters: every new route sits behind the membership check and opens its store through the one door, the alarm runs inside its own store, and the isolation suite covers every route with a body |
| Preview and GitHub | **Red, for a reason outside the repository.** GitHub has started no workflow for the account since 27 November 2026 at 23:27 UTC: the Checks and the Preview on `18e5f3e`, `57bbbbe` and `d87bcb9` each ended within three seconds with no runner and no log, and a test's log quotes GitHub's reason, the account's payments or spending limit. So this pull request shows no green check, and the preview stands at the deploy of `d006348` (story 3.6 merged, run green at 20:00 UTC): stories 3.7 and 3.8 are on it only in the films. From outside, the preview answers (`/api/health` 200), its demo page asks for the code first, and a chapter's address or API without a session gets no further. The last green runs, on `cbefe45` and `d006348`, had the deploy step's line that the demo door opened with its code |
| Performance against the preview | Not measured, beyond the size budget above. Performance has its own story in Epic 12 |

Red moments on the way, said here because a red run is never left out of a report. GitHub's checks failed twice on the epic branch for faults of this epic, both fixed on branches of their own and merged: story 3.5's spec paused the page's clock at a moment a slow runner's page had already passed (`517dfdd`), and the Feed card's skeleton was 17 pixels shorter than the loaded card, which story 1.3's Home test had passed here only by measuring before the cards answered (`0b98cf5`). The browser test that failed by turns in four stories (a 409 on starting a fresh chapter) was a real name collision in the test support, since the local directory keeps every chapter a test ever started: the mark is twelve letters now (`26094eb`). The demo inbox's tests fail on a cold app after a container restart and pass alone.

## Decisions made without asking

All are in the tickets, in `DECISIONS.md` (S27 to S36) and in `docs/handoff/questions.md`. Those that shape what you see; the eleven questions I asked you during the run are A32 to A42 and are built as you answered:

- **NA-28 · A declined suggestion keeps no reason** (Q67): the member reads "Not published. Ask a lead or coordinator why." Easy: one column and one sentence.
- **NA-29 · A column's count is of what is shown**, with "1 of 6" and "Clear filters" while a filter is on (Q68); **the filter lives in the browser**, per member per chapter, not in the profile (Q69). Easy.
- **NA-29 · Live updates by a websocket of the chapter's store**, one word `tasks.changed`, the board asking again; no TanStack Query yet (S28, S29). Medium: the first story that wants an optimistic move brings the library.
- **NA-30 · Notifications are a card on Home** read by their member alone (S30), not a page behind More; Epic 4 reshapes it. Medium.
- **NA-30 · Claim for every member, three at most; a reassign is two moves in one transaction; the race is decided by the store's order.** Easy.
- **NA-31 · A task in review counts toward the three held and keeps its holder** (S31); **a leave guard with Cancel on the task form**, Stay last so a second tap lands on it (S32). Easy.
- **NA-32 · "Fast" is within 48 hours of the submission; the XP ledger is an entry per award**, totals read from it; the feed reads the ledger until Epic 4 (S33, S34). Hard to change once real XP exists: the ledger's shape.
- **NA-33 · A comment is plain text; a mention is kept as the member's id; a deletion leaves no row; the comment draft lives in the browser** (S35). Medium.
- **NA-34 · Nudges run on the store's alarm, once a day per task and kind; "quiet" is seven days without an event or comment; the days-pass path for tests is local only** (S36). Medium: the alarm is the first time-driven work.
- **NA-35 · Templates reuse `publish-tasks`; one of each title; a chapter from before the migration gets none.** Easy.
- **Run · Four short passes beyond a story's returns** (3.2, 3.4, 3.5, 3.8) on your precedent from Epic 2, each before QA, each taking should-fix items both reviewers had approved around; and story 3.3's second QA return, past the two cycles, was taken as a short pass because it was a film alone and stories 3.4 to 3.8 build on claiming.
- **Run · Every story was larger than the 400-line aim** (3.3 about 970 lines, 3.6 about 980, 3.2 and 3.4 about 720, 3.5 about 620, 3.8 about 650) and none was split: each story's criteria shared one store method and one screen. The reviews name what was separable.

## Known gaps

Tracked in `docs/STATE.md` under "Carried from reviews" and "Needs a human", with the review each comes from.

- **Before real members (Epic 12 at the latest):** the three low security findings above; a wake pass of the alarm that throws would block its chapter until it succeeds (make it fail soft); holder-only actions (claim, give back, hand in, answer a nudge) are checked directly rather than through `can()`; a chapter from before migration `0014` has no templates; the per-task queries of `told` and the notifications (one line each, fine for a chapter's scale, not for hundreds of tasks); Epic 2's M1 (an unnamed member) and L5 (sign out everywhere) stay open.
- **Words and consistency, from the design passes:** a wrong approval has no correction and no Undo (yours: below); a kept comment draft waits far down the page with no word at the top; Home keeps every past nudge question, which Epic 4's bell should fold; the task page's groups will crowd as more actions arrive; two components named `Bar`; the reviewer's and the holder's many toasts cut a long name at 320.
- **Not built, by your answers:** changing a template in place or a page of their own (A42); a team coordinator assigning (A35); a fixed reviewer at submission (A37).
- **Tests:** story 1.4's two tests read GitHub and fail while the account's billing stops its runs; the demo inbox's tests fail on a cold app after a container restart and pass alone; forced colours could only be emulated here, so a person should glance once at the tinted boxes, the red error field and the quiet buttons in a real contrast theme.
- **Demo data:** the five people of Alpha are all called "… Example", so every avatar on the epic's screens reads "AE" and an activity of six identical discs carries no information; the names are Epic 2's and every film and spec uses them, so changing them is a change of its own (yours: below). The native date field shows the browser's "mm/dd/yyyy", not the guide's day form; Home's notifications grow unbounded and mix seven sentence shapes until Epic 4's bell; feed awards carry no time.
- **Hand checks not yet done:** the two from Epic 2 (sign out then Back; the More sheet's drag) and the forced-colours glance above.

## Needs you

1. **GitHub's Actions:** since 27 November 2026 at 23:27 UTC GitHub starts no workflow for the account ("recent account payments have failed or your spending limit needs to be increased"). Check https://github.com/settings/billing, then let the next push start the Checks and the Preview, or run both workflows from their pages on `epic/3-task-board`. Until then this pull request shows no green check and the preview stays at the deploy of `d006348` (story 3.6 merged), so stories 3.7 and 3.8 are seen in the films alone.
2. **Try the preview and watch a film or two**, then accept or send back, as below.
3. **Say whether a lead may correct a wrong approval** (from story 3.5: it needs a ledger kind of its own, since one task is credited once), and whether it is Epic 3's or Epic 8's.
4. **The two suggested stories** "Change or archive a task" (A33) and "Tidy up teams" (A31) were not added to `docs/stories/` during the epic, so they were not built; add them in your own words when you want them.
5. **Say whether the demo people should get distinct initials** (today every Alpha person is "… Example" and every avatar reads "AE"): new first names or surnames for the ten demo people, which means new films for the stories whose films show them.
6. **Still open from before:** whether "Leaderboard" stays as the setting's name beside Rank; Q60 and Q19 before Epic 12; the hand checks above.

## To accept or send back

- Accept the epic: merge this pull request with a merge commit. GitHub then comments here with a link: press it, press Create pull request and, when its check is green, Merge pull request. That brings the board's change to `main`. GitHub must be starting workflows again first, or the acceptance workflow will not run either.
- Send one story back: comment `send back NA-<number>: <reason>`.
