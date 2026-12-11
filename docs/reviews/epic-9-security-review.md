# Epic 9 Security Review (`main...epic/9-growth` at `90767b7`)

- **Date:** 2026-12-11
- **Scope:** Epic 9 Growth (`NA-60` Keep my record, `NA-61` Set goals, `NA-62` Hold 1:1s, `NA-63` Share opportunities)
- **Result:** No high findings. 1 medium finding, 2 low findings.

## High
None found.

## Medium
1. **`apps/worker/src/chapter/goals.ts:145-160` — Zero-side-effect private-vs-deleted oracle on a previously-shared goal**
   - **Abuse:** A chapter lead legitimately learns another member's `goal.id` from `GET /api/c/:chapter/goals` (`sharedGoals`) while the goal is shared. If the member later stops sharing it or deletes it, a lead holding 3 goals of their own can send `POST /api/c/:chapter/goals` with `{ id: <that-goal-id>, title: 'x' }` and tell whether the member merely made the goal private (`409 { refused: 'changed' }`) or deleted it (`409 { refused: 'limit' }`), with zero database writes.
   - **What right looks like:** Scope client idempotency keys per member rather than colliding globally on `goals.id` (e.g. a server-generated primary key with a unique `(member_id, client_id)` index, or composite key `(member_id, id)`), and avoid exposing a member's raw internal `goal.id` in read-only `sharedGoals`.

## Low
1. **`apps/worker/src/chapter/one-on-ones.ts:142-153` (and `apps/worker/src/chapter/one-on-one-actions.ts:25-34`) — Zero-side-effect existence oracle for another pair's private 1:1 UUID**
   - **Abuse:** Because `planOneOnOne` queries `one_on_ones` by `asked.id` before checking `asked.partnerId === actor.id`, any chapter member (including another lead) who sees a 1:1 UUID can probe `POST /api/c/:chapter/one-on-ones` with `{ id: <candidate-uuid>, partnerId: <own-id>, date: '2027-01-01', agenda: '' }` and distinguish an existing private 1:1 (`409 { refused: 'changed' }`) from a nonexistent UUID (`409 { refused: 'samePerson' }`) without creating a row.
   - **What right looks like:** Validate `partnerId` (`samePerson`, `noPartner`, `notLead`) before checking for an existing row, and scope idempotency keys per creator/1:1 (unique `(created_by_id, client_id)` with a server-generated `id`).
2. **`apps/worker/src/chapter/record.ts:121-141` — Paused/unnamed member existence probe via `PUT /api/c/:chapter/record/shares/:id` (`shared: false`)**
   - **Abuse:** Paused members and unnamed redeemed invitations are hidden from non-leads (`GET /people/:id` returns `404`), but calling `PUT /api/c/:chapter/record/shares/:id` with `{ shared: false }` only checks that `:id` exists in `members` and returns `200` for paused, unnamed, removed, or non-lead members versus `404` for a nonexistent ID.
   - **What right looks like:** When `shared` is `false`, return `200` only if a `record_shares` row for `(actor.id, target.id)` was actually deleted or `target` is an active, named lead other than `actor`; return `undefined` (`404`) otherwise.

## Verified clean across the remaining checklist
- **Cross-chapter access:** All 21 new routes mount under `signedIn` + `inChapter`, open the store solely via `chapterStore`, check `#actor` in all 18 new `ChapterStore` methods, and are exercised in `isolation.test.ts`.
- **Private data & lifecycle:** Record rewrites/hides, demotion share deletion, member-removal cleanup across all 9 new tables, two-participant 1:1 access (`404` for other leads), private saved opportunities, `X-Expected-Member` (`412`), and `VerifiedPanel` tab-return covering hold.
- **Roles:** Self-sharing/non-lead sharing refused; non-lead 1:1 planning restricted to leads; action-item task creation enforces `publish-tasks` (`open` + `why`/`done` vs `suggested`) and `assign-tasks` (participants only, hold limit).
- **Input/output:** Strict Zod edge schemas; `opportunityLinkSchema` + `isSafeOpportunityLink` + `rel="noopener noreferrer"` block `javascript:`/`data:`/`vbscript:`/`file:`/non-domain URLs; `buildRecordPdf` escapes `(`, `)`, `\` post-NFKD folding, strips control chars to `?`, octal-encodes bytes `>= 0x80`, and computes exact 7-bit ASCII xref offsets; `recordFilename` emits strict ASCII slugs for `Content-Disposition`; no unescaped HTML sinks.
- **Secrets & logs:** No secrets, tokens, or PII logging introduced.
