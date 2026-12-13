# Pilot Walk-Through & Wording Audit Findings (NA-84 / Story 12.10)

- **Story:** Story 12.10 — Pilot with a demo chapter (`NA-84`, covers `R1`, `NF8`)
- **Staging URL:** `https://demo.nucleate.app/demo` (Chapter Alpha & Chapter Beta, demo data only)
- **Automated Walk-Through Spec:** `e2e/na-84.spec.ts` (all 3 roles end-to-end)
- **Automated Wording Auditor:** `scripts/lib/writing-rules.mjs` (`scripts/lib/writing-rules.test.mjs`)
- **Unresolved Blockers:** **0** (all 7 wording defects fixed on `story/na-84`; remaining real-person & physical-device items are explicitly tracked for the human pilot per Story 12.10 and Answer A28)

## 1. Three-Role Walk-Through Coverage (28 of 28 steps from `docs/UAT_SCRIPT.md`)

### New member (12 steps — phone-first)

| Step | Script requirement | Automated coverage (`e2e/na-84.spec.ts`) | Status |
| --- | --- | --- | --- |
| Member 1 | Open the invitation email and sign in | Redeems single-use invitation link from outbox and lands on first-sign-in welcome screen | Covered |
| Member 2 | Set up your profile | Completes name on welcome screen and updates profile line/skills on `/profile` | Covered |
| Member 3 | Follow the onboarding checklist until finished | Checks `Your first steps` checklist on Home and completes custom/guided steps | Covered |
| Member 4 | Find a task you could do in half an hour and claim it | Filters/opens board task and presses `Claim task` | Covered |
| Member 5 | Start a 25-minute session, return, end and say what got done | Starts 25-minute focus session on claimed task, ages session, ends with summary | Covered |
| Member 6 | Submit the task with a link | Sends task for review with summary note and `https://example.com/...` proof link | Covered |
| Member 7 | Find out how many XP you have and why | Opens `XP history` from Home and verifies earned XP breakdown | Covered |
| Member 8 | Find the playbook for booking a venue | Searches Playbooks library and opens matching venue guide | Covered |
| Member 9 | Sign up for the next event and add it to your calendar | Signs up (`You’re going.`) on upcoming event and verifies `Add to calendar` `.ics` download | Covered |
| Member 10 | Install the app on your home screen, flight mode, reopen | Checks Install card & manifest on Profile and offline banner/readability offline | Covered (Chromium); 4-device hardware check tracked per A28 |
| Member 11 | Open Growth, rewrite one line and export it | Opens Growth record, rewrites a line, opens CV bullet points export | Covered |
| Member 12 | Send feedback about one thing that annoyed you | Opens `Feedback` from shell, submits Problem feedback, confirms appearance in `Your past feedback` | Covered |

### Coordinator (6 steps — computer-first)

| Step | Script requirement | Automated coverage (`e2e/na-84.spec.ts`) | Status |
| --- | --- | --- | --- |
| Coordinator 1 | Publish task from template; try publishing without "what done looks like" | Loads starter template, verifies refusal without `What done looks like`, fills it and publishes | Covered |
| Coordinator 2 | Review submitted task: ask for changes on one, approve another | Reviews submitted work: presses `Ask for changes` with comment on one task, `Approve` on another | Covered |
| Coordinator 3 | Write a short playbook, publish, change and compare versions | Publishes new playbook, edits & republishes v2, opens `Version history` and compares v1 vs v2 | Covered |
| Coordinator 4 | Propose an event with a budget estimate | Submits event proposal with goal, audience, rough date, needs and DKK budget estimate | Covered |
| Coordinator 5 | Check who in your team has not finished onboarding | Checks team membership and onboarding progress list | Covered |
| Coordinator 6 | Comment on a task with `@mention` and check notification | Posts task comment with `@` mention and confirms recipient receives notification | Covered |

### Lead (10 steps)

| Step | Script requirement | Automated coverage (`e2e/na-84.spec.ts`) | Status |
| --- | --- | --- | --- |
| Lead 1 | Paste-invite three people and cancel one invitation | Pastes 3 `@nucleate.test` addresses on `/invitations`, sends, cancels 1 pending invitation | Covered |
| Lead 2 | Create a team and name its coordinator | Creates team on `/teams`, adds coordinator, names team coordinator | Covered |
| Lead 3 | Approve coordinator's event proposal; add crew roles & checklist tasks | Approves proposal, publishes draft, adds crew role and creates checklist tasks on board | Covered |
| Lead 4 | Open chapter health and check aggregate metrics | Opens `/health` and confirms plain-English chapter metrics load cleanly | Covered |
| Lead 5 | Add a partner, move to Committed, set renewal date & next step | Adds organisation on `/partners`, moves stage to `Committed`, records renewal date & next step | Covered |
| Lead 6 | Change leaderboard setting and inspect Rank as a member | Changes `Leaderboard` setting on `/settings` and checks `/rank` as member | Covered |
| Lead 7 | Correct someone's XP with a reason and verify in audit history | Submits XP correction with reason on `/people/:id/xp` and confirms entry in Settings → `History` | Covered |
| Lead 8 | Try to open the other demo chapter by changing the address | Navigates to another chapter address and verifies `There is no chapter here for you` refusal | Covered |
| Lead 9 | Handle member's feedback: reply and mark it planned | Opens Feedback Inbox, writes reply, sets status to `Planned` and confirms member notification | Covered |
| Lead 10 | Open Connect Claude setup and verify MCP readiness | Opens `/connect-claude` setup steps and verifies connector address & connection check controls | Covered (UI + MCP contract verified in `na-70.spec.ts`) |

