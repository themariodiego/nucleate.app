# Epic 7: Focus sessions

**Status:** waiting for acceptance · **Date:** 7 December 2026 · **Pull request:** [#15](https://github.com/themariodiego/nucleate.app/pull/15)

## What you can do now
A member can start a focus session on a task or on a few words, pause it, end it, say in one line what got done and choose to share it to the chapter's feed. On the Focus place they see who in their chapter is working now, live, and can hide themselves from that list. On "My week" they set a weekly focus goal and see this week and last week day by day: focus time, tasks done and XP. A member's focus time and goal are theirs alone.

The epic branch also holds the change for answer A50: a chapter starts in the currency of its home country.

## Try it
- Preview: https://demo.nucleate.app/demo (type the preview's code, then choose a demo person)
- Sign in as: **Alma Example**, a member of Alpha; **Asta Example**, a lead of Alpha, in a second browser or a private window.
- Three things to try first:
  1. As Alma, open **Focus**, type what you are working on, choose 25 minutes and press **Start session**. Pause, resume, then **End session**; a session under five minutes is told so before it ends, so let one run or pick a held task and end after five minutes to reach the line and **Share to the feed**.
  2. With Alma in a session, open **Focus** as Asta in the other browser: Alma is under **Working now**, and leaves the list when she pauses. As Alma, open **Your profile**, set **Who sees that you are in a session** to **Only you**, and look again as Asta.
  3. As Alma, open **Focus → My week**. Set the goal to five hours, reload, and see this week's row for today. As Asta, open her own week: nothing of Alma's is there.

The demo data has no recorded sessions, so a week is empty until you record one. The seeded feed does hold one shared session of Alma's with no session behind it (known gap 3).

## Watch it
Evidence gallery: https://nucleate-app-evidence.pages.dev/

| Key | Story | Criteria | Passed | Videos |
| --- | --- | --- | --- | --- |
| NA-51 | 7.1 Start a focus session | 4 | 4 | [na-51](https://nucleate-app-evidence.pages.dev/na-51/) |
| NA-52 | 7.2 Finish and share a session | 3 | 3 | [na-52](https://nucleate-app-evidence.pages.dev/na-52/) |
| NA-53 | 7.3 See who is working now | 2 | 2 | [na-53](https://nucleate-app-evidence.pages.dev/na-53/) |
| NA-54 | 7.4 See my week | 3 | 3 | [na-54](https://nucleate-app-evidence.pages.dev/na-54/) |

Each story's page has a film per criterion (12 in all). One film of each story was downloaded from the gallery and decoded from its first frame to its last (H.264, 1280×720, 44 to 59 seconds).

## Checks

All on the epic branch at `68f46fa`.

| Check | Result |
| --- | --- |
| Types, lint | Pass, from a clean install. |
| Unit and worker tests | Pass: 1,381 of 1,381 in 100 files, from a clean install. |
| Browser suite, desktop and phone | Pass on GitHub, from a clean install: 1,193 passed, none failed or flaky, in 42.5 minutes, desktop and phone ([run](https://github.com/themariodiego/nucleate.app/actions/runs/47835440231/job/146685004838)). The session's machine did not run the whole suite: its own browser is the wrong version (see Needs you). |
| Backlog, isolation, bundle budget | Pass. 72 stories linked, 30 of 30 Must Haves covered; migrations match the schema; isolation suite green with the epic's eight routes in its list; shell 177.5 KB of 180, no route over 60 KB. |
| Accessibility on the epic's screens | Pass. axe, WCAG 2.2 A and AA: 77 scans of the epic's 6 screens in 23 states at 320, 390 and 1440 wide, 0 violations, 0 left unresolved. The stories' own specs scan the same screens in the browser suite. |
| Design review across the epic | Approved as a set, no must-fix, 7 should-fix. [Review](../reviews/epic-7-design-review.md) |
| Security review (if this epic needs one) | No high finding. 1 medium, a product decision asked as Q109; 7 low. [Review](../reviews/epic-7-security-review.md) |
| Performance against the preview | **Not proven; no regression from this epic.** See below. |
| Preview | Pass. GitHub's deploy for `68f46fa` is green and left its line "The demo door opened with its code: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again". From outside: the health address answers and a stranger gets no further than the code's field (`e2e/na-17.spec.ts`, 16 of 16). [Deploy](https://github.com/themariodiego/nucleate.app/actions/runs/47835426942/job/146684957553) |

**Performance, as measured.** The budget is a largest contentful paint under 2.0 s on a phone profile (4× CPU, fast 4G) against the preview. This session cannot take that reading soundly: its way out to the internet goes through a proxy, and single requests to the preview took 0.4 to 0.9 s there with no throttle at all, and nothing signed in may be run against the preview. What was measured instead, three cold loads each, at 390×844 with 4× CPU and an applied 150 ms, 1.6 Mbit/s network, on the production build served from the gate's own machine:

| Page | This epic (ms) | Accepted `main` (ms) |
| --- | --- | --- |
| Sign-in | 2268, 1952, 1964 | 2116, 1968, 2120 |
| Demo door | 2396, 2524, 2432 | 2532, 2508, 2296 |
| Components | 3104, 3204, 2896 | 2964, 2752, 2612 |

Layout shift was 0 in every load. By this stricter, applied throttle the public pages sit at or over 2.0 s on `main` and on the epic alike, so the epic did not move them. Epic 6's gate measured the same three pages at 1.06, 1.57 and 1.78 s with Lighthouse's simulated throttle, which is a different instrument. The epic's own screens (Focus, the session, My week) were not measured signed in. This is the one check the gate cannot call green, and it names no story of this epic; it is under "Needs you".

## Decisions made without asking
Each is a question in `docs/handoff/questions.md` with what was built meanwhile.

- **NA-51 · Q93** a session is started from the Focus place, not from Home or a task's page. Easy to add other ways in.
- **NA-51 · Q94, Q95** what the session card does while its window is away, at the end of its length, and paused; a session stops by itself after four hours. Small to change.
- **NA-52 · Q100** a recorded session needs its one line. One rule to change.
- **NA-52 · Q101** a shared session shows its line, what it was on and how long, and cannot be taken back. Taking back would be a small story; the security review asks for it before real members (low 4).
- **NA-52 · Q102** End asks first, and a session under five minutes is told so before it ends and is not recorded.
- **NA-53 · Q103** "Working now" stands on Focus, not on Home; a member in a session does not see it.
- **NA-53 · Q104** only counting sessions are listed, never the looker.
- **NA-53 · Q105** everybody is listed until they choose "Only you" on their profile; then nobody sees them, leads included. The form says under its field who sees what is typed. The default is a migration to change.
- **NA-53, NA-54 · Q109** the list as built lets a watcher work out when and how long a listed member works (security review, medium). Nothing was changed at the gate.
- **NA-54 · Q106** a week is the chapter's own (its first day, its clock); a session counts on the day it started.
- **NA-54 · Q107** one standing goal, whole hours from 1 to 40.
- **NA-54 · Q108** "My week" is a page of its own with tables, reached from Focus; no bars.
- **A50 · Q96 to Q99** what a chapter keeps of its home country, a country with more than one currency in use, the demo chapters' home, and the way back to a home currency no platform lists.
- **A52** (your "you decide" for Q86) kept as built.
- **The run itself.** Each story's whole browser suite ran on GitHub, on a draft pull request from the story's branch into the epic branch, opened for the checks alone and closed by GitHub once the epic branch held its commits ([#16](https://github.com/themariodiego/nucleate.app/pull/16) to [#20](https://github.com/themariodiego/nucleate.app/pull/20)). NA-54's builder was asked to take three should-fix of NA-53's review, because they touch who sees a member.

## Known gaps

1. **No XP for focus time yet.** A session adds none until story 8.1; My week shows the XP of tasks.
2. **Should-fix left by the reviews**, none blocking: 13 for NA-51, 4 for NA-52, 3 for NA-53 after NA-54 took four of its seven, 7 for NA-54, and 7 across the epic. They are in `docs/reviews/na-51-review.md` to `na-54-review.md` and `epic-7-design-review.md`. The ones a member would notice first: Start session is under the bar on the smallest phone as Focus opens; nothing outside the session screen says a session is running; a duration is written two ways.
3. **Demo data.** The seeded feed holds a shared session of Alma's with no recorded session behind it, so her week is empty beside it.
4. **Size.** All four stories went over the 600 lines of `docs/ENGINEERING.md`, section 3 (NA-54: 631 product lines), and each review says how it would have split.
5. **Security, low findings**: a label typed under "Only you" is shown if the member chooses to be seen mid-session; removal resets "Only you"; a record's draft outlives sign-out in its tab; unshared sessions' words are kept without a stated retention; invisible characters are allowed in a label; no limit on session changes (Q48).
6. Story 4.5, Find anything (NA-40), is still New and is not part of this epic.

## Needs you

- **Q109**, before real members use "Working now": which gives way, the live list or "only I see my focus time"?
- **Performance.** Somebody with an ordinary connection should run Lighthouse's phone profile on the preview once (sign-in, the demo door, then Focus and My week signed in), or say that the gate's stricter reading is the one to hold the app to; by it the public pages were already over budget before this epic.
- **The build machine's browser** (already in `docs/STATE.md`): the cloud machine starts a newer Chromium than Playwright pins. This run used a pinned copy kept in the session's scratch folder; GitHub is unaffected.
- **This pull request is a draft, and its description is not this report.** A hook of the repository refuses the session the request that edits a pull request or marks it ready. Press **Ready for review** yourself; the report is this file.
- The 17 open questions of this run (Q93 to Q109) wait in `docs/handoff/questions.md`; each says what holds meanwhile.

## To accept or send back
- Accept the epic: merge this pull request with a merge commit. GitHub then comments here with a link: press it, press Create pull request and, when its check is green, Merge pull request. That brings the board's change to `main`.
- Send one story back: comment `send back NA-<number>: <reason>`.

You do not need to read code: try the preview and watch the films. The steps are in `docs/tracker/README.md`, "Acceptance from GitHub".
