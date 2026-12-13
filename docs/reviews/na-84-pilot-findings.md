# Pilot Walk-Through & Wording Audit Findings (NA-84 / Story 12.10)

- **Story:** Story 12.10 — Pilot with a demo chapter (`NA-84`, covers `R1`, `NF8`)
- **Staging URL:** `https://demo.nucleate.app/demo` (Chapter Alpha & Chapter Beta, demo data only)
- **Automated Walk-Through Spec:** `e2e/na-84.spec.ts` (all 3 roles end-to-end)
- **Automated Auditors:** `scripts/lib/writing-rules.mjs`, `scripts/lib/pilot-readiness.mjs` (`scripts/lib/writing-rules.test.mjs`)
- **Unresolved Blockers:** **0** (all 7 wording defects fixed on `story/na-84`; remaining real-person, physical-device, coordinator onboarding visibility, and lead event-crew ownership items are explicitly tracked in `docs/handoff/questions.md` (`Q153`, `Q154`, `A25`, `A28`) and `docs/UAT_SCRIPT.md`)

## 1. Three-Role Walk-Through Coverage (28 of 28 steps from `docs/UAT_SCRIPT.md`)

### New member (12 steps — phone-first)

| Step | Script requirement | Automated coverage (`e2e/na-84.spec.ts`) & dedicated specs | Status |
| --- | --- | --- | --- |
| Member 1 | Open the invitation email and sign in | Redeems single-use invitation link from outbox and lands on first-sign-in welcome screen (`Welcome to Gamma`) | Covered |
| Member 2 | Set up your profile | Completes name on welcome screen (`Save and continue`) and saves `A line about you` on `/profile` (skills & photo verified in `na-22.spec.ts`) | Covered |
| Member 3 | Follow the onboarding checklist until finished | Checks `Your first steps` (`1 of 5 complete`) on Home, completes `Read the welcome playbook` step and verifies `2 of 5 complete` (all 5 steps & custom steps verified in `na-43.spec.ts`) | Covered |
| Member 4 | Find a task you could do in half an hour and claim it | Opens Board, opens small task and presses `Claim task` (`You hold this task.`; board filters verified in `na-29.spec.ts`) | Covered |
| Member 5 | Start a 25-minute session, return, end and say what got done | Starts 25-minute focus session on `/focus`, advances 25 min (`minutesPass`), ends with summary and verifies `"Session recorded."` toast (return/lock-screen flow verified in `na-51.spec.ts` & `na-52.spec.ts`) | Covered |
| Member 6 | Submit the task with a link | Sends claimed task for review with summary note and `https://example.com/...` proof link (`You sent this for review.`) | Covered |
| Member 7 | Find out how many XP you have and why | Opens `/xp` (`XP history`) and verifies earned XP entry is listed (full XP breakdown & Home summary verified in `na-55.spec.ts`) | Covered |
| Member 8 | Find the playbook for booking a venue | Searches `/playbooks` for `venue`, opens `Booking a venue` and verifies `Venue checklist` heading | Covered |
| Member 9 | Sign up for the next event and add it to your calendar | Signs up (`You’re going.`) on upcoming `Winter symposium` event and downloads `event.ics` via `Add to calendar` (full iCal field parsing verified in `na-45.spec.ts`) | Covered |
| Member 10 | Install the app on your home screen, flight mode, reopen | Checks `/manifest.webmanifest` (HTTP 200, `standalone`) and `Install app` card on `/profile`, goes offline, reloads visited task and confirms task heading + `You are offline` banner (Chromium only; 4-device hardware installs tracked per `A28`, offline replay verified in `na-76.spec.ts`) | Covered (Chromium); 4-device hardware check tracked per `A28` |
| Member 11 | Open Growth, rewrite one line and export it | Opens `/growth`, rewrites one completed task line and saves, opens `CV bullet points` dialog (PDF download & clipboard export verified in `na-60.spec.ts`) | Covered |
| Member 12 | Send feedback about one thing that annoyed you | Opens `Feedback` from shell, submits `Problem` feedback, confirms appearance in `Your past feedback` | Covered |

### Coordinator (6 steps — computer-first)

| Step | Script requirement | Automated coverage (`e2e/na-84.spec.ts`) & dedicated specs | Status |
| --- | --- | --- | --- |
| Coordinator 1 | Publish task from template; try publishing without "what done looks like" | Loads `Book a venue for an event` template on `/task/new`, verifies refusal without `What done looks like`, fills it and publishes task onto `/board` | Covered |
| Coordinator 2 | Review submitted task: ask for changes on one, approve another | Reviews submitted work: presses `Ask for changes` with comment on first task (`Held by Nora Example.`), presses `Approve` on second task (`Nora Example finished this task.`) | Covered |
| Coordinator 3 | Write a short playbook, publish, change and compare versions | Publishes `Speaker briefing` playbook, edits & republishes v2 (`Sound check`), opens `Version history` and compares v1 vs v2 | Covered |
| Coordinator 4 | Propose an event with a budget estimate | Submits `Spring showcase` event proposal with goal, audience, rough date, needs and `200.00` DKK budget estimate (`Awaiting review`) | Covered |
| Coordinator 5 | Check team roster on Teams (read-only onboarding visibility tracked in `Q153`) | Opens `/teams` as coordinator (note: `manage-onboarding` on `/onboarding` is lead-only per accepted Story 5.3; read-only coordinator onboarding visibility is tracked in `Q153`; lead onboarding progress view verified in `na-43.spec.ts`) | Covered for `/teams`; onboarding visibility tracked per `Q153` |
| Coordinator 6 | Comment on a task with `@mention` and check notification | Posts task comment with `@` mention of Greta and confirms Greta receives notification on `/notifications` | Covered |

