# Review — NA-70 (11.2 Act on tasks from Claude)

**Story:** `docs/stories/11.2-act-on-tasks-from-claude.md`  
**Branch:** `story/na-70` (integrated commit `02e742b`, re-sequenced to `0058_connector_attribution.sql`, `Q145`)  
**Verdict:** Approved (Code Review R2 + Design Review R1 + Integration Delta Review)

## Criteria → tests
- **AC1** (`e2e/na-70.spec.ts:30`): A member can ask Claude to claim a task, comment on it, or submit their work; each write tool (`claim_task`, `comment_on_task`, `submit_task`) previews what it will do and executes only after explicit confirmation (`confirmed: true`).
- **AC2** (`e2e/na-70.spec.ts:211`): What Claude did appears in the app under the member's name, marked as `· through Claude` in task activity and `Submitted through Claude` on submissions, while browser APIs reject forged `viaClaude` flags (`z.strictObject`).
- **AC3** (`e2e/na-70.spec.ts:321`): A member can disconnect Claude from `/<chapter>/profile`, invalidating access and refresh tokens immediately via a durable monotonic revocation watermark (`revoked:<userId>:<chapterId>`).

## Review history
- **Code Review R1:** Caught same-millisecond `recordRevocation` (`previous ?? 0` vs `previous + 1`), `ticket.current()` instead of `ticket.resume(..., true)`, unconditional focus steal on disconnect, nullable `metadata` cast, and `data-testid` in `claude-card.tsx`. Fixed in `08da321`.
- **Code Review R2 (`08da321`):** Approved (`0` must-fix, `0` should-fix, `0` nits).
- **Design Review R1 (`08da321`):** Approved (`0` must-fix, `0` axe-core WCAG 2.2 AA violations across 320/390/1440px). Both polish should-fix items (0px loading→not-connected height match in `claude-card.tsx`, `whitespace-nowrap` on `· through Claude` in `activity.tsx`) were folded in at integration (`02e742b`).
- **Integration Delta Review (`02e742b`):** Approved (`0` must-fix, `0` should-fix, `0` nits). Verified `0058_connector_attribution.sql` chained from `0057_snapshot.json`, `Q145`, conflict resolutions preserving `NA-72` `from_one_on_one` & `NA-74` `FileLinksCard`, Design R1 polish, and worker test fixes without weakening any assertion.
- **Epic 11 Security Gate Return (`355388a`):** Epic 11 Security Review R1 flagged OAuth consent copy + silent `'identity'` scope escalation (High). Fixed in `355388a` with three canonical scopes (`identity`, `chapter:read`, `tasks:write`), fail-closed legacy grant enforcement, and honest plain-English `/authorize` consent copy. Security Review R2 (`0` High) + Consent Design Review R2 (`0` must-fix, `25/25` axe scans, `0.0px` shift) approved; QA Pass 2 re-verified 3/3 ACs with `0` `no close-up` and published SHA-256-matched MP4s.

## Checks & budgets
- `pnpm typecheck`, targeted ESLint/Prettier, `pnpm check` (`check:backlog`, `db:check`, `check:isolation` 345/345, `check:budgets`): PASS
- Shell bundle: `173.5 KB` of `180.0 KB`
- Unit & Worker tests: `1,751/1,751` PASS (`connector.test.ts` 58/58, `isolation.test.ts` 345/345)
- Browser tests: `e2e/na-18` + `na-69` + `na-70` + `na-71` 28/28, `e2e:evidence` 3/3 (`0` `no close-up`)

## Open questions
- `Q145` in `docs/handoff/questions.md`
