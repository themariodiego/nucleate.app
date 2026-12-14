# Whole-Application Security & Privacy Review (NA-82 / Story 12.8)

- **Branch & Commit:** `story/na-82` at `706bbf7` (full Epics 1–11 + Epic 12 `NA-75`, `NA-76`, `NA-77`, `NA-78`, `NA-79`, `NA-82`, `NA-83`)
- **Summary Counts:** **High: 0 | Medium: 2 | Low: 1**
- **Verdict (NA-82 AC1):** **PASS** (`0` High findings — no way found to read or change another chapter's data or another member's private data)

## Scope Reviewed
Full Worker API, Durable Object `ChapterStore`, directory/auth/rate-limiting, OAuth/MCP connector, privacy export & account deletion, Slack & CSV imports, PWA service worker & client storage, and security headers. Verified `pnpm check:isolation` (357/357 tests + AST checks) and core security suites (`rate-limit`, `audit-history`, `privacy-data`, `connector`, `chapter-store`, `doors`: 113/113 tests).

## High Findings
- None found (`0`).

## Medium Findings (Tracked for follow-up)
1. **Invitation rate limits count HTTP requests instead of recipients (`apps/worker/src/api/invitations.ts:109`, `apps/worker/src/api/imports.ts:93`, `apps/worker/src/auth/rate-limit.ts:111-128`):**
   - `checkInviteRateLimit` increments buckets by `1` per HTTP request while batches allow up to `mostInvitedAtOnce = 50` recipients. Follow-up: add a separate recipient-weighted hourly quota alongside the request limit before enabling bulk production mail.
2. **Unsent member drafts in browser storage survive sign-out / account deletion (`apps/web/src/pwa/last-place.ts:65-73`, `apps/web/src/profile/your-data-card.tsx:106`):**
   - `clearLastPlace()` wipes `nucleate:offline:*`, `nucleate:last-place`, and `nucleate:update-drafts`, while `feedback:*`, `comment:*`, `guide:*`, `opportunity:*` (`localStorage`) and `proposal:*` (`sessionStorage`) remain; `YourDataCard` calls `clearLastPlace()` rather than `announceSessionChange()`. Follow-up: wipe those draft prefixes inside `clearLastPlace()` and broadcast session change on account deletion.

## Low Findings (Tracked for follow-up)
1. **`GET /api/c/:chapter/connector/consent` performs unthrottled D1 writes (`apps/worker/src/connector/consent.ts:147-186`):**
   - Apply a per-member+chapter rate limit mirroring `connectorConsentMember` before `oauth.beginConsent(request)`.

## Verified Controls
- Cross-chapter isolation (`chaptersOf` + `WeakSet`-marked frozen `OwnChapter` + `chapterStore` proxy + 357/357 isolation tests + AST check).
- Auth, sessions, CSRF & production build gating (`__Host-session`, SHA-256 token hashing, atomic single-use redemption, `fromOwnPage` Origin enforcement, `__LOCAL_OR_PREVIEW__` build stripping).
- Private member data isolation (focus, goals, XP history, private growth records, 1:1s, app feedback, partner contacts, Slack webhooks, `membership-removed` receipts).
- Complete zero-PII audit history (`role-changed`, `membership-paused`, `membership-resumed`, `member-removed`, `invitation-sent`, `invitation-cancelled`, `xp-corrected`, `setting`, `comment-deleted`, `account-deleted`, `release-notes-sent`).
- OAuth/MCP connector (PKCE, strict redirect URI allowlist, `revokedAt` watermark, fail-closed scopes, preview-then-confirm write tools, `viaClaude` attribution).
- PWA service worker bypass rules, strict CSP/`no-store`, Slack SSRF pin, CSV formula protection.
