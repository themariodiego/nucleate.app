# Security & Privacy Review — Epic 12 (Install, release and trust)

**Branch:** `epic/12-install-release-and-trust`  
**Stories audited:** `NA-75`, `NA-76`, `NA-77`, `NA-78`, `NA-79`, `NA-80`, `NA-81`, `NA-82`, `NA-83`, `NA-84`  
**Baseline & Gate Pass:** Whole-app independent security review during `NA-82` (`docs/reviews/na-82-security-review.md` on `706bbf7`: `0 High`, `2 Medium`, `1 Low`), followed by whole-epic gate security pass on `6c5c833` (confirming `0` new findings across `NA-80`, `NA-81`, `NA-84`) and delta code reviews of CI fixes `6a61da7`, `7265903`, `80025e9`, `38e05e4`, and `8e4a039` (verifying `takeIpRateLimit` skips unforwarded loopback strictly when `env.ENVIRONMENT === 'local'`, with zero bypass in `preview` or `production`).  
**Final Verdict:** **PASS (`0 High`, `2 Medium`, `1 Low`)**

---

## High
None (`0`). No way found to read or change another chapter's data or another member's private data.

---

## Medium (Non-blocking — tracked for product owner)

1. **Invitation rate limits count HTTP requests instead of recipients (`NA-82`)** — `apps/worker/src/api/invitations.ts:109`, `apps/worker/src/api/imports.ts:93`, `apps/worker/src/auth/rate-limit.ts:111-128`
   - `checkInviteRateLimit` increments buckets by `1` per HTTP request while batches allow up to `mostInvitedAtOnce = 50` recipients.
   - **Recommendation before enabling bulk production mail:** Add a separate recipient-weighted hourly quota alongside the per-request limit.
2. **Unsent member drafts in browser storage survive sign-out / account deletion (`NA-78` / `NA-82`)** — `apps/web/src/pwa/last-place.ts:65-73`, `apps/web/src/profile/your-data-card.tsx:106`
   - `clearLastPlace()` wipes `nucleate:offline:*`, `nucleate:last-place`, and `nucleate:update-drafts`, while `feedback:*`, `comment:*`, `guide:*`, `opportunity:*` (`localStorage`) and `proposal:*` (`sessionStorage`) remain; `YourDataCard` calls `clearLastPlace()` rather than `announceSessionChange()`.
   - **Recommendation before shared-computer chapter rollouts:** Wipe those draft prefixes inside `clearLastPlace()` and broadcast `announceSessionChange()` on account deletion.

---

## Low (Non-blocking — tracked for product owner)

1. **`GET /api/c/:chapter/connector/consent` performs unthrottled D1 writes (`NA-82`)** — `apps/worker/src/connector/consent.ts:147-186`
   - Apply a per-member+chapter rate limit mirroring `connectorConsentMember` before `oauth.beginConsent(request)`.

---

## Verified Controls Across Epic 12
- **Cross-chapter & private-data isolation:** `chaptersOf` + `WeakSet`-marked frozen `OwnChapter` + `chapterStore` proxy; `pnpm check:isolation` passes **357 / 357** Worker isolation tests and **19 / 19** static AST isolation checks.
- **Rate limiting (`NA-82` + `6a61da7`):** D1 fixed-window rate limits (`0012_rate_limits.sql`) on sign-in links, invitation send/resend/imports, OAuth registration/token/consent, and `/mcp`, returning `429` with `Retry-After` and zero PII in `rate_limits` keys. `takeIpRateLimit` skips unforwarded loopback strictly when `env.ENVIRONMENT === 'local'`; explicit `X-Forwarded-For` and all email/member/chapter buckets remain enforced everywhere, and `preview`/`production` enforce every IP bucket unconditionally.
- **Zero-PII audit history (`NA-82`, answer A30):** Complete chapter audit trail (`role-changed`, `membership-paused`, `membership-resumed`, `member-removed`, `invitation-sent`, `invitation-cancelled`, `xp-corrected`, `setting`, `comment-deleted`, `account-deleted`, `release-notes-sent`) with zero personal email addresses.
- **Personal export, account deletion & chapter export (`NA-78`):** Member JSON download scoped strictly to the signed-in member; self-deletion anonymizes past contributions as `Former member`, erases private personal records (focus, goals, 1:1s, growth records, feedback, saves, email/release opt-ins), revokes sessions & Claude connector grants, and refuses sole-active-lead deletion (`409 lastLead`); lead chapter export excludes private member records, emails, Slack webhooks, and partner business contacts.
- **PWA offline cache & updates (`NA-75`, `NA-76`, `NA-77`):** Service worker caches static shell assets only, bypasses `/api/*`, `/oauth/*`, `/mcp`, `/demo*`, and `/authorize` (including Static Routing API `addRoutes` where supported), keeps visited tasks/playbooks strictly member-scoped, and wipes offline state on sign-out, account switch, or `401`/`403`/`412`.
- **Command palette, accessibility & pilot (`NA-80`, `NA-81`, `NA-83`, `NA-84`):** Command palette searches only published on-board tasks and clears immediately on tab cover or session switch; `/<chapter>/home`, `/<chapter>/board`, `/<chapter>/focus`, `/<chapter>/rank`, and `/<chapter>/session` preload only public JS chunks while private API data still waits for `ChapterShell` membership verification; `docs/UAT_SCRIPT.md` and pilot checks use demo data only.
