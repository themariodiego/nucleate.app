# Review: NA-77 (Story 12.3: See what is new)

- **Branch:** `story/na-77`
- **Reviewed Commit:** `fd5da92` (rebased onto `epic/12-install-release-and-trust` `4e522d7`: NA-79 + NA-75 + NA-83 + NA-78 + NA-76)
- **Code Review Verdict:** Approved (`0` must-fix, `0` should-fix; Delta Code Review approved `fd5da92` with `0` must-fix, `0` should-fix, `0` nits)
- **Design Review Verdict:** Approved (`0` must-fix, `0` should-fix, `0` nits; 30/30 R2 + 21/21 R3 WCAG 2.2 AA axe-core scans clean, `0.00px` CLS)

## Scope
- `@nucleate/shared/releases` (`packages/shared/src/releases.ts` + tests)
- `apps/worker/migrations/chapter/0059_release_notes.sql` + `apps/worker/src/chapter/releases.ts` + `apps/worker/src/api/releases.ts` + `apps/worker/src/api/releases.test.ts` + `apps/worker/src/chapter/account-delete.ts` (`releaseNoteOptIns` cleanup)
- `apps/web/public/sw.js` (controlled update waiting + `SKIP_WAITING` alongside `NA-76` offline caching)
- `apps/web/src/pwa/{boot,update,update-banner,draft-preserve}.ts(x)` + `apps/web/src/ui/leave-guard.tsx`
- `apps/web/src/whats-new/{whats-new-screen,release-card,releases-api}.ts(x)` + `apps/web/src/profile/releases-card.tsx` + `apps/web/src/text/whats-new.ts`
- `e2e/na-77.spec.ts`, `docs/ARCHITECTURE.md`, `docs/handoff/questions.md` (`Q151`)

## Review Summary
- **Round 1:** Code & Design reviews caught `'release-notes-sent'` in `settings.ts`/`history.tsx` + `migration-fixtures.ts`, genuine AC1 draft preservation on `/task/new`, `useLeaveGuard` suppression during intentional update refresh, `UpdateBanner` secondary/quiet controls + Escape/`giveKeyboardTo(null)` + no card border, `ReleasesCard` `aria-disabled` checkbox + 0-CLS skeleton, single open preview + `beforeCover` + `aria-disabled` zero-recipient Send button, direct lazy `../pwa/update-banner`, and `nameKept(tx)`.
- **Round 2 (`505f236`), Round 3 (`18c54b3`), & Delta (`fd5da92`):** Resolved phone top-card CLS (`0.00px`), added `w-fit max-w-full` headings, `restOfGestureGoesNowhere()`, active route `width` on `UpdateBanner` (hidden when `alone`), `releaseNoteOptIns` cleanup on account self-delete, and `Q151`. Shell bundle `178.9 KB / 180.0 KB`, `db:check` PASS, 357/357 isolation tests, 515/515 Vitest, 6/6 `na-77`, 6/6 `na-76`, 8/8 `na-78`, 3/3 `e2e:evidence` with 0 `no close-up`.
