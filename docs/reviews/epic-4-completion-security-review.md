# Epic 4 Completion Security & Privacy Review

- **Branch / Head:** `epic/4-home-feed-and-notifications` (`origin/main...88b38a8`, combining `NA-38` *4.3 See my Home at a glance* and `NA-40` *4.5 Find anything*)
- **Date:** 2026-12-17
- **Verdict:** **APPROVED**
- **Findings Count:** **0 High, 0 Medium, 0 Low**

---

## Findings

### High
None.

### Medium
None.

### Low
None.

---

## Scope & Audited Files / Endpoints

Audited the full diff `origin/main...88b38a8` (51 files, including integration commits `5ea2b60`, `8f2f193`, and `88b38a8`) against `docs/SECURITY_PRIVACY.md` and `docs/ARCHITECTURE.md`:

- **Endpoints:**
  - `GET /api/c/:chapter/home` (`apps/worker/src/api/home.ts`, `apps/worker/src/api/api.ts`, `apps/worker/src/chapter/chapter-store.ts`, `apps/worker/src/chapter/home.ts`)
  - `GET /api/c/:chapter/search` (`apps/worker/src/api/search.ts`, `apps/worker/src/api/api.ts`, `apps/worker/src/chapter/chapter-store.ts`, `apps/worker/src/chapter/search.ts`, `apps/worker/src/chapter/search-tasks.ts`, `apps/worker/src/chapter/search-events.ts`)
- **Shared Schemas & Helpers:**
  - `packages/shared/src/home.ts`, `packages/shared/src/search.ts`, `packages/shared/src/people.ts` (`searchKey`), `packages/shared/src/permissions.ts`
- **Web Client:**
  - `apps/web/src/home-page.tsx`, `apps/web/src/home/home-api.ts`, `apps/web/src/home/home-start-card.tsx`, `apps/web/src/home/home-start-form.tsx`, `apps/web/src/home/home-week-card.tsx`, `apps/web/src/home/home-up-next-card.tsx`
  - `apps/web/src/search/search-api.ts`, `apps/web/src/search/use-search.ts`, `apps/web/src/search/search-screen.tsx`, `apps/web/src/search/search-results.tsx`
  - `apps/web/src/app.tsx`, `apps/web/src/shell/chapter-shell.tsx`, `apps/web/src/notifications/notifications-card.tsx`, `apps/web/src/pwa/last-place.ts`, `apps/web/src/shell/palette-filter.ts`
- **Tests & Security Suites:**
  - `apps/worker/src/api/home.test.ts`, `apps/worker/src/api/search.test.ts`, `apps/worker/src/api/week.test.ts`, `apps/worker/src/chapter/chapter-store.test.ts`, `apps/worker/src/isolation.test.ts`
  - `packages/shared/src/home.test.ts`, `packages/shared/src/search.test.ts`, `apps/web/src/pwa/last-place.test.ts`, `e2e/na-15.spec.ts`, `e2e/na-25.spec.ts`, `e2e/na-38.spec.ts`, `e2e/na-40.spec.ts`

---

## Security Checklist Verification

1. **Cross-Chapter Isolation & Tenant Boundaries — PASS:** Both `/home` and `/search` sit behind `withItsHeaders` (`Cache-Control: no-store`, strict CSP), `signedIn`, and `inChapter`, opening storage exclusively via `chapterStore(c.env, c.var.chapter)` with `this.#actor(tx, userId)` and `X-Expected-Member` checks. `pnpm check:isolation` passed static AST inspection and all 360 cross-chapter isolation tests.
2. **Auth, Roles & Visibility Boundaries — PASS:** Server-side `can()` governs off-board tasks (`draft`, `suggested`, `declined`), published playbooks only, event drafts/proposals, and People visibility (`seen(isLead)`, excluding unnamed/removed members and hiding paused members from non-leads).
3. **Privacy (`NA-38` Home & `NA-40` Search) — PASS:** `/home` takes no member parameter and returns strictly the caller's own `session`, `heldTasks`, `shown`, and `week` (`week.test.ts` sweeps all endpoints including `/home`). `workingNow` exposes only `{ member, label }` for active opted-in sessions. Search never reads private tables (`focus_sessions`, `weekly_goals`, `goals`, `one_on_ones`, `record_entries`, `partners`, `feedback`, `signups`, `audit_log`, `invitations`, `slack_config`, `xp_ledger`, `notifications`) and never matches or returns hidden emails. `VerifiedPanel` + `useTabMember` protect shared-browser tabs; `clearLastPlace()` wipes `nucleate:whats-new-dismissed:*` on sign-out/member change; `?q=` is never stored in `lastPlace`.
4. **Search SQL, Input Validation & DoS Safety — PASS:** Zero SQL `LIKE` or user-interpolated SQL; matching runs in memory via NFD-folded literal substring search (`searchKey`, no ReDoS). `q` is validated (`<= 100` chars) at the Worker edge and clamped in `useSearch`; results are capped at 10 per group with `more` indicators.
5. **XSS, DOM Safety, Open Redirects & Logs — PASS:** Zero `dangerouslySetInnerHTML`/`innerHTML`; static TanStack Router `<Link>` templates only; zero PII or search queries logged.
6. **Integration Commits & Test Verification — PASS:** `5ea2b60`, `8f2f193`, and `88b38a8` preserve all security invariants without weakening assertions. `pnpm check:isolation` (360/360) and 8 targeted suites (98/98) passed read-only.
