# Epic 10 (`Leading the chapter`) Security & Privacy Review

- **Diff reviewed:** `git diff origin/main...epic/10-leading-the-chapter` (`161a7db`)
- **Date:** 2026-12-12
- **Gate verdict:** **PASS** (**0 High**, **1 Medium**, **5 Low**)

---

## High

None found.

---

## Medium

1. **Non-atomic DO-to-D1 maintainer feedback handoff can permanently drop escalated feedback**
   - **Location:** `apps/worker/src/api/feedback.ts:75-114`, `apps/worker/src/chapter/app-feedback.ts:227-244`
   - **Impact:** `passFeedbackToMaintainers` commits `passedToMaintainersAt = now` inside the chapter DO transaction and returns `handoff: null` on subsequent calls, while the Worker writes the `maintainer-feedback` row to D1 `outbox` afterward outside the DO transaction. If the D1 write fails transiently or the Worker terminates between the DO RPC and D1 insert, a retry sees `passedToMaintainersAt !== null`, receives HTTP `200` with `handoff: null`, and silently never delivers the message to maintainers while displaying it as "Passed to maintainers."
   - **Fix direction (before production maintainer delivery, Q138):** Persist a pending maintainer-handoff record inside the DO transaction and deliver via an alarm-driven queue (matching `mailQueue`) or track delivery completion separately from `passedToMaintainersAt` so retries re-attempt the idempotent D1 insert until acknowledged.

---

## Low

1. **Prototype property lookup in CSV parser (`stageAliases` / `headerAliases`)** (`packages/shared/src/partners-csv.ts:65-114,232,313`): Plain objects indexed with untrusted CSV text (`__proto__`, `constructor`) resolve inherited prototype properties in preview and fail at the server edge (`400`) or default stage to `lead`. Switch both lookup tables to `Map` or `Object.create(null)` / `Object.hasOwn`.
2. **Unencoded path parameters in `partnersApi` client requests** (`apps/web/src/partners/partners-api.ts:27,38,44,54,69`): Wrap `id` and `contactId` in `encodeURIComponent(...)` (matching `feedbackApi`).
3. **Defense-in-depth on `?from=` / `feedbackPageSchema`** (`packages/shared/src/feedback.ts:22-34`, `apps/web/src/feedback/feedback-screen.tsx:341-342`): Reject backslashes (`!value.includes('\\')`) in `feedbackPageSchema` and require `?from=` to start with `/${chapter.slug}` (not exploitable today because `page` renders strictly as plain text, never as an `href`).
4. **`healthCsvCell` whitespace-padded formula prefixes** (`packages/shared/src/health.ts:93-97`): Match `hasFormulaPrefix` by also neutralizing `raw.trimStart()` prefixes (all current `/health/export` fields are pre-trimmed).
5. **`feedback_notifications` 90-day retention purge** (`apps/worker/src/chapter/app-feedback.ts:255-316`): Add the same 90-day read cutoff and alarm expiration purge used in `partner-reminders.ts` (or include alongside older task `notifications` in Epic 12's retention pass).

---

## Verified Safe

- **Cross-chapter isolation & chapter store doors:** All 15 new routes (`feedback`, `health`, `partners`) mount under `chapter` (`apps/worker/src/api/api.ts:134,146,150`) behind `signedIn`, `inChapter`, and global `fromOwnPage` CSRF checks; open stores solely via `chapterStore(c.env, c.var.chapter)`; covered in `apps/worker/src/isolation.test.ts:815-829`. Zero changes to `doors.ts`, `connector/`, or `storeWithoutMembership`. Every `ChapterStore` method verifies active membership and enforces `X-Expected-Member` (`412`).
- **Authorization & revocation:** Feedback member routes scope strictly to `actor.id`; lead inbox/handle/pass enforce `handle-feedback` (`403`); health JSON & CSV enforce `see-chapter-health` (`403`); partners enforce lead or active `Partnerships` team (`404` before any partner query). Member removal cascades/nulls `feedback`, `feedback_notifications`, `partner_reminders`, `partner_requests`, `feedback.repliedBy`, and `partners.ownerId`. Lead demotion or `Partnerships` team removal immediately hides `partner_reminders` and pushes a bell refresh.
- **Privacy & GDPR:**
  - `passFeedbackToMaintainers` never selects or transmits `email` or `memberId`, and sets `senderName: null` inside the DO whenever `shareNameWithMaintainers === false`.
  - `chapter/health.ts` queries only public chapter aggregates — never `focus_sessions`, `weekly_goals`, `goals`, `one_on_ones`, `record_*`, `opportunity_saves`, `xp_ledger`, rankings, or attendee rosters.
  - Partner contacts require provenance `source`; delete executes a true hard `DELETE` from `partner_contacts` with zero PII copied into audit logs, `partner_requests`, or `partner_contact_logs`; 24-month staleness handles leap years cleanly.
  - All Epic 10 screens gate sensitive content behind `VerifiedPanel` + `useTabMember`.
- **Input bounds & idempotency:** `z.strictObject` across all write payloads; `POST /partners/import` enforces `500_000`-byte body limit (`413`), `rows.max(200)`, bounded field lengths, and server-edge `hasFormulaPrefix` rejection; `GET /health/export` sanitizes `Content-Disposition` and sends `nosniff` + `no-store`; per-actor idempotency keys (`(memberId, clientId)` and `(actorId, kind, requestId)`) prevent cross-user UUID collision oracles; zero `dangerouslySetInnerHTML`, zero unsafe URL schemes, zero PII logging.
- **`partner_reminders` alarms:** Wake scheduling (`nextStepDate + 1d`, `renewalDate - 60d`, `oldest + 90d`) and 90-day expiry purge operate without infinite re-wake loops.