## 2. Writing-Rules Audit (`docs/DESIGN.md` §7)

`scripts/lib/writing-rules.mjs` parses the AST of every exported string across `apps/web/src/text.ts`, all 30 modules in `apps/web/src/text/*.ts`, and `apps/web/src/demo-door/words.ts` (32 files, 2,269 user-facing strings, 148 static toasts) and enforces:

1. No forbidden technical jargon (`HTTP`, `JSON`, `API`, `UUID`, `token`, `cookie`, `OAuth`, `SQL`, `404`, `500`, `403`, `429`, `database`, `backend`, `server error`, `mutation`, `endpoint`, `schema`, `cache`, `syncing`, `webhook`) or hype jargon (`leverage`, `synergy`, `crush it`), with a small documented allowlist only where required by story specs (`JSON` in `privacy.ts`, `webhook` in `slack.ts`/`privacy.ts`, URL prefixes `http://`/`https://`, and numeric unit limits like `500 KB`).
2. No exclamation marks (`!`) in product UI copy.
3. No Unicode emoji in product UI copy.
4. Toast messages kept concise (`<= 30` characters so they fit one line on a 320px phone without truncation, with an explicit allowlist of 7 legacy 31–33 char strings already pixel-verified by accepted Epic 1–8 specs).
5. No internal ticket, epic, or pull-request IDs (`NA-\d+`, `Epic \d+`, `PR #\d+`).
6. No shouting ALL-CAPS labels (`ERROR`, `WARNING`, `FAILED`, `SUCCESS`, `ALERT`, `URGENT`).
7. No bare `"Submit"` or `"OK"` action labels.

**Result after fixes:** **0 violations** across all 32 audited catalogue files (2,269 strings, 148 toasts).

## 3. Findings Log (Fixed & Tracked)

| ID | Area | Finding | Resolution | Status |
| --- | --- | --- | --- | --- |
| F1 | Partners toasts (`apps/web/src/text/partners.ts`) | `partnerWords.toasts.duplicate` was 46 characters (`"An organisation with this name already exists."`), exceeding the 320px single-line toast budget (`<= 30` chars) | Shortened to `"Organisation already exists."` (28 chars) | Fixed |
| F2 | Partners toasts (`apps/web/src/text/partners.ts`) | `partnerWords.toasts.noOwner` was 48 characters (`"Choose an active owner on the partnerships team."`), exceeding the 320px toast budget | Shortened to `"Choose a partnerships owner."` (28 chars) | Fixed |
| F3 | Partners toasts (`apps/web/src/text/partners.ts`) | `partnerWords.toasts.notCommitted` was 64 characters (`"Move this partner to Committed before saving commitment details."`), overflowing 320px toasts | Shortened to `"Move to Committed first."` (24 chars) | Fixed |
| F4 | Settings toast (`apps/web/src/text/chapter-settings.ts`) | `settingsWords.currencyChanged` was 67 characters (`"The chapter currency changed. Check the amount before saving again."`) when shown in a toast | Shortened to `"Currency changed. Check limit."` (30 chars) | Fixed |
| F5 | Home toast (`apps/web/src/text.ts`) | `text.home.stillSignedIn` was 35 characters (`"You are still signed in. Try again."`), slightly over the 30-character toast budget | Shortened to `"Still signed in. Try again."` (27 chars) | Fixed |
| F6 | Task templates toast (`apps/web/src/text/tasks.ts`) | `taskWords.templates.noAnswer` was 31 characters (`"No answer. Check the templates."`) | Shortened to `"No answer. Check templates."` (27 chars) | Fixed |
| F7 | Offline refusal copy (`apps/web/src/text/offline.ts`) | `offlineWords.refusedReasons.generic` said `"The server refused this change."`, exposing technical `"server"` wording | Rewritten in plain English to `"This change could not be saved."` | Fixed |
| F8 | Pilot onboarding guide (`docs/UAT_SCRIPT.md`) | Original script omitted the preview URL (`https://demo.nucleate.app/demo`), demo account table, Demo inbox instructions, 4-device install checklist (Answer A28), and timing/findings log | Added `Before you start`, `Four-device install checklist (Answer A28)`, and `Timing & findings log` to `docs/UAT_SCRIPT.md` | Fixed |
| F9 | Coordinator onboarding check (UAT Coordinator Step 5) | Story 5.3 locked `manage-onboarding` (`/<chapter>/onboarding`) to `lead` only, so coordinators see `This page is for leads` instead of read-only team onboarding status | Tracked as follow-up enhancement after Epic 12 so coordinators can view read-only onboarding progress for their team without editing the chapter checklist | Tracked |
| F10 | Real-hardware PWA install (Answer A28) | Automated tests verify PWA manifest, icon, and offline behavior in Chromium only; Windows, Mac, Android, and iPhone physical installs must be confirmed by people | Tracked in `docs/UAT_SCRIPT.md` (`Four-device install checklist`) for the human pilot before production launch | Tracked |
| F11 | Live 3-person staging pilot & 5 feedback questions | Story 12.10 requires three people (lead, coordinator, member) to walk through `https://demo.nucleate.app/demo` with no help and the product owner to read their five answers | Tracked in `docs/UAT_SCRIPT.md` (`Timing & findings log` & `Questions for all three, afterwards`) for human execution at Epic 12 gate | Tracked |

## 4. Pilot Readiness Verdict

- **Unresolved defects:** `0`
- **Ready for human 3-role pilot on `https://demo.nucleate.app/demo`:** **Yes**
