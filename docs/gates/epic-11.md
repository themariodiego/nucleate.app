# Epic 11: Claude and integrations

**Status:** waiting for acceptance · **Date:** 12 December 2026 · **Pull request:** [#34](https://github.com/themariodiego/nucleate.app/pull/34)

Every check is green. All six stories (`NA-69` to `NA-74`) reached **In Acceptance** with fresh-eyes code review, fresh-eyes design review, and human-paced QA video verification (14 of 14 criteria passed at 390px phone width, 0 `no close-up` annotations, all 14 published and verified in the evidence gallery). The whole-epic security review closed its single High finding (enforcing distinct `identity`, `chapter:read`, and `tasks:write` OAuth scopes with fail-closed legacy grant handling and an honest `/authorize` consent screen) and passed R2 with **0 high findings**; the whole-epic design pass (including `/authorize` R2 and the `bfaead6` delta pass) passed with **0 must-fix** and **115 WCAG 2.2 AA axe-core scans clean**; GitHub's whole-product `Checks` suite passed all **1,428 / 1,428** desktop and phone browser tests; and GitHub deployed Epic 11 (`bfaead6`) to the live preview with its demo-door sign-in proof.

## Story checklist
- [x] `NA-69` — Story 11.1: Use my chapter's context in Claude (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-69/)
- [x] `NA-70` — Story 11.2: Act on tasks from Claude (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-70/)
- [x] `NA-71` — Story 11.3: Connect Claude from the app (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-71/)
- [x] `NA-72` — Story 11.4: Post chapter updates to Slack (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-72/)
- [x] `NA-73` — Story 11.5: Bring in members and past events (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-73/)
- [x] `NA-74` — Story 11.6: Attach files by link (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-74/)

## What you can do now
- **Every chapter member (Claude connector & links):**
  - Open **Profile → Connect Claude** (`/<chapter>/profile/claude`) for the 3-step setup guide, one-click copyable connector address (`${origin}/mcp`), live **Check connection** showing when Claude last worked, and one-click **Disconnect Claude** (immediately revoking access and refresh tokens).
  - Once connected through the honest `/authorize` consent screen (`identity`, `chapter:read`, `tasks:write`), ask Claude about your tasks, open board tasks, task details, playbooks, and upcoming events — and ask Claude to **claim a task**, **comment on it**, or **submit your work** with a preview-before-confirm step. Everything Claude does appears in the app under your name marked **· through Claude** / **Submitted through Claude**, and Claude can never read 1:1s, season goals, partners, feedback, or focus time.
  - Press **Work on this with Claude** on any on-board task to open Claude in a new tab with a pre-filled prompt naming the task and chapter.
  - Paste `http(s)` links on **tasks**, **playbooks**, and **events** with automatic Google Docs, Sheets, Slides, and Drive icons and editable titles — opening cleanly in a new tab without ever requesting Google Drive access.
- **Chapter leads (Slack & imports):**
  - Open **Settings → Slack updates** to paste a Slack webhook address (`https://hooks.slack.com/services/...`), choose which public chapter updates to post (new tasks, completed tasks, new events, published/updated playbooks), send a test message, and inspect recent deliveries — while structurally guaranteeing 1:1s (even converted action-item tasks), goals, partners, feedback, focus sessions, and member emails never leave to Slack.
  - Open **Settings → Import** (or **Invitations → Import from file**) to upload CSV/TSV files of **members to invite** or **past events with dates and attendance**, review a clear preview with problem rows marked before confirming, and browse imported historical events cleanly in **Events** and **Chapter health**.

## Try it
- **Preview:** https://demo.nucleate.app/demo. Type the preview's code, then choose a demo person. It holds Epic 11 (`bfaead6`, deploy run [`48991257989`](https://github.com/themariodiego/nucleate.app/actions/runs/48991257989)).
- **Sign in as:** **Asta Example** (lead of Alpha) and **Alma Example** or **Nora Example** (members of Alpha).
- **Four things to try first:**
  1. **Connect Claude & task prompt.** As **Alma**, open **Profile → Connect Claude**, copy the connector address, click **Check connection**, then open any on-board task and click **Work on this with Claude** (confirming it opens `claude.ai/new?q=...` in a new tab with the task name and ID while keeping the app tab open).
  2. **Attach files by link.** On a task, a playbook, and an event, click **Add link**, paste a Google Doc / Sheet / Slides / Drive URL, edit its title, and open it in a new tab — confirming no Google Drive OAuth prompt appears.
  3. **Slack updates.** As **Asta**, open **Settings → Slack updates**, paste a valid Slack webhook URL, choose which public updates to post, reload to confirm only the masked webhook hint is shown, and click **Send a test** (in preview, posts go safely to the outbox rather than external Slack).
  4. **Import members & past events.** As **Asta**, open **Settings → Import**, upload a CSV of members (including an invalid email or unknown role) to inspect the preview before confirming, then switch to **Past events**, upload historical events with dates and attendance, confirm, and open one under **Events → Past events**.

## Watch it
Evidence gallery: https://nucleate-app-evidence.pages.dev/

| Key | Story | Criteria | Passed | Videos |
| --- | --- | --- | --- | --- |
| NA-69 | 11.1 Use my chapter's context in Claude | 3 | 3 | [na-69](https://nucleate-app-evidence.pages.dev/na-69/) |
| NA-70 | 11.2 Act on tasks from Claude | 3 | 3 | [na-70](https://nucleate-app-evidence.pages.dev/na-70/) |
| NA-71 | 11.3 Connect Claude from the app | 2 | 2 | [na-71](https://nucleate-app-evidence.pages.dev/na-71/) |
| NA-72 | 11.4 Post chapter updates to Slack | 2 | 2 | [na-72](https://nucleate-app-evidence.pages.dev/na-72/) |
| NA-73 | 11.5 Bring in members and past events | 2 | 2 | [na-73](https://nucleate-app-evidence.pages.dev/na-73/) |
| NA-74 | 11.6 Attach files by link | 2 | 2 | [na-74](https://nucleate-app-evidence.pages.dev/na-74/) |

Each story's page has a video per criterion, 14 in all (0 `no close-up` annotations). Verified HTTP `200` on all 6 story pages and HTTP `206` byte-range seeking + clean H.264 `1280×720` decode across all 14 published MP4s.

## Checks

All on `epic/11-claude-and-integrations`. The whole-product GitHub `Checks` suite passed 100% on `bfaead6`; the final commit changes only `docs/gates/epic-11.md`, `docs/reviews/epic-11-design-review.md`, `docs/STATE.md`, and rendered `docs/tracker/board.md`.

| Check | Result |
| --- | --- |
| Types, lint | Pass locally (`pnpm typecheck`, `pnpm lint`) and on GitHub ([run `48991262154`](https://github.com/themariodiego/nucleate.app/actions/runs/48991262154/job/150704671041)). |
| Unit and worker tests | Pass locally (**135 files, 1,751 tests**) and on GitHub ([run `48991262154`](https://github.com/themariodiego/nucleate.app/actions/runs/48991262154/job/150704671041)). |
| Browser suite, desktop and phone | Pass on GitHub: full whole-repo desktop and phone suite passed **1,428 / 1,428** (job `150704671041`, 1h 18m 33s; [run `48991262154`](https://github.com/themariodiego/nucleate.app/actions/runs/48991262154/job/150704671041)). |
| Backlog, isolation, bundle budget | Pass (`pnpm check`). 72/72 stories linked, 30/30 Must Haves covered; migrations `0055_slack_updates.sql`–`0058_connector_attribution.sql` apply cleanly on an empty database (59 migrations / 62 tables, 0 drift); isolation suite passes **345 / 345** tests; app shell is **173.5 KB of 180 KB** and every lazy Epic 11 chunk is well under 60 KB (`connect-claude-screen` 2.5 KB, `consent-screen` 2.2 KB, `import-screen` 5.1 KB, `file-links-card` 6.0 KB, `settings-screen` 9.4 KB). |
| Accessibility on the epic's screens | Pass. **115 axe-core WCAG 2.0/2.1/2.2 A/AA scans** across all Epic 11 screens (`Task detail`, `Profile`, `Connect Claude`, `/authorize` consent across all 3 scope sets, `Settings`, `Import`, `Invitations`, `Playbook detail`, `Events`) at 320×568, 390×844, and 1440×900 returned **0 violations** and **0 incomplete**, with full keyboard navigation and `prefers-reduced-motion: reduce` verified. |
| Design review across the epic | Approved as a set (whole-epic pass + `/authorize` R2 + `bfaead6` delta pass), with **0 must-fix** and **0 horizontal overflows**. [Review](../reviews/epic-11-design-review.md) |
| Security review | Pass — **0 high findings** (R1 High 1 — `/authorize` consent copy & legacy `'identity'` scope escalation — fixed in `355388a` and verified closed in R2), **1 medium finding** (client-asserted `confirmed: true` without server-issued preview handle in `apps/worker/src/connector/write-tools.ts`), **3 low findings** (unescaped Slack `mrkdwn` `&`/`<`/`>` in `adapter.ts`, `tokenExchangeCallback` `accessTokenScope` property name in `connector.ts`, and 10-minute rolling-deploy `shown-to` scope binding in `consent.ts`). [Review](../reviews/epic-11-security-review.md) |
| Preview | Pass. GitHub deploy ([run `48991257989`](https://github.com/themariodiego/nucleate.app/actions/runs/48991257989)) deployed Epic 11 (`bfaead6`) to `https://demo.nucleate.app` (Version `7a359433-b0aa-4561-987d-4578d6582a3c`) and wrote its proof line: *"The demo door opened with its code: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again, and 404 for a name that is not in the demo data."* Outside verification (`e2e/na-17.spec.ts`, **16 / 16**) confirmed `/api/health`, demo door closure, CSP/headers, single app script, and `dk.nucleate.app` silence. |
| Performance against the preview | Not measured directly from this sandbox (same constraint noted in Epics 7–10); Epic 11 adds nothing to the public unauthenticated pages and lazy-loads all Epic 11 routes behind the 173.5 KB shell. |

## Decisions made without asking
Each is recorded in `docs/handoff/questions.md` (`Q141`–`Q146`) with what was built meanwhile:
- **NA-69 / NA-70, Q141 & Q145:** Expanded `/authorize` to three canonical OAuth scopes (`identity`, `chapter:read`, `tasks:write`) with fail-closed legacy grant enforcement and compact honest copy fitting both 52px buttons inside `320×568` (resolved during the security gate); placed the member-facing `Claude` status/disconnect card inside `/<chapter>/profile` (accessible to all roles without crowding `More`).
- **NA-72, Q142:** Allowlisted four public chapter Slack update toggles (`taskPublished`, `taskCompleted`, `eventPublished`, `playbookPublished`), defaulting on when first configured, with a lead-only recent delivery log on Settings and outbox delivery in local/test/preview.
- **NA-74, Q143:** Any active member who can view a task, playbook, or event may attach a link; renaming or removing is limited to the adder, chapter leads, coordinators, and (for events) the event owner; removed members' links stay intact with authorship cleared (`ON DELETE SET NULL`).
- **NA-73, Q144:** Confirming a CSV/TSV import skips marked problem rows and imports valid rows (capped at 50 member invitations / 200 past events per batch), and imported past events surface cleanly in both **Events** and **Chapter health**.
- **NA-71, Q146:** **Work on this with Claude** appears on published on-board tasks (`open`, `in progress`, `in review`, `done`), omitting unpublished drafts and declined/pending suggestions; **Connect Claude** lives at `/<chapter>/profile/claude` linked from the Profile Claude card without adding a new item to `More`.

## Known gaps
1. **Non-blocking security & design notes for follow-up:** Logged in `docs/reviews/epic-11-security-review.md` (1 medium: require a short-lived server preview handle or read-only preview tools before real chapters rely on MCP write tools; 3 low defense-in-depth items including escaping Slack `mrkdwn` `&`/`<`/`>`) and `docs/reviews/epic-11-design-review.md` (e.g., render `<Bar>` rows inside `/authorize`'s `Waiting` skeleton, preserve unsaved Slack draft input across tab blur in `settings-screen.tsx`).

## Needs you
1. **Try the preview and watch the videos, then accept [#34](https://github.com/themariodiego/nucleate.app/pull/34)** (or send back any story with a comment).
2. **Merge [#33](https://github.com/themariodiego/nucleate.app/pull/33) (`accept/epic-10`)** if not already merged so Epic 10's board statuses show Done on `main`.
3. **Review the 1 medium security finding** (`docs/reviews/epic-11-security-review.md`, M1: server-bound preview handle for MCP write tools before real-chapter rollout) and open product questions **Q141–Q146** in `docs/handoff/questions.md`.

## To accept or send back
- **Accept the epic:** merge pull request [#34](https://github.com/themariodiego/nucleate.app/pull/34) with a merge commit. GitHub then comments on the pull request with a link: press it, press **Create pull request** and, when its check is green, **Merge pull request**. That brings the board's change to `main`.
- **Send one story back:** comment `send back NA-<number>: <reason>` on pull request [#34](https://github.com/themariodiego/nucleate.app/pull/34).
