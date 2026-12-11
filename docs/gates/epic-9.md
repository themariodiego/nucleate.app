# Epic 9: Growth

**Status:** waiting for acceptance (draft PR — pending Cloudflare token to publish the 14 recorded QA evidence videos to the gallery, and final GitHub `Checks` run on the gate commit) · **Date:** 11 December 2026 · **Pull request:** [#29](https://github.com/themariodiego/nucleate.app/pull/29)

All four stories (`NA-60` to `NA-63`) reached **In Acceptance** with fresh-eyes code review, fresh-eyes design review, and human-paced QA video verification (14 of 14 criteria passed at 390px phone width, 0 `no close-up` annotations). Both the whole-epic security review (0 high findings) and the whole-epic design pass (0 must-fix) passed, and GitHub deployed Epic 9 to the live preview with its demo-door sign-in proof.

## Story checklist
- [x] `NA-60` — Story 9.1: Keep my record (`In Acceptance`)
- [x] `NA-61` — Story 9.2: Set goals (`In Acceptance`)
- [x] `NA-62` — Story 9.3: Hold 1:1s (`In Acceptance`)
- [x] `NA-63` — Story 9.4: Share opportunities (`In Acceptance`)

## What you can do now
- **Members:**
  - Open **Growth** to see a private record of finished tasks (with dates), events crewed, chapter and team roles held, and playbooks written. Rewrite any line in your own words, hide or restore lines, export as a PDF or CV bullet points (copy or download text), and choose which active chapter leads may read your record.
  - Open **Season goals** from Growth to write up to three goals for the season, choose per goal whether chapter leads can see it, and link published board tasks to your goals (from either Season goals or a task's page).
  - Plan and hold private **1:1s** with a chapter lead: edit the date and agenda together, keep shared notes both people see, and turn action items into chapter tasks. Nobody else — not even other chapter leads — can open or list the 1:1.
  - Open **Opportunities** from Growth to post jobs, internships, grants, and courses with a safe `http(s)` link and closing date, filter by kind, keep private saved bookmarks, and watch expired posts leave the list automatically after their closing date.
- **Leads:**
  - View records members explicitly shared with you under **Shared with you** on Growth, read members' goals marked visible to leads under **Shared by members** on Season goals, and run private 1:1s with chapter members.

## Try it
- **Preview:** https://demo.nucleate.app/demo. Type the preview's code, then choose a demo person. It holds Epic 9 at `90767b7` (run 143).
- **Sign in as:** **Alma Example** or **Nora Example** (members of Alpha); **Aksel Example** (coordinator); **Asta Example** (lead). Use a second browser or a private window for the lead.
- **Three things to try first:**
  1. **Record & export.** Open **Growth** as Alma: edit a line in your own words, hide one, download the **PDF** and open **CV bullet points** (copy or download). Share your record with **Asta Example**, then sign in as Asta and open **Shared with you**.
  2. **Goals & 1:1s.** From Growth, open **Season goals**, write two goals (mark one visible to leads), and link a board task to it. Then open **1:1s**, plan a 1:1 with Asta, add shared notes and an action item, and turn the action item into a task. Verify another lead cannot open that 1:1 URL.
  3. **Opportunities.** From Growth, open **Opportunities**, share an internship or grant with a link and closing date, filter by kind, and save it to your private **Saved** list.

## Watch it
Evidence gallery: https://nucleate-app-evidence.pages.dev/ *(all 14 H.264 1280×720 MP4s and posters are recorded, visually verified at 390px wide, and staged locally in `evidence/gallery/na-60/`–`na-63/`; awaiting `CLOUDFLARE_API_TOKEN` in this session to publish via `pnpm evidence:publish NA-60 NA-61 NA-62 NA-63`)*

| Key | Story | Criteria | Passed | Local MP4s (ready to publish) |
| --- | --- | --- | --- | --- |
| NA-60 | 9.1 Keep my record | 4 | 4 | `evidence/gallery/na-60/ac1.mp4`–`ac4.mp4` |
| NA-61 | 9.2 Set goals | 3 | 3 | `evidence/gallery/na-61/ac1.mp4`–`ac3.mp4` |
| NA-62 | 9.3 Hold 1:1s | 4 | 4 | `evidence/gallery/na-62/ac1.mp4`–`ac4.mp4` |
| NA-63 | 9.4 Share opportunities | 3 | 3 | `evidence/gallery/na-63/ac1.mp4`–`ac3.mp4` |

## Checks

All on `epic/9-growth` (`90767b7`).

| Check | Result |
| --- | --- |
| Types, lint | Pass locally (`pnpm typecheck`, `pnpm lint`) and on GitHub (`Checks` run `48808245604`). |
| Unit and worker tests | Pass on GitHub (`Checks` run `48808245604`, all shared, node, and Worker suites green) and targeted local runs (330/330 across Epic 9 + isolation + chapter-store). |
| Browser suite, desktop and phone | Epic 9 specs green locally (`na-60` 10/10, `na-61` 10/10, `na-62` 9/9, `na-63` 12/12, `na-17` 16/16 across desktop + phone). Full whole-repo browser suite runs on GitHub `Checks` for PR [#29](https://github.com/themariodiego/nucleate.app/pull/29). |
| Backlog, isolation, bundle budget | Pass (`pnpm check`). 72/72 stories linked, 30/30 Must Haves covered; migrations `0047_member_record.sql`–`0050_opportunities.sql` apply cleanly on an empty database (51 migrations / 51 tables); isolation suite passes **281/281** tests; app shell is **179.3 KB of 180 KB** and every lazy Growth route is well under 60 KB (`growth-screen` 4.6 KB, `goals-screen` 4.1 KB, `opportunities-screen` 4.3 KB, `consent-screen` 1.8 KB). |
| Accessibility on the epic's screens | Pass. axe WCAG 2.2 A/AA checks passed with 0 violations across all Epic 9 screens (`Growth`, `Shared record`, `Season goals`, `Task goal link`, `1:1s`, `1:1 detail`, `Opportunities`, and modal sheets) plus full keyboard Tab/Escape/focus-handoff checks. |
| Design review across the epic | Approved as a set, with 0 must-fix, 2 should-fix, and 3 nits. [Review](../reviews/epic-9-design-review.md) |
| Security review | No high findings. 1 medium finding (zero-side-effect private-vs-deleted oracle on a previously-shared goal UUID in `apps/worker/src/chapter/goals.ts:145-160`), 2 low findings (`one-on-ones.ts` UUID existence probe and `record.ts` unshare probe). Cross-chapter isolation, private data lifecycle, roles, URL safety, and PDF generation verified clean. [Review](../reviews/epic-9-security-review.md) |
| Preview | Pass. GitHub deploy run 143 ([run 48808236098](https://github.com/themariodiego/nucleate.app/actions/runs/48808236098), 56s) deployed `90767b7` to `https://demo.nucleate.app` and wrote its proof line: *"The demo door opened with its code: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again, and 404 for a name that is not in the demo data."* Outside verification (`e2e/na-17.spec.ts`, 16/16) confirmed `/api/health`, demo door closure, CSP/headers, and single app script. |
| Performance against the preview | Not measured directly from this sandbox (same constraint noted in Epics 7–8); Epic 9 adds nothing to the public unauthenticated pages and lazy-loads every Growth route behind the 179.3 KB shell. |

## Decisions made without asking
Each is recorded in `docs/handoff/questions.md` with what was built meanwhile:
- **NA-60, Q126–Q127:** Events crewed includes every published event where the member holds a crew role (hideable if upcoming); roles held combines current role, recorded chapter role history, and team roles; playbooks written credits version-1 authorship plus owned seeded guides (excluding the unowned starter guide). Sharing is per active lead, read-only with visible rewritten lines only, cleared on lead demotion or member removal. Pure zero-dependency PDF 1.4 generator (`packages/shared/src/record-pdf.ts`) adds 0 KB to the web shell.
- **NA-61, Q128–Q130:** Goals scope to the active Rank season when one runs, or an unscoped "this season" bucket when no season is running. Shared goals appear to chapter leads under "Shared by members" on `/<chapter>/growth/goals`. Any published on-board chapter task can be linked to one or more goals from either Season goals or the task page.
- **NA-62, Q131–Q132:** Both leads and members can initiate planning a 1:1 (always pairing one lead with one active member). Turning an action item into a task creates an open task (with `why` and `done`) for leads/coordinators or a `suggested` task for members, linked idempotently via `one_on_one_action_items.task_id` with no reverse pointer from public tasks back to the private 1:1.
- **NA-63, Q133–Q134:** Opportunities stay listed through their `closingDate` in the chapter's configured time zone (`closingDate >= today`) and leave strictly after (`closingDate < today`); past closing dates are refused on creation. Removing a member deletes their private `opportunity_saves` while keeping opportunities they posted under their name.

## Known gaps
1. **Evidence gallery publish pending Cloudflare token:** All 14 MP4s and posters are verified and staged locally under `evidence/gallery/na-60/`–`na-63/` with `evidence/gallery/gallery.json` ready. Once `CLOUDFLARE_API_TOKEN` is supplied, run `pnpm evidence:publish NA-60 NA-61 NA-62 NA-63` to publish them and link each story on `docs/tracker/board.md`.
2. **Non-blocking should-fix items from story and whole-epic reviews:** Logged in `docs/reviews/na-60-review.md`–`na-63-review.md` and `docs/reviews/epic-9-design-review.md` (e.g., grouping the three Growth links into one compact hub card, adding a divider / `max-w-reading` on Opportunities, shortening the duplicate `Shared notes` textarea label to `Notes`, and scoping goal idempotency keys per member to close the medium security finding).

## Needs you
1. **Publish the 14 QA videos to the evidence gallery** (provide `CLOUDFLARE_API_TOKEN` so this session can run `pnpm evidence:publish NA-60 NA-61 NA-62 NA-63`, then mark PR #29 Ready for review).
2. **Review the 1 medium security finding** (`docs/reviews/epic-9-security-review.md`, M1: `goals.ts` private-vs-deleted UUID oracle for a lead with 3 goals) before real chapters use Season goals, and review open product questions **Q126–Q134** in `docs/handoff/questions.md`.
3. **Wait for final GitHub `Checks` to turn green** on PR #29, then try https://demo.nucleate.app and accept or return any story.

## To accept or send back
- **Accept the epic:** merge pull request [#29](https://github.com/themariodiego/nucleate.app/pull/29) with a merge commit. GitHub then comments on the pull request with a link: press it, press **Create pull request** and, when its check is green, **Merge pull request**. That brings the board's change to `main`.
- **Send one story back:** comment `send back NA-<number>: <reason>` on pull request [#29](https://github.com/themariodiego/nucleate.app/pull/29).
