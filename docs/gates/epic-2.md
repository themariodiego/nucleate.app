# Epic 2: Chapters, people and access

**Status:** waiting for acceptance · **Date:** 24 November 2026 · **Pull request:** [themariodiego/nucleate.app#5](https://github.com/themariodiego/nucleate.app/pull/5)

## What you can do now

A chapter can exist and have people in it. An operator starts a chapter and invites its first lead; a lead invites members, changes their roles, pauses or removes them, makes teams with coordinators, and sets the chapter's name, time zone, week, accent, leaderboard and XP, with a history of who changed what. A member signs in with a link sent by email, fills in a profile with a photo, finds people by name, skill or team, asks to join a team, and moves between the app's seven places on a computer or a phone. Nobody reaches a chapter they are not in, and a check that runs on every pull request now holds that for every route and connector tool, including ones not written yet.

## Try it

- Preview: https://demo.nucleate.app (demo data only, loaded afresh with each deploy). Each device is asked once for the door's code, at https://demo.nucleate.app/demo; you typed it on yours on 24 November 2026.
- Sign in as: on the demo page choose a person. **Asta Example** is a lead of Alpha, **Aksel Example** a coordinator, **Alma Example** a member; the people called Sample are in Beta. Or ask for a sign-in link as `alpha.lead@nucleate.test` and open it in the demo inbox, https://demo.nucleate.app/demo/inbox. No email is ever sent from the preview.
- Three things to try first:
  1. As Asta Example on your phone: More, People, **Change** on somebody. Change a role, pause, resume. Then More, Settings: choose an accent and an XP value, save, and read the history under the form.
  2. As Asta: More, Invitations, invite `nora@nucleate.test`. Open the demo inbox and press "Open invitation": you are the new member, asked for a name, then on Home. This is what a new person's first minute looks like.
  3. As Alma Example (a member): open Teams and ask to join one; look for More, Invitations (it is not there) and open `https://demo.nucleate.app/alpha/invitations` ("This page is for leads"); then `https://demo.nucleate.app/beta/people` ("There is no chapter here for you").

What you will notice, and why it is so: Board, Focus, Rank, Events, Playbooks and Growth each say what will be there and offer one first step, because their epics come later. Every screen's browser title is "nucleate.app" (Epic 12). The preview's invitations and sign-in links work for `@nucleate.test` addresses only.

## Watch it

Evidence gallery: https://nucleate-app-evidence.pages.dev

| Key | Story | Criteria | Passed | Videos |
| --- | --- | --- | --- | --- |
| NA-19 | 2.1 Sign in with an email link | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-19/ |
| NA-20 | 2.2 Start a chapter workspace | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-20/ |
| NA-21 | 2.3 Invite members | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-21/ |
| NA-22 | 2.4 Set up my profile | 3 | 3 | https://nucleate-app-evidence.pages.dev/na-22/ |
| NA-23 | 2.5 Find people in my chapter | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-23/ |
| NA-24 | 2.6 Organise teams | 3 | 3 | https://nucleate-app-evidence.pages.dev/na-24/ |
| NA-25 | 2.7 Move around the app | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-25/ |
| NA-26 | 2.8 Change chapter settings | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-26/ |
| NA-27 | 2.9 Keep each chapter's data to itself | 3 | 3 | https://nucleate-app-evidence.pages.dev/na-27/ |

33 of 33 criteria passed. Story 2.7's films were recorded again at this gate, after its one sentence was corrected. The films of stories 2.1 to 2.6 are from the day each passed QA (22 and 23 November 2026); screens they show have gained places since (People, Teams and Settings behind More), and the gate did not record them again.

## Checks

On `epic/2-chapters-people-and-access` at `fed8a8b`, from a clean install of the lockfile, on 24 November 2026.

| Check | Result |
| --- | --- |
| Types, lint | Pass: no type error, no lint or formatting finding |
| Unit and worker tests | Pass: 868 tests, the isolation suite's 115 among them |
| Browser suite, desktop and phone | Pass: 202 of 202, in 9.6 minutes. It reports one thing as not proven in this run, from story 1.5: the merged pull request of Epic 1 still names the preview's old address |
| Backlog, isolation, bundle budget | Pass: the backlog check, the migrations on an empty database, both builds (a production build holds no demo route, demo page, demo inbox or components page), every served file's headers, `pnpm check:isolation` (the source reading, then 115 of 115), and the shell at 146.1 KB of 180 KB |
| Accessibility on the epic's screens | Pass: axe (WCAG 2.2 A and AA) found no violation in 423 runs over every screen of the epic, in each state worth checking, at 320, 390 and 1280 wide, and seven screens at 200%; the screens of story 2.2, whose spec has no axe call, among them. One thing axe could not work out, on People's Change sheet on a phone, is a false alarm (it takes the bottom bar as lying over the sheet). Not met until Epic 12: every screen's title is "nucleate.app" (WCAG 2.4.2, level A) |
| Design review across the epic | One must-fix, fixed at the gate: the Rank place called the week's ranking a "board", against the design guide. Story 2.7 went back for that sentence, was recorded and judged again, and is merged. Otherwise the screens read as one product; the should-fix items are under "Known gaps" (`docs/reviews/epic-2-design-review.md`) |
| Security review | No high finding. One medium, under "Known gaps" and "Needs you": somebody who joined and never said a name cannot be seen, paused or removed by a lead. Eight low. Nothing lets a request cross chapters (`docs/reviews/epic-2-security-review.md`) |
| Preview and GitHub | The Preview run for the branch's head (run 34) is green, and its deploy step says "The demo door opened with its code: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again". From outside: the preview answers at `https://demo.nucleate.app` (`/api/health` 200), its demo page asks for the code first, and without the code its door opens for nobody. GitHub's checks on the pull request's head had nothing failed. The gallery has a page for every story and a video for every criterion, and the first film of each story was fetched as a film |
| Performance against the preview | Not measured, beyond the size budget above. Performance has its own story in Epic 12 |

Two red moments on the way, said here because a red run is never left out of a report. The gate's first whole-product run was green on `51b4bce`; the design pass then returned story 2.7, and the checks were run again from a clean install on the final head. And one browser test of story 2.6 (`e2e/na-24.spec.ts:828`, "Adding the last member refused") failed once in a builder's run on 24 November and passed in every run of the gate: it does not wait for the first add's answer before the refusal. It is under "Known gaps".

## Decisions made without asking

All are in the tickets, in `DECISIONS.md` and under "Settled by the orchestrator" in `docs/handoff/questions.md`. Those that shape what you see:

- **NA-19 · A sign-in link's token travels in the address's fragment, works once and for 15 minutes**, and a used, expired or unknown link gets one answer. Hard to change later without ending open links; easy now.
- **NA-20 · The operator is whoever holds the operator's token**, in the local app only (Q51). Medium: Epic 12 decides how a real chapter is started.
- **NA-21 · An invitation lasts 14 days, works once, and one send takes fifty people.** Easy: three numbers.
- **NA-22 · A profile is per chapter, and photos are kept in the chapter's store**, not in a bucket. Medium: moving photos later is a migration.
- **NA-23 · A removed member keeps their name on what they did; everything else of them is forgotten.** Hard to change once real data exists.
- **NA-24 · A team coordinator answers requests for their own team and nothing else.** Easy: one line of the permissions table.
- **NA-26 · Settings (Q62, which you left to me):** a chapter is stored on UTC and Settings offers the lead's device zone until one is saved; small, medium and large XP are held in order; the accent is a detail colour in green, blue, purple or yellow, without red. Easy, each one rule.
- **NA-27 · "Not found" at another chapter's address is the existing card "There is no chapter here for you"** (Q63), the same as for an address no chapter has, so that nothing tells the two apart. Easy: one line of text.
- **NA-27 · One door to a chapter's store in place of a list of checked routes** (S27). Hard to remove, on purpose.
- **Run · The epic was built against the order of your answer A4** (2.2 to 2.4 before 2.7), which I had missed; corrected from story 2.5 on. The cost was items carried between stories, all since taken.
- **Run · Five short passes beyond the two returns a story is allowed:** you chose them for 2.3, 2.4 and 2.6; I took one for 2.5 (a film) and one for 2.7 at this gate (one sentence) on those choices.
- **Run · Stories were larger than the 400-line aim** (2.3 about 2,000 lines, 2.1 and 2.8 about 1,200) and were not split, because their criteria were not separable.

## Known gaps

Tracked in `docs/STATE.md` under "Carried from reviews", with the review each comes from.

- **Before real members (Epic 12 at the latest):** a lead cannot see or remove somebody who joined without saying a name (security, medium); the chapter's history holds settings only, with role changes, removals and invitations to come (your answer A30); no rate limit on sign-in (Q48); "sign out everywhere"; a photo sent past the app's own page keeps its metadata; one shared rule for a line of plain text in names.
- **Words and consistency, from the design pass:** a form's error stays after its field is corrected on four forms; "Cancel" on a pending invitation withdraws it at once; three small differences between lists; a person's page says less than their row; a team's and a person's page have no way back on screen.
- **Not built, by your answers:** renaming, re-describing and deleting a team, and taking back a request to join (answer A31, a suggested story for Epic 3).
- **Tests:** `e2e/na-24.spec.ts:828` fails by turns; the isolation suite's guard outside a chapter knows a 400 alone; three unused exports round the second door; the films of stories 2.1 to 2.6 show the More sheet as it was.
- **Hand checks not yet done:** sign out, then Back, in Chrome and Safari; dragging on the More sheet on a real iPhone and Android phone.

## Needs you

1. **Try the preview and watch a film or two**, then accept or send back, as below.
2. **Add the suggested story "Tidy up teams" to Epic 3** in your own words, if you still want it (answer A31, in `docs/handoff/questions.md`).
3. **Say whether "Leaderboard" stays as the setting's name** beside the place called Rank. It is the design guide's word today.
4. **Before Epic 12:** a Cloudflare account of its own for production, and how `dk.nucleate.app` reaches it (question Q60); HQ's answer on who is responsible for members' data (Q19).
5. Whenever you have a phone at hand, the two hand checks above. Nothing waits on them.

## To accept or send back

- Accept the epic: merge this pull request with a merge commit. GitHub then comments here with a link: press it, press Create pull request and, when its check is green, Merge pull request. That brings the board's change to `main`.
- Send one story back: comment `send back NA-<number>: <reason>`.
