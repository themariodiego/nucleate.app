# Security & Privacy Review — Epic 11 (Claude and integrations)

**Branch:** `epic/11-claude-and-integrations`  
**Stories audited:** NA-69, NA-70, NA-71, NA-72, NA-73, NA-74  
**Rounds:** R1 on `eaf05b0` (1 High, 1 Medium, 1 Low — blocked gate) → fixed in `355388a` → R2 on `355388a` (**0 High**, Ready for gate)  
**Final Verdict:** **PASS (`0 High`, `1 Medium`, `3 Low`)**

---

## High
None.

### Resolved during gate (R1 → R2)
- **R1 High 1 — OAuth consent screen contradicted actual tool permissions and legacy `'identity'` grants gained silent read/write escalation (`NA-69`/`NA-70`):** Resolved in `355388a` and verified in R2.
  - Added three canonical OAuth scopes (`identity`, `chapter:read`, `tasks:write`) in `packages/shared/src/index.ts` and `packages/shared/src/connector.ts` (`normalizeConnectorScopes`), advertised via `scopesSupported` and `requiredScopes` (`apps/worker/src/connector/connector.ts`).
  - Omitted/blank `scope` defaults to all three; explicit narrow subsets are honored without escalation; unknown scopes are rejected with `error=invalid_scope` before any consent transaction is stored.
  - `effectiveScopesOf(tokenScopes, approvalScopes)` defaults missing `approval.scopes` (pre-Epic-11 legacy grants) strictly to `['identity']`, intersects token and approval scopes across `tokenExchangeCallback`, `validateToken`, and `/mcp` (`403 insufficient_scope` when empty), and preserves revocation watermarks (`isRevoked`) before any exchange or validation.
  - `connectorServer` registers only tool groups permitted by the grant's scopes (`tools/list` hides unauthorized tools), and every one of the 9 tool handlers (`tools.ts`, `read-tools.ts`, `write-tools.ts`) re-checks `hasScope` before touching chapter storage.
  - Updated `apps/web/src/connector/consent-screen.tsx` and `apps/web/src/text.ts` so `/authorize` honestly lists in plain English what the requested scopes can see, what they can do (with preview-first confirmation or *"It cannot change anything."*), what they can never see (*1:1s, season goals, partners, feedback, or focus time*), and how to disconnect in profile settings.

---

## Medium (Non-blocking — tracked for product owner)

1. **Client-asserted `confirmed: true` without a server-issued preview handle (`NA-70`)** — `apps/worker/src/connector/write-tools.ts:18-23,50-87,134-176,221-260`, `packages/shared/src/connector.ts:167-258`
   - A prompt-injected model or non-compliant client can pass `confirmed: true` on the first call to `claim_task`, `comment_on_task`, or `submit_task` without first previewing, and sharing a single `readOnlyHint: false` tool for preview and commit causes Claude to prompt twice per write (which can condition users to click "Always allow").
   - **Recommendation before real-chapter rollout:** Split previews into read-only tools (`readOnlyHint: true`) or require a short-lived, single-use server preview handle bound to `(userId, chapterId, action, payloadHash)` alongside `confirmed: true`.

---

## Low (Non-blocking — tracked for product owner)

1. **Unescaped member names and titles in Slack `mrkdwn` payloads (`NA-72`)** — `apps/worker/src/slack/adapter.ts:44-48`, `apps/worker/src/chapter/chapter-store.ts`, `apps/worker/src/chapter/playbooks.ts`
   - Raw display names (`profileSchema` permits `<`, `>`, `|`, `&`) and titles are interpolated into `{ text }`, allowing a chapter member to trigger `<!channel>` mentions or disguised `<https://...|label>` links in Slack.
   - **Recommendation:** Escape `&` → `&amp;`, `<` → `&lt;`, and `>` → `&gt;` before serializing `{ text }` in `webhookSlackAdapter` / `enqueueSlackUpdate`.
2. **`tokenExchangeCallback` returns `scope` instead of `accessTokenScope` (`NA-70`)** — `apps/worker/src/connector/connector.ts:163-167`
   - `@cloudflare/workers-oauth-provider` reads `accessTokenScope` (not `scope`). Although `validateToken` and `/mcp` still enforce the narrowed `approval.scopes`, returning `accessTokenScope: tokenScopes` ensures the `/oauth/token` response reports the exact narrowed scope if a legacy grant or future scope reduction occurs.
3. **Rolling-deploy consent-text skew for explicit non-empty in-flight transactions (`NA-70`)** — `apps/worker/src/connector/consent.ts:68-77,181-186`
   - Binding the exact normalized scopes rendered by `GET /consent` into the `shown-to:<hash>` record and failing closed in `POST /consent` on mismatch closes the 10-minute deploy-window edge case.

---

## Per-Story Verification Summary
- **NA-69 (MCP read tools):** Chapter resolved solely from `approval`, active `profileOf` verified, delegates to visibility-checked store methods, attendees restricted to event owners, zero access to 1:1s/goals/partners/feedback/focus/emails.
- **NA-70 (MCP write tools & disconnect):** Permission parity with browser APIs; `z.strictObject` / empty-body guards reject forged `viaClaude` with `400`; durable monotonic `revoked:<userId>:<chapterId>` watermark invalidates active & refresh tokens across same-ms disconnect/reconnect cycles; `X-Expected-Member` (`412`) + `fromOwnPage` CSRF enforced.
- **NA-71 (Connect Claude & task prompt link):** Origin-only connector address, surrogate/control-char stripping and Unicode code-point truncation in `sanitizePromptSegment`, public on-board task metadata only, `target="_blank" rel="noopener noreferrer"`, `VerifiedPanel` + `useTabMember` refusal handling.
- **NA-72 (Slack updates):** Strict canonical `https://hooks.slack.com/services/...` validation (no redirects/userinfo/query/ports, 5 s timeout), masked hint only, lead-only `manage-slack`, `outboxSlackAdapter` forced in `local`/`preview` (Rule 6), strict 4-kind public allowlist + non-deletable `tasks.from_one_on_one` guard.
- **NA-73 (CSV/TSV imports):** Lead-only `import-data`, `500_000`-byte `413` limit, `Map`-based RFC-4180 parser (no prototype pollution, rejects `operator`/unknown roles), formula-prefix rejection (`= + - @ \t \r`), per-`(actorId, kind, requestId)` SHA-256 payload fingerprint (`409`), zero cross-chapter email oracle, `publishWrap` guard on imported events.
- **NA-74 (Attach files by link):** `http(s)`-only URLs with domain hostname (rejects `javascript:`/`data:`/`blob:`/`file:`/`vbscript:`), exact-hostname Google Docs/Sheets/Slides/Drive matching, zero outbound fetches or Google OAuth, `target="_blank" rel="noopener noreferrer"`, visibility & permission checks across tasks/playbooks/events.

## Checks Executed
- `pnpm check:isolation`: **345/345 passed**
- `packages/shared/src/connector.test.ts` (20/20), `apps/worker/src/connector/connector.test.ts` (58/58), `apps/worker/src/isolation.test.ts` (345/345): **423/423 passed**
- Epic 11 worker suites (`connector`, `slack`, `adapter`, `imports`, `file-links`) & shared suites (`permissions`, `connector`, `imports`, `file-links`, `slack`): **100% passed**
