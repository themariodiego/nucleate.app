# Epic 4: Home, feed and notifications (Completion — NA-38 & NA-40)

**Status:** waiting for acceptance · **Date:** 17 December 2026 · **Pull request:** [#41](https://github.com/themariodiego/nucleate.app/pull/41)

Every check is green. With **NA-38** (*4.3 See my Home at a glance*) and **NA-40** (*4.5 Find anything*) now **In Acceptance** beside **NA-36**, **NA-37**, and **NA-39** (already `Done` from [#9](https://github.com/themariodiego/nucleate.app/pull/9)), Epic 4 is complete — bringing the project board to **70 Done + 2 In Acceptance = 72 / 72 stories built**.

Both stories passed fresh-eyes code review, fresh-eyes design review, and human-paced QA video verification (6 of 6 criteria passed at 390px phone width, 0 `no close-up` annotations, all 6 MP4s live and byte-range verified in the evidence gallery). The Epic 4 completion security & privacy review passed with **0 high, 0 medium, and 0 low findings**; the whole-epic design pass approved Home and Search beside Epics 1–12 with **0 must-fix**, **0 WCAG 2.2 AA violations**, and **0px cold-load Home layout shift** across 320 / 390 / 1440px; and GitHub deployed `epic/4-home-feed-and-notifications` (`88b38a8`) to `https://demo.nucleate.app` with its demo-door sign-in proof.

## Story checklist

- [x] `NA-36` — Story 4.1: See what the chapter got done (`Done`, [#9](https://github.com/themariodiego/nucleate.app/pull/9)) · [videos](https://nucleate-app-evidence.pages.dev/na-36/)
- [x] `NA-37` — Story 4.2: Cheer and comment (`Done`, [#9](https://github.com/themariodiego/nucleate.app/pull/9)) · [videos](https://nucleate-app-evidence.pages.dev/na-37/)
- [x] `NA-38` — Story 4.3: See my Home at a glance (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-38/)
- [x] `NA-39` — Story 4.4: Get notifications in the app and by email (`Done`, [#9](https://github.com/themariodiego/nucleate.app/pull/9)) · [videos](https://nucleate-app-evidence.pages.dev/na-39/)
- [x] `NA-40` — Story 4.5: Find anything (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-40/)

## What you can do now

- **Home at a glance (`NA-38`, `/<chapter>/home`):**
  - Open **Home** to a single calm starting card: **"What are you working on?"**, a **"Start session"** button, and your currently held tasks as quick toggle choices (or your active session card with **"Open session"** if you are already in a session).
  - See **"My week"** right below with your private weekly **XP**, **focus time against your weekly goal**, and **tasks done** (strictly visible only to you — never exposed to other members or leads).
  - See **"Up next"** with who is **Working now** (opted-in live sessions without timestamps or durations), your **next due task**, and the **next upcoming event**, followed by onboarding steps, notifications, and the chapter feed.
  - When a new release is out, see a single calm **"What’s new"** line at the top of Home that you can open or **Dismiss** cleanly (persisted per release and cleared on sign-out/member switch).
- **Find anything (`NA-40`, `/<chapter>/search`):**
  - Open **Search** from the header **Chapter tools** landmark (`<nav aria-label="Chapter tools">`) or the `Ctrl/Cmd+K` Command Palette.
  - Search **Tasks**, **Playbooks**, **Events**, and **People** from a single input with results grouped by kind, role-aware visibility (lead-only drafts and proposals stay hidden from members; hidden emails and private tables are never searched or leaked), and strict chapter isolation.

## Try it

- **Preview:** https://demo.nucleate.app/demo. Type the preview's code, then choose a demo person. It holds Epic 4 completion (`88b38a8`, deploy run [`50113676293`](https://github.com/themariodiego/nucleate.app/actions/runs/50113676293), version `42e033ce-22b9-4dee-a050-4a7cfbf7c5db`).
- **Sign in as:** **Asta Example** (lead of Alpha) and **Alma Example** (member of Alpha) — plus **Bo Example** (Beta) to verify chapter isolation.
- **Three things to try first:**
  1. **Home at a glance (`NA-38`).** As Alma, check **"What are you working on?"** with held task chips, verify **"My week"** stats and **"Up next"** (Working now, next due task, next event), start a session directly from Home, and test opening or dismissing the **"What’s new"** line.
  2. **Find anything (`NA-40`).** Tap **Search** in the header (or press `Ctrl/Cmd+K` → **Search**), type a word that matches across **Tasks**, **Playbooks**, **Events**, and **People**, open results directly, and confirm a clean no-results state + **Clear search** focus return.
  3. **Chapter isolation & role privacy.** Compare **Asta** (lead) vs **Alma** (member) in Search (draft tasks stay lead-only), and sign in as a **Beta** member to verify zero Alpha items ever appear in Home or Search.

## Watch it

Evidence gallery: https://nucleate-app-evidence.pages.dev/

| Key | Story | Criteria | Passed | Videos |
| --- | --- | --- | --- | --- |
| NA-38 | 4.3 See my Home at a glance | 4 | 4 | [na-38](https://nucleate-app-evidence.pages.dev/na-38/) |
| NA-40 | 4.5 Find anything | 2 | 2 | [na-40](https://nucleate-app-evidence.pages.dev/na-40/) |
| NA-36 | 4.1 See what the chapter got done *(Done in #9)* | 4 | 4 | [na-36](https://nucleate-app-evidence.pages.dev/na-36/) |
| NA-37 | 4.2 Cheer and comment *(Done in #9)* | 3 | 3 | [na-37](https://nucleate-app-evidence.pages.dev/na-37/) |
| NA-39 | 4.4 Get notifications in the app and by email *(Done in #9)* | 4 | 4 | [na-39](https://nucleate-app-evidence.pages.dev/na-39/) |

All 6 new MP4s (`na-38/ac1–ac4`, `na-40/ac1–ac2`; **0** `no close-up` annotations) are live in the evidence gallery with verified HTTP `200` story pages, HTTP `206` byte-range streaming, and both stories listed on the gallery home index.

## Checks

All verified on `epic/4-home-feed-and-notifications` (`88b38a8`; the final gate commit adds only `docs/gates/epic-4.md`, `docs/reviews/epic-4-completion-security-review.md`, `docs/reviews/epic-4-completion-design-review.md`, `docs/STATE.md`, and rendered `docs/tracker/board.md`).

| Check | Result |
| --- | --- |
| Types and lint | Pass locally (`pnpm typecheck`, `pnpm lint`: `eslint . && prettier --check .`) and checked by GitHub `Checks` on [#41](https://github.com/themariodiego/nucleate.app/pull/41/checks). |
| Unit and worker tests | Pass locally (**101 files, 1,015 node tests** + **3 files, 14 Epic 4 worker tests** + **98 security-targeted tests**) and full worker suite checked on GitHub `Checks`. |
| Browser suite, desktop and phone | Pass locally on targeted Epic 4 + accessibility + keyboard regression specs (**53 / 53** across `na-15`, `na-36`, `na-38`, `na-39`, `na-40`, `na-80`, `na-83`, desktop + phone, including all 56 WCAG 2.2 AA routes) and full whole-repo suite checked on GitHub `Checks`. |
| Backlog, isolation, bundle budget | Pass (`pnpm check`). **72 / 72** stories linked (`70 Done`, `2 In Acceptance`), **30 / 30** Must Haves covered; `db:check` passes with 0 drift; isolation passes **360 / 360** Worker tests + AST door checks (including `/home` and `/search`); app shell is **169.4 KB of 180 KB**, CSS **8.6 KB of 25 KB**, initial transfer **178.8 KB of 210 KB**, `home-page` **8.0 KB / 60 KB**, `search-screen` **4.1 KB / 60 KB**. |
| Accessibility on the epic's screens | Pass. `0` WCAG 2.2 AA axe-core violations across all Home and Search states at `320×568`, `390×844`, and `1440×900` plus all 56 routes in `e2e/na-80.spec.ts`; keyboard navigation, `Dismiss`/`Clear search` focus handoffs, `<nav aria-label="Chapter tools">`, and `prefers-reduced-motion: reduce` verified. |
| Design review across the epic | Approved as one cohesive product beside Epics 1–12 with **0 must-fix**, **1 non-blocking should-fix** (`Open session` forced-colors border), **2 nits**, **0 horizontal overflows**, and **0px cold-load Home layout shift** across 320 / 390 / 1440px. [Review](../reviews/epic-4-completion-design-review.md) |
| Security review | Approved — **0 high, 0 medium, 0 low findings** across all 51 changed files, verifying `/home` caller-only privacy, `/search` role/table/email privacy, NFD literal matching (zero SQL `LIKE` / ReDoS), `<= 100`-char edge clamping, and `360 / 360` cross-chapter isolation. [Review](../reviews/epic-4-completion-security-review.md) |
| Preview | Pass. GitHub deploy ([run `50113676293`](https://github.com/themariodiego/nucleate.app/actions/runs/50113676293), 47s) deployed `88b38a8` to `https://demo.nucleate.app` (Version `42e033ce-22b9-4dee-a050-4a7cfbf7c5db`) and wrote its proof line: *"The demo door opened with its code: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again, and 404 for a name that is not in the demo data."* Outside verification (`e2e/na-17.spec.ts`, **16 / 16**) confirmed `/api/health`, demo door closure, CSP/headers, and single app script. |
| GitHub checks | https://github.com/themariodiego/nucleate.app/pull/41/checks — full required `Checks` suite must be green before merge. |

## Decisions made without asking

- **NA-38 (`Home at a glance`):** `GET /api/c/:chapter/home` returns strictly the caller's own held tasks, active session, visibility flag, weekly stats, next due task, next upcoming event, opted-in `workingNow` rows (no durations/timestamps), and latest release headline. Dismissing a "What’s new" line is stored locally per release and wiped on sign-out or member change.
- **NA-40 (`Find anything`):** Search lives at `/<chapter>/search`, reached from the header `<nav aria-label="Chapter tools">` (preserving the single-link `role="banner"` contract) and from the `Ctrl/Cmd+K` Command Palette. Matching runs in memory over typed Drizzle queries using NFD-folded literal matching (`searchKey`), capped at 10 results per group (`Tasks`, `Playbooks`, `Events`, `People`) with a 100-character query limit.
- **Test integration adjustments (`8f2f193`, `88b38a8`):** Added `/home` to the full-endpoint privacy sweep in `apps/worker/src/api/week.test.ts` (asserting caller-only `memberId`, `goalHours`, and `focusMinutes`), stabilized `publishedAt` timestamps in `apps/worker/src/api/home.test.ts`, and updated `e2e/na-15.spec.ts` AC2 to assert zero password/email inputs (rather than zero total `<input>` elements, now that Home includes the "What are you working on?" text box).

## Known gaps

- **Non-blocking design polish (`docs/reviews/epic-4-completion-design-review.md`):** 1 non-blocking Should-fix (add `border border-transparent` to the active-session `"Open session"` link in `apps/web/src/home/home-start-form.tsx:79` for Windows High Contrast `forced-colors: active`) and 2 minor Nits.
- **Production go-live & security hardening:** Tracked separately in PR [#40](https://github.com/themariodiego/nucleate.app/pull/40) (`release/production-dk`) with zero migration collisions — PR #40 and PR #41 can be merged in either order.

## Needs you

1. Try **Home** and **Search** on the live preview (`https://demo.nucleate.app/demo`) and watch the 6 new videos (`https://nucleate-app-evidence.pages.dev/na-38/` and `/na-40/`).
2. Accept [#41](https://github.com/themariodiego/nucleate.app/pull/41) (or send back a story with a comment) to bring the board to **72 / 72 Done**.

## To accept or send back

- **Accept the epic:** merge pull request [#41](https://github.com/themariodiego/nucleate.app/pull/41) with a merge commit. GitHub then creates `accept/epic-4` and comments on the pull request with a link: press it, press **Create pull request**, and when its check is green, press **Merge pull request**. That moves `NA-38` and `NA-40` to **Done** on `main` (**72 / 72 Done**).
- **Send one story back:** comment `send back NA-<number>: <reason>` on pull request [#41](https://github.com/themariodiego/nucleate.app/pull/41).