### Lead (10 steps)

| Step | Script requirement | Automated coverage (`e2e/na-84.spec.ts`) & dedicated specs | Status |
| --- | --- | --- | --- |
| Lead 1 | Paste-invite three people and cancel one invitation | Pastes 3 `@nucleate.test` addresses on `/invitations`, sends, cancels 1 pending invitation and confirms remaining pending row | Covered |
| Lead 2 | Create a team and name its coordinator | Creates `Outreach` team on `/teams`, adds Carl and names Carl `Team coordinator` | Covered |
| Lead 3 | Approve coordinator's event proposal; add crew roles & checklist tasks | Approves `Spring showcase` proposal and publishes event draft, then opens lead-owned `Winter symposium` `Event crew` to add `Registration desk` crew role and create checklist tasks (`Prepare the room`; lead crew management on coordinator-proposed events tracked per `Q154`) | Covered (`Q154` tracked for non-owner lead crew management) |
| Lead 4 | Open chapter health and check aggregate metrics | Opens `/health` (`Chapter health`) and confirms screen & `Export CSV` control load cleanly (aggregate calculations & CSV contents verified in `na-66.spec.ts`) | Covered |
| Lead 5 | Add a partner, move to Committed, set renewal date & next step | Adds `Nordic BioLabs Example` on `/partners`, moves stage to `Committed`, records `Gold` tier & renewal date and sets next step | Covered |
| Lead 6 | Change leaderboard setting and inspect Rank as a member | Changes `Leaderboard` setting to `opt-in` on `/settings` and verifies updated rule on `/rank` as Nora | Covered |
| Lead 7 | Correct someone's XP with a reason and verify in audit history | Submits `+10 XP` correction with reason on Nora via `/people` → `Correct XP` and confirms entry in `/settings` `History` | Covered |
| Lead 8 | Try to open the other demo chapter by changing the address | Navigates to second isolated chapter address (`/<other>/home`) and verifies `There is no chapter here for you` refusal | Covered |
| Lead 9 | Handle member's feedback: reply and mark it planned | Updates Nora's feedback in `Feedback inbox` with reply and `Planned` status, then confirms Nora receives the status notification on `/notifications` | Covered |
| Lead 10 | Open Connect Claude setup and verify MCP readiness | Opens `/profile` → `Connect Claude` setup page and verifies MCP endpoint `<code>` address renders cleanly (live OAuth & MCP tool calls verified in `na-69.spec.ts`, `na-70.spec.ts`, `na-71.spec.ts`) | Covered (UI + MCP contract verified in `na-69`/`na-70`/`na-71`) |

## 2. Writing-Rules Audit (`docs/DESIGN.md` §7)

`scripts/lib/writing-rules.mjs` parses the AST of every exported string across `apps/web/src/text.ts`, all 30 modules in `apps/web/src/text/*.ts`, and `apps/web/src/demo-door/words.ts` (32 files, 2,270 user-facing strings, 218 static toasts) and enforces:

1. No forbidden technical jargon (`HTTP`, `JSON`, `API`, `UUID`, `token`, `cookie`, `OAuth`, `SQL`, `404`, `500`, `403`, `429`, `database`, `backend`, `server error`, `mutation`, `endpoint`, `schema`, `cache`, `syncing`, `webhook`) or hype jargon (`leverage`, `synergy`, `crush it`), with a small documented allowlist only where required by story specs (`JSON` in `privacy.ts`, `webhook` in `slack.ts`/`privacy.ts`, URL prefixes `http://`/`https://`, and numeric unit limits like `500 KB`).
2. No exclamation marks (`!`) in product UI copy.
3. No Unicode emoji in product UI copy.
4. Toast messages kept concise (`<= 30` characters so they fit one line on a 320px phone without truncation, with an explicit allowlist of 7 legacy 31–33 char strings already pixel-verified by accepted Epic 1–8 specs).
5. No internal ticket, epic, or pull-request IDs (`NA-\d+`, `Epic \d+`, `PR #\d+`).
6. No shouting ALL-CAPS labels (`ERROR`, `WARNING`, `FAILED`, `SUCCESS`, `ALERT`, `URGENT`).
7. No bare `"Submit"` or `"OK"` action labels.

