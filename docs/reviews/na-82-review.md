# Review: NA-82 (Story 12.8: Be safe by default)

- **Branch:** `story/na-82`
- **Reviewed Commit:** `706bbf7` (rebased onto `epic/12-install-release-and-trust` `697c498`: NA-79 + NA-75 + NA-83 + NA-78 + NA-76 + NA-77)
- **Code Review Verdict:** Approved (`0` must-fix, `0` should-fix; Delta Code Review approved `706bbf7` with `0` must-fix, `0` should-fix, `0` nits)
- **Design Review Verdict:** Approved (`0` must-fix, `0` should-fix, `0` nits; `0` CLS, 0 axe violations/incomplete)
- **Whole-App Independent Security Review:** Passed (`0` High, `2` Medium, `1` Low — see `docs/reviews/na-82-security-review.md`)

## Scope
- `apps/worker/migrations/directory/0012_rate_limits.sql` + `apps/worker/src/auth/rate-limit.ts` + rate limits on sign-in links/open, invitations/resend/import, and OAuth/MCP connector
- Complete zero-PII audit history (`role-changed`, `membership-paused`, `membership-resumed`, `member-removed`, `invitation-sent`, `invitation-cancelled`, `xp-corrected`, `setting`, `comment-deleted`, `account-deleted`, `release-notes-sent`) across `packages/shared/src/settings-history.ts`, `apps/worker/src/chapter/`, and `apps/web/src/settings/history.tsx`
- `apps/web/src/{sign-in-screen,sign-in-link-screen,invitation-screen}.tsx`, `apps/web/src/invitations/invitations-screen.tsx`, `apps/web/src/imports/members-import-card.tsx`
- `apps/worker/src/api/{rate-limit,audit-history}.test.ts`, `e2e/na-82.spec.ts`, `docs/SECURITY_PRIVACY.md`, `docs/ARCHITECTURE.md`, `docs/handoff/questions.md` (`Q152`)

## Review Summary
- **Round 1:** Code & Design reviews caught checking `sign-in:ip` before incrementing `sign-in:email` (preventing IP-to-email lockout DoS), moving `page.clock.resume()` outside toast `test.step`, `leading-reading` on Sign-in 429 alert & Settings History/`HistoryWaiting`, clearing `rateLimited` on invalid email/input change, `POST /api/invitation` IP rate limit, required `now: Date` on `cancelInvitations`, and single-row AC3 `closeUp` targets.
- **Round 2 (`3c947c2`) & Delta (`706bbf7`):** Added retryable `'too-many-requests'` handling on sign-in/invitation link screens without stripping `#<token>`, `settingsWords.formerMember` fallback, local loopback `clientIpOf` handling, AC2 axe check + bottom caption, and `Q152`. Shell bundle `179.0 KB / 180.0 KB`, `db:check` PASS, 357/357 isolation tests, 538/538 Vitest, 6/6 `na-82`, 22/22 `na-26`, 6/6 `na-77`, 3/3 `e2e:evidence` with 0 `no close-up`.
