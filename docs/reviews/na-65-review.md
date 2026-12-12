# Review — NA-65 (Story 10.2: Handle feedback)

- **Branch:** `story/na-65`
- **Final reviewed commit:** `f37229b` (built `fc749ec`, integrated `028bca5`, polished `f37229b`)
- **Verdict:** **Approved** (`In Review` → `In QA`)

## Fresh-eyes Code Review (R1 + Integration Delta)
- **Verdict:** Approve (`0` must-fix, `0` should-fix).
- **Criteria → tests:**
  - AC1 (`as a lead I see feedback newest first and can mark an item new, planned, done or not now, with a reply`): `e2e/na-65.spec.ts:69` (`@phone`)
  - AC2 (`the sender is notified when the status changes`): `e2e/na-65.spec.ts:147` (`@phone`)
  - AC3 (`pass an item to the app’s maintainers in one click, without the sender’s name unless they agreed`): `e2e/na-65.spec.ts:199` (`@phone`)
- **Verified:**
  - Migration chain `0051_feedback` → `0052_partners` → `0053_feedback_notifications` (`prevId` linkage, 56 tables) clean; nothing dropped from `NA-64`/`NA-66`/`NA-67`.
  - Lead-only permission (`handle-feedback`), strict Zod validation including `passFeedbackSchema = z.strictObject({})`, anonymous-by-default maintainer pass (omits sender name/email/`memberId` unless `shareNameWithMaintainers` is `true`, verified in unit + E2E + outbox).
  - R1 polish applied in `f37229b`: `oncePerGesture` wired without `onClick` overwrite, `Escape` cancel + focus return & `Cancel` ignored while saving, `savingIds`/`passingIds` sets with per-item optimistic updates & rollback, `hidden` tabpanel preservation across `Inbox` ↔ `My feedback`, `feedbackSnippet` dot-only fallback, `homeWaiting` Suspense fallback (`shell: 171.0 KB / 180 KB`).

## Fresh-eyes Design Review
- **Verdict:** Approve (`0` must-fix).
- **Screens checked (320×568, 390×844, 1440×900):** `/alpha/feedback` as lead (Inbox loading skeleton, empty, filled newest first, inline edit, saving, error, passed-to-maintainers anonymous & named, `My feedback` tab, reduced motion), `/alpha/feedback` as member (own feedback with status & `Reply from leads`, zero lead controls), `/alpha/home` & `/alpha/notifications` bell click-through.
- **Verified:** Zero WCAG 2.2 AA / axe-core violations, zero horizontal overflow, ≥44px touch targets, crisp focus rings.
- **Should-fixes applied in `f37229b`:** Aligned `waitingInbox` skeleton to `Tag` height and stacked dense buttons; added `Escape` cancel and preserved unsaved inline edits across tab switches.