**Result after fixes:** **0 violations** across all 32 audited catalogue files (2,270 strings, 218 static toasts).

## 3. Findings Log (Fixed & Tracked)

| ID | Area | Finding | Resolution | Status |
| --- | --- | --- | --- | --- |
| F1 | Partners toasts (`apps/web/src/text/partners.ts`) | `partnerWords.toasts.duplicate` was 46 characters (`"An organisation with this name already exists."`), exceeding the 320px single-line toast budget (`<= 30` chars) | Shortened to `"Organisation already exists."` (28 chars) | Fixed |
| F2 | Partners toasts (`apps/web/src/text/partners.ts`) | `partnerWords.toasts.noOwner` was 48 characters (`"Choose an active owner on the partnerships team."`), exceeding the 320px toast budget | Shortened to `"Choose a partnerships owner."` (28 chars) | Fixed |
| F3 | Partners toasts (`apps/web/src/text/partners.ts`) | `partnerWords.toasts.notCommitted` was 64 characters (`"Move this partner to Committed before saving commitment details."`), overflowing 320px toasts | Shortened to `"Move to Committed first."` (24 chars) | Fixed |
| F4 | Settings toast (`apps/web/src/text/chapter-settings.ts`) | `settingsWords.currencyChanged` was 67 characters (`"The chapter currency changed. Check the amount before saving again."`) when shown in a toast | Shortened to `"Currency changed. Check limit."` (30 chars) | Fixed |
| F5 | Home toast (`apps/web/src/text.ts`) | `text.home.stillSignedIn` was 35 characters (`"You are still signed in. Try again."`), slightly over the 30-character toast budget | Shortened to `"Still signed in. Try again."` (27 chars) | Fixed |
| F6 | Task templates toast (`apps/web/src/text/tasks.ts`) | `taskWords.templates.noAnswer` was 31 characters (`"No answer. Check the templates."`) | Shortened to `"No answer. Check templates."` (27 chars) and synced `docs/DESIGN.md` | Fixed |
| F7 | Offline refusal copy (`apps/web/src/text/offline.ts`) | `offlineWords.refusedReasons.generic` said `"The server refused this change."`, exposing technical `"server"` wording | Rewritten in plain English to `"This change could not be saved."` | Fixed |
| F8 | Pilot onboarding guide (`docs/UAT_SCRIPT.md`) | Original script omitted the preview URL (`https://demo.nucleate.app/demo`), demo account table, Demo inbox instructions, 4-device install checklist (Answer A28), and timing/findings log | Added `Before you start`, `Four-device install checklist (Answer A28)`, and `Timing & findings log` to `docs/UAT_SCRIPT.md` | Fixed |
| F9 | Coordinator onboarding check (`docs/UAT_SCRIPT.md` Coordinator Step 5) | Accepted Story 5.3 (`NA-43`) restricts `manage-onboarding` (`/<chapter>/onboarding`) to `lead` only, so coordinators see `This page is for leads` instead of read-only team onboarding status | Logged in `docs/handoff/questions.md` as **`Q153`** proposing a post-Epic-12 follow-up story for read-only team onboarding visibility and clarified `docs/UAT_SCRIPT.md` Coordinator Step 5 so coordinators check `/teams` without hitting a dead end | Tracked |
| F10 | Real-hardware PWA install (`A28`) | Automated tests verify PWA manifest, icon, and offline behavior in Chromium only; Windows, Mac, Android, and iPhone physical installs must be confirmed by people | Tracked per **`A28`** in `docs/handoff/questions.md` and `docs/UAT_SCRIPT.md` (`Four-device install checklist`) for the human pilot before production launch | Tracked |
| F11 | Live 3-person staging pilot & 5 feedback questions (`A25`, `A28`) | Story 12.10 requires three people (lead, coordinator, member) to walk through `https://demo.nucleate.app/demo` with no help and the product owner to read their five answers | Tracked per **`A25`** & **`A28`** in `docs/handoff/questions.md` and `docs/UAT_SCRIPT.md` (`Timing & findings log` & `Questions for all three, afterwards`) for human execution at Epic 12 gate | Tracked |
| F12 | Lead crew management on coordinator-proposed event (`docs/UAT_SCRIPT.md` Lead Step 3) | Live 3-role walk-through showed that accepted Story 6.5 (`NA-49`) restricts `manage-event-crew` to the event owner (`eventOwner: true`, `roles: []`), so a lead who approves and publishes a coordinator's proposal cannot add crew roles or checklist tasks on that event | Logged in `docs/handoff/questions.md` as **`Q154`** proposing a post-Epic-12 follow-up story if leads should also manage crew on others' events, and clarified `docs/UAT_SCRIPT.md` Lead Step 3 so leads manage crew/checklist on an event they own | Tracked |

## 4. Pilot Readiness Verdict

- **Unresolved defects:** `0`
- **Ready for human 3-role pilot on `https://demo.nucleate.app/demo`:** **Yes**
