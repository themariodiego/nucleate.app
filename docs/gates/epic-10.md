# Epic 10: Leading the chapter

**Status:** waiting for acceptance · **Date:** 12 December 2026 · **Pull request:** [#31](https://github.com/themariodiego/nucleate.app/pull/31)

Every check is green. All five stories (`NA-64` to `NA-68`) reached **In Acceptance** with fresh-eyes code review, fresh-eyes design review, and human-paced QA video verification (19 of 19 criteria passed at 390px phone width, 0 `no close-up` annotations, all 19 published to the evidence gallery). Both the whole-epic security review (0 high findings) and the whole-epic design pass (0 must-fix, including post-gate delta verification of the top utility bar `Feedback` link) passed, GitHub's whole-product `Checks` suite passed all **1,404** desktop and phone browser tests, and GitHub deployed Epic 10 to the live preview with its demo-door sign-in proof.

## Story checklist
- [x] `NA-64` — Story 10.1: Send feedback about the app (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-64/)
- [x] `NA-65` — Story 10.2: Handle feedback (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-65/)
- [x] `NA-66` — Story 10.3: See chapter health (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-66/)
- [x] `NA-67` — Story 10.4: Track partners and sponsors (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-67/)
- [x] `NA-68` — Story 10.5: Keep promises to partners (`In Acceptance`) · [videos](https://nucleate-app-evidence.pages.dev/na-68/)

## What you can do now
- **Every chapter member:**
  - Open **Feedback** from the quiet top-bar link on every standard chapter screen, pick **Problem**, **Idea**, or **Praise**, write a note, optionally agree to share your name if escalated to the app's maintainers, and see the page path and app version attached automatically alongside your own past feedback, current status, and lead replies.
- **Chapter leads:**
  - Open **Feedback** → **Inbox** to triage chapter feedback newest first, update status (`New`, `Planned`, `Done`, `Not now`) with a reply (notifying the sender whenever status changes), and pass any item to the app's maintainers in one click — automatically omitting the sender's name, email, and member ID unless they opted in.
  - Open **More → Chapter health** to see active members in the last 14 days, tasks opened and done per week (last 4 chapter weeks), time from Open to claimed, time in review, onboarding completion, and event sign-ups against attendance — with plain-English definitions under each number, one-click **Export CSV**, zero individual rankings, and zero focus time.
- **Chapter leads & Partnerships team members:**
  - Open **More → Partners** (strictly `404` for members outside leads and the Partnerships team) to manage sponsors and partners through **Lead**, **Contacted**, **In conversation**, **Proposal**, **Committed**, and **Lost**, import organisations and contacts from CSV/TSV with a full preview before saving, record contact provenance, flag 24-month inactive contacts for review, and delete any personal contact completely.
  - Track committed partner **tier**, **support** (money in chapter currency, in kind, or both), **what we promised**, and **renewal date**; set a **next step with date** (overdue next steps sort first and notify the owner); receive a **60-day renewal reminder**; and keep a chronological **contact log** decoupled from GDPR-deletable personal contacts.

## Try it
- **Preview:** https://demo.nucleate.app/demo. Type the preview's code, then choose a demo person. It holds Epic 10 (`78bf942`, deploy run [`48930078365`](https://github.com/themariodiego/nucleate.app/actions/runs/48930078365)).
- **Sign in as:** **Asta Example** (lead of Alpha) and **Alma Example** or **Nora Example** (members of Alpha). Use a second browser or a private window to check member notifications and non-partnerships refusal.
- **Four things to try first:**
  1. **Send & triage feedback.** As Alma, click **Feedback** from **Board** (note the attached page and app version) and submit an idea without ticking the name-sharing box. Sign in as **Asta**, open **Feedback → Inbox**, mark it **Planned** with a reply, and click **Pass to maintainers**. Confirm Alma gets an unread notification and sees the reply, while the maintainer handoff in the demo inbox omits Alma's name.
  2. **Chapter health.** As **Asta**, open **More → Chapter health**, read the "how it is counted" notes under each metric, and press **Export CSV**. Confirm no rankings and no focus time appear, and confirm Alma cannot open `/alpha/health`.
  3. **Partner pipeline & CSV import.** As **Asta**, open **More → Partners**, add an organisation with a contact and provenance, move it to **Committed**, try **Import spreadsheet** to inspect the preview before saving, and delete a contact completely. Confirm Alma (outside the Partnerships team) cannot open `/alpha/partners`.
  4. **Commitments, overdue next steps & contact log.** On a **Committed** partner, record tier, money + in-kind support, promises, a renewal date within 60 days, an overdue next step, and two dated contact log entries. Confirm the overdue partner sorts first on **Partners** and triggers notifications for its owner.

## Watch it
Evidence gallery: https://nucleate-app-evidence.pages.dev/

| Key | Story | Criteria | Passed | Videos |
| --- | --- | --- | --- | --- |
| NA-64 | 10.1 Send feedback about the app | 3 | 3 | [na-64](https://nucleate-app-evidence.pages.dev/na-64/) |
| NA-65 | 10.2 Handle feedback | 3 | 3 | [na-65](https://nucleate-app-evidence.pages.dev/na-65/) |
| NA-66 | 10.3 See chapter health | 4 | 4 | [na-66](https://nucleate-app-evidence.pages.dev/na-66/) |
| NA-67 | 10.4 Track partners and sponsors | 5 | 5 | [na-67](https://nucleate-app-evidence.pages.dev/na-67/) |
| NA-68 | 10.5 Keep promises to partners | 4 | 4 | [na-68](https://nucleate-app-evidence.pages.dev/na-68/) |

Each story's page has a video per criterion, 19 in all (0 `no close-up` annotations). Verified HTTP `200` on every story page, HTTP `206` byte-range seeking and clean H.264 `1280×720` decode on every story's `ac1.mp4` (`48.6s`, `32.7s`, `78.9s`, `36.9s`, and `33.7s`).

## Checks

All on `epic/10-leading-the-chapter`. The whole-product GitHub `Checks` suite passed 100% on `78bf942`; the final commit changes only `docs/gates/epic-10.md` and `docs/STATE.md`.

| Check | Result |
| --- | --- |
| Types, lint | Pass locally (`pnpm typecheck`, `pnpm lint`) and on GitHub ([run `48930083329`](https://github.com/themariodiego/nucleate.app/actions/runs/48930083329/job/150489931146)). |
| Unit and worker tests | Pass locally (**126 files, 1,601 tests**) and on GitHub ([run `48930083329`](https://github.com/themariodiego/nucleate.app/actions/runs/48930083329/job/150489931146)). |
| Browser suite, desktop and phone | Pass on GitHub: full whole-repo desktop and phone suite passed **1,404 / 1,404** in 53.3m (total job 58m 13s; [run `48930083329`](https://github.com/themariodiego/nucleate.app/actions/runs/48930083329/job/150489931146)). |
| Backlog, isolation, bundle budget | Pass (`pnpm check`). 72/72 stories linked, 30/30 Must Haves covered (49 Done, 5 In Acceptance, 18 New); migrations `0051_feedback.sql`–`0054_partner_promises.sql` apply cleanly on an empty database (55 migrations / 58 tables, 0 drift); isolation suite passes **303/303** tests; app shell is **172.6 KB of 180 KB** and every lazy Epic 10 chunk is well under 60 KB (`feedback-screen` 6.4 KB, `health-screen` 3.7 KB, `partners-screen` 7.5 KB, `partner-detail-screen` 7.0 KB, `partners-api` 4.8 KB, `home-page` 5.2 KB). |
| Accessibility on the epic's screens | Pass. axe WCAG 2.0/2.1/2.2 A/AA checks passed with 0 violations across all Epic 10 screens (`Feedback` member & lead inbox, `Chapter health`, `Partners`, `Partner detail`, modal sheets, notifications, and top-bar `Feedback` link) at 320×568, 390×844, and 1440×900, plus full keyboard Tab/Escape/focus-handoff and `prefers-reduced-motion: reduce` checks. |
| Design review across the epic | Approved as a set (plus post-gate `5c73693` delta verification of the top-bar `Feedback` link), with 0 must-fix. [Review](../reviews/epic-10-design-review.md) |
| Security review | Pass — **0 high findings**, 1 medium finding (non-atomic DO-to-D1 maintainer feedback handoff in `apps/worker/src/api/feedback.ts:75-114` / `app-feedback.ts:227-244` can drop a handoff on transient D1 failure), 5 low findings (`partners-csv.ts` prototype lookup, `partners-api.ts` `encodeURIComponent`, `?from=` backslash/chapter-prefix tightening, `healthCsvCell` whitespace-padded formula prefix, `feedback_notifications` 90-day purge). Cross-chapter isolation, partner GDPR deletion/decoupling, feedback anonymity, health privacy, and CSV bounds verified clean. [Review](../reviews/epic-10-security-review.md) |
| Preview | Pass. GitHub deploy ([run `48930078365`](https://github.com/themariodiego/nucleate.app/actions/runs/48930078365), 45s) deployed Epic 10 (`78bf942`) to `https://demo.nucleate.app` and wrote its proof line: *"The demo door opened with its code: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again, and 404 for a name that is not in the demo data."* Outside verification (`e2e/na-17.spec.ts`, 16/16) confirmed `/api/health`, demo door closure, CSP/headers, and single app script. |
| Performance against the preview | Not measured directly from this sandbox (same constraint noted in Epics 7–9); Epic 10 adds nothing to the public unauthenticated pages and lazy-loads all Epic 10 routes behind the 172.6 KB shell. |

## Decisions made without asking
Each is recorded in `docs/handoff/questions.md` (`Q135`–`Q140`) with what was built meanwhile:
- **NA-64, Q135:** Feedback includes an unchecked-by-default opt-in checkbox ("Share my name if a lead passes this to the app’s maintainers") so NA-65 never shares identity without prior consent; the distraction-free active focus session screen (`alone` shell mode) stays free of the top-bar Feedback link.
- **NA-66, Q136:** Chapter health shows the 4 most recent chapter weeks (current + 3 prior) in both the screen and CSV export, and counts 14-day active members from public chapter actions only (never focus sessions).
- **NA-67, Q137:** Partner access matches active chapter leads and active members of a team named `Partnerships` (case-insensitive); contacts without `last_contacted_at` age from `created_at` and surface a 24-month review flag for manual deletion rather than auto-deleting.
- **NA-65, Q138:** Local and preview maintainer handoffs write to the directory outbox (`maintainers@nucleate.test`) without external network calls (rule 6) and stay idempotent (one handoff per item); production destination (maintainer email or issue webhook) is isolated to `POST /api/c/:chapter/feedback/:id/pass`.
- **NA-68, Q139–Q140:** Committed partner tier is free text; support supports `money` (stored in minor units with chapter currency), `in_kind`, or `both`; commitment fields are preserved if stage moves away from `committed` while renewal reminders pause; overdue checks exclude `lost` partners, deduplicate reminders per `(partner, owner, kind, targetDate)` in chapter timezone (suppressing reminders if access is revoked), and keep `partner_contact_logs` independent of GDPR-deletable `partner_contacts`.

## Known gaps
1. **Non-blocking security & design notes for follow-up:** Logged in `docs/reviews/epic-10-security-review.md` (1 medium: make maintainer handoff DO-to-D1 delivery atomic/alarm-retried when wiring production delivery; 5 low defense-in-depth items) and `docs/reviews/epic-10-design-review.md` (e.g., align the top utility bar wrapper to `${width}` on wider Board/Partners screens, reserve `--red-ink` for overdue/errors rather than upcoming 60-day renewals, use auto-growing `TextArea` for Next step).

## Needs you
1. **Try the preview and watch the videos, then accept [#31](https://github.com/themariodiego/nucleate.app/pull/31)** (or send back any story with a comment).
2. **Review the 1 medium security finding** (`docs/reviews/epic-10-security-review.md`, M1: DO-to-D1 maintainer handoff atomicity before production maintainer email is wired) and open product questions **Q135–Q140** in `docs/handoff/questions.md`.

## To accept or send back
- **Accept the epic:** merge pull request [#31](https://github.com/themariodiego/nucleate.app/pull/31) with a merge commit. GitHub then comments on the pull request with a link: press it, press **Create pull request** and, when its check is green, **Merge pull request**. That brings the board's change to `main`.
- **Send one story back:** comment `send back NA-<number>: <reason>` on pull request [#31](https://github.com/themariodiego/nucleate.app/pull/31).
