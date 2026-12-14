# Epic 12: Install, release and trust

**Status:** waiting for acceptance · **Date:** 13 December 2026 · **Pull request:** [#36](https://github.com/themariodiego/nucleate.app/pull/36)

Every check is green. All ten stories (`NA-75` to `NA-84`) reached **In Acceptance** with fresh-eyes code review, fresh-eyes design review, and human-paced QA video verification (27 of 27 criteria passed at 390px phone width, 0 `no close-up` annotations, all 27 published and verified in the evidence gallery). The whole-application security review (performed during `NA-82` and re-verified at the Epic 12 gate) passed with **0 high findings** (`2` medium, `1` low tracked below); the whole-epic design pass approved Epic 12 as one coherent product next to Epics 1–11 with **0 must-fix**, **0 should-fix**, and **52 gate WCAG 2.2 AA axe-core scans** (plus `NA-80`'s **56-route WCAG 2.2 AA sweep**) clean with **0 violations**; GitHub's whole-product `Checks` suite passed all **1,480 / 1,480** desktop and phone browser tests; and GitHub deployed Epic 12 (`8e4a039`) to the live preview with its demo-door sign-in proof.

## Story checklist
- [x] `NA-75` — Story 12.1: Install the app (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-75/)
- [x] `NA-76` — Story 12.2: Keep working on a weak connection (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-76/)
- [x] `NA-77` — Story 12.3: See what is new (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-77/)
- [x] `NA-78` — Story 12.4: Take my data with me or delete it (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-78/)
- [x] `NA-79` — Story 12.5: Set up a new chapter in 30 minutes (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-79/)
- [x] `NA-80` — Story 12.6: Use every screen with a keyboard and a screen reader (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-80/)
- [x] `NA-81` — Story 12.7: Stay fast on a mid-range phone (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-81/)
- [x] `NA-82` — Story 12.8: Be safe by default (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-82/)
- [x] `NA-83` — Story 12.9: Do anything from the keyboard (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-83/)
- [x] `NA-84` — Story 12.10: Pilot with a demo chapter (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-84/)

## What you can do now
- **Every chapter member (install, offline, updates, keyboard, privacy & accessibility):**
  - Install `nucleate.app` from **Profile → Install app** (or the browser install button on Windows, Mac, Android, or iPhone); opening the installed icon resumes where you left off.
  - Read visited tasks and playbooks offline, and claim/submit/comment on tasks on a weak connection with calm offline status, automatic replay when reconnected, and clean rollback if a change is refused.
  - See a calm refresh prompt when a new version is ready without losing what you are writing, browse plain-English updates on **What’s new** (`/<chapter>/whats-new`), and optionally opt in to **Release notes by email** inside **Profile**.
  - Press **Ctrl+K** / **Cmd+K** from anywhere in a chapter to jump to any place, start a focus session, or find a published board task by keyboard alone — alongside a **Skip to main content** link, WCAG 2.2 AA contrast across all four accents, and `prefers-reduced-motion` support across all 56 screens.
  - Download a personal JSON copy of your own data or delete your account (keeping past chapter contributions as **Former member** while removing personal data) from **Profile → Your data**, and read the plain-English **/privacy** page at any time.
- **Chapter leads & operators (release emails, chapter export, security & onboarding):**
  - Preview and send a release's notes once by email to opted-in chapter members from **What’s new** (without ever exposing member email addresses), and export the chapter's public content from **Settings → Export chapter content**.
  - Rely on built-in D1 rate limits on sign-in links, invitations, and the Claude connector, plus complete zero-PII audit history in **Settings → History** (roles, membership changes, invitations without emails, XP corrections, settings, deleted comments, account deletions, and sent release notes).
  - Spin up a new chapter in under 30 minutes using the step-by-step operator guide (`docs/NEW_CHAPTER.md`) and run the three-role demo chapter pilot (`docs/UAT_SCRIPT.md`).

## Try it
- **Preview:** https://demo.nucleate.app/demo. Type the preview's code, then choose a demo person. It holds Epic 12 (`8e4a039`, deploy run [`49154202863`](https://github.com/themariodiego/nucleate.app/actions/runs/49154202863)).
- **Sign in as:** **Asta Example** (lead of Alpha) and **Alma Example** or **Nora Example** (members of Alpha).
- **Four things to try first:**
  1. **Command palette & keyboard navigation.** Press `Tab` on Home to see **Skip to main content**, then press `Ctrl+K` (or `Cmd+K`), jump to **Board** or a task by keyboard alone, and try **Start a focus session**.
  2. **Install, What’s new & Your data.** Open **Profile** to inspect the **Install app** card, toggle **Release notes by email**, open **What’s new**, and test **Download my data** under **Your data** (and open `/privacy`).
  3. **Offline resilience.** Visit a task and a playbook, turn on airplane mode (or DevTools Offline), reload to confirm both remain readable with the calm offline banner, post a comment or move a task, then reconnect and watch it sync cleanly.
  4. **Lead tools & pilot script.** As **Asta**, preview and send a release note on **What’s new**, export chapter content on **Settings**, check **Settings → History** for zero-PII audit entries, and walk through `docs/UAT_SCRIPT.md` (including the four-device install checklist).

## Watch it
Evidence gallery: https://nucleate-app-evidence.pages.dev/

| Key | Story | Criteria | Passed | Videos |
| --- | --- | --- | --- | --- |
| NA-75 | 12.1 Install the app | 2 | 2 | [na-75](https://nucleate-app-evidence.pages.dev/na-75/) |
| NA-76 | 12.2 Keep working on a weak connection | 3 | 3 | [na-76](https://nucleate-app-evidence.pages.dev/na-76/) |
| NA-77 | 12.3 See what is new | 3 | 3 | [na-77](https://nucleate-app-evidence.pages.dev/na-77/) |
| NA-78 | 12.4 Take my data with me or delete it | 4 | 4 | [na-78](https://nucleate-app-evidence.pages.dev/na-78/) |
| NA-79 | 12.5 Set up a new chapter in 30 minutes | 3 | 3 | [na-79](https://nucleate-app-evidence.pages.dev/na-79/) |
| NA-80 | 12.6 Use every screen with a keyboard and a screen reader | 3 | 3 | [na-80](https://nucleate-app-evidence.pages.dev/na-80/) |
| NA-81 | 12.7 Stay fast on a mid-range phone | 2 | 2 | [na-81](https://nucleate-app-evidence.pages.dev/na-81/) |
| NA-82 | 12.8 Be safe by default | 3 | 3 | [na-82](https://nucleate-app-evidence.pages.dev/na-82/) |
| NA-83 | 12.9 Do anything from the keyboard | 1 | 1 | [na-83](https://nucleate-app-evidence.pages.dev/na-83/) |
| NA-84 | 12.10 Pilot with a demo chapter | 3 | 3 | [na-84](https://nucleate-app-evidence.pages.dev/na-84/) |

Each story's page has a video per criterion, **27 in all** (**0** `no close-up` annotations). Verified HTTP `200` on all 10 story pages and HTTP `206` byte-range seeking + clean H.264 `1280×720` decode across all 27 published MP4s.

## Checks

All on `epic/12-install-release-and-trust`. The whole-product GitHub `Checks` suite passed 100% on `8e4a039`; the final commit changes only `docs/gates/epic-12.md`, `docs/reviews/epic-12-security-review.md`, `docs/reviews/epic-12-design-review.md`, `docs/STATE.md`, and rendered `docs/tracker/board.md`.

| Check | Result |
| --- | --- |
| Types, lint | Pass locally (`pnpm typecheck`, `pnpm lint`) and on GitHub ([run `49154206928`](https://github.com/themariodiego/nucleate.app/actions/runs/49154206928/job/151207820834)). |
| Unit and worker tests | Pass locally and on GitHub (**157 files, 1,922 tests**, [run `49154206928`](https://github.com/themariodiego/nucleate.app/actions/runs/49154206928/job/151207820834)). |
| Browser suite, desktop and phone | Pass on GitHub: full whole-repo desktop and phone suite passed **1,480 / 1,480** (55.1m; full job `151207820834` 1h 0m 26s; [run `49154206928`](https://github.com/themariodiego/nucleate.app/actions/runs/49154206928/job/151207820834)). |
| Backlog, isolation, bundle budget | Pass (`pnpm check`). 72/72 stories linked, 30/30 Must Haves covered; directory (`0012_rate_limits.sql`, 12 tables) and chapter (`0059_release_notes.sql`, 64 tables) migrations apply cleanly on an empty database with 0 drift; isolation passes **357 / 357** Worker tests + **19 / 19** AST checks; app shell is **168.1 KB of 180 KB** (`11.9 KB` headroom — down from `179.0 KB` before `NA-81`), CSS **8.6 KB of 25 KB**, initial transfer **177.4 KB of 210 KB**, and every lazy route chunk is well under 60 KB. |
| Accessibility on the epic's screens | Pass. **52 gate axe-core WCAG 2.2 AA scans** across all Epic 12 screens/overlays and all 4 accents at 320×568, 390×844, and 1440×900 — plus `NA-80`'s **56-route WCAG 2.2 AA sweep** — returned **0 violations** and **0 incomplete**, with keyboard navigation, skip link, and `prefers-reduced-motion: reduce` verified. |
| Design review across the epic | Approved as a set with **0 must-fix**, **0 should-fix**, and **0 horizontal overflows** (plus 2,270-string / 218-toast writing-rules AST audit with **0 violations**). [Review](../reviews/epic-12-design-review.md) |
| Security review | Pass — **0 high findings**, **2 medium findings** (`M1` recipient-weighted invitation quota alongside request rate limit; `M2` wiping remaining unsent draft prefixes and broadcasting `announceSessionChange()` on sign-out / account deletion), and **1 low finding** (`L1` rate-limiting `GET /api/c/:chapter/connector/consent` D1 writes). [Review](../reviews/epic-12-security-review.md) · [NA-82 whole-app review](../reviews/na-82-security-review.md) |
| Preview | Pass. GitHub deploy ([run `49154202863`](https://github.com/themariodiego/nucleate.app/actions/runs/49154202863)) deployed Epic 12 (`8e4a039`) to `https://demo.nucleate.app` (Version `c1dac2ae-2048-4720-a49b-5e3cb7bb022e`) and wrote its proof line: *"The demo door opened with its code: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again, and 404 for a name that is not in the demo data."* Outside verification (`e2e/na-17.spec.ts`, **16 / 16**) confirmed `/api/health`, demo door closure, CSP/headers, single app script, and `dk.nucleate.app` silence. |
| Performance against the preview | Verified on production build under 4G + 4× CPU phone emulation during `NA-81` (`e2e/na-81.spec.ts`): Home **1,920 ms**, Board **850 ms**, Task **971 ms** (all `< 2,000 ms`), and tap-to-next-paint **49 ms / 59 ms** (all `< 100 ms`), with initial `<link rel="modulepreload">` files cut from `31` to `10`. Direct signed-in measurement against `demo.nucleate.app` remains off-limits per gate rules. |

## Decisions made without asking
Each is recorded in `docs/handoff/questions.md` (`Q147`–`Q154`) with what was built meanwhile:
- **NA-75, Q147:** Placed the optional **Install app** card inside `/<chapter>/profile` (preserving the 320×568 no-scroll `More` sheet with zero auto-popping banners) and restricted last-place resume to installed standalone / `/?source=pwa` launches.
- **NA-83, Q148:** Command Palette (`Ctrl/Cmd+K`) **Start a focus session** opens `/<chapter>/focus` with keyboard focus straight in *"What are you working on?"*, and palette task search lists published on-board tasks only (up to 8 matches).
- **NA-78, Q149:** Sole-active-lead self-deletion is refused with `409` (`lastLead`) until another active lead exists, and lead chapter content export excludes the Partnerships pipeline and partner business contacts alongside private member records.
- **NA-76, Q150:** Offline caching stays limited to the static shell plus member-scoped visited tasks, task activity, and playbooks (wiping on sign-out, account switch, or `401`/`403`/`412`), and the FIFO offline queue covers board task moves and task comments with refusal rollback while other forms keep local drafts.
- **NA-77, Q151:** Curated plain-English releases live in `@nucleate/shared/releases`, default-OFF **Release notes by email** lives on `/<chapter>/profile`, and each release can be sent at most once per chapter only when at least one active member has opted in.
- **NA-82, Q152:** Fixed-window rate limits (sign-in 10/15m email & 60/15m IP; invitations 20/hr lead & 30/hr chapter; connector 40/15m register, 60/m token, 30/15m consent, 120/m IP & 60/m member on `/mcp`) and per-role batch invitation audit grouping with zero emails (answer A30).
- **NA-84, Q153 & Q154:** Kept accepted Story 5.3 (`manage-onboarding` lead-only) and Story 6.5 (`manage-event-crew` event-owner-only) permissions unchanged; logged follow-up questions for whether coordinators should see read-only team onboarding progress (`Q153`) and whether leads should manage crew on coordinator-proposed events they approved (`Q154`).

## Known gaps
1. **Non-blocking security follow-ups (`docs/reviews/epic-12-security-review.md`):** `M1` add a recipient-weighted hourly invitation quota alongside the per-request limit before bulk production mail; `M2` clear remaining unsent draft storage prefixes and broadcast `announceSessionChange()` on account deletion; `L1` rate-limit `GET /api/c/:chapter/connector/consent` D1 writes.
2. **Human pilot & physical-device install check (Answers `A25`, `A28`):** Automated tests verify all 28 three-role pilot steps in Chromium (`e2e/na-84.spec.ts`, `docs/reviews/na-84-pilot-findings.md`), while the live three-person staging walk-through with five feedback questions and physical installs on Windows, Mac, Android, and iPhone require humans using `docs/UAT_SCRIPT.md`.
3. **Production account, DNS & HQ privacy controller (`Q19`, `Q60`, `A24`, `A25`):** Setting up the separate production Cloudflare account (`dk.nucleate.app`) and confirming HQ's named data controller for `/privacy` remain human/HQ decisions.
4. **Optional post-Epic-12 follow-up stories (`Q153`, `Q154`):** Coordinator read-only team onboarding visibility and lead crew management on coordinator-proposed events.

## Needs you
1. **Merge PR [#34](https://github.com/themariodiego/nucleate.app/pull/34) (`epic/11-claude-and-integrations`) and its `accept/epic-11` PR first** (still open and green on GitHub), so Epic 11 lands on `main` cleanly ahead of Epic 12.
2. **Try the preview (`https://demo.nucleate.app/demo`) and watch the videos, then accept [#36](https://github.com/themariodiego/nucleate.app/pull/36)** (or send back any story with a comment).
3. **Run the human 3-person staging pilot and 4-device install checklist** in `docs/UAT_SCRIPT.md` before onboarding a real chapter.
4. **Review the 2 medium security follow-ups** (`docs/reviews/epic-12-security-review.md`) and open questions **Q19, Q60, and Q147–Q154** in `docs/handoff/questions.md`.

## To accept or send back
- **Accept the epic:** merge pull request [#36](https://github.com/themariodiego/nucleate.app/pull/36) with a merge commit. GitHub then comments on the pull request with a link: press it, press **Create pull request** and, when its check is green, **Merge pull request**. That brings the board's change to `main`.
- **Send one story back:** comment `send back NA-<number>: <reason>` on pull request [#36](https://github.com/themariodiego/nucleate.app/pull/36).
