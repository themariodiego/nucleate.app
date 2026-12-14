# Review: NA-78 (Story 12.4: Take my data with me or delete it)

- **Branch:** `story/na-78`
- **Reviewed Commit:** `3d7fc8c` (rebased onto `epic/12-install-release-and-trust` `bf38f63`: NA-79 + NA-75 + NA-83)
- **Code Review Verdict:** Approved (`0` must-fix, `0` should-fix; Delta Code Review approved `3d7fc8c`)
- **Design Review Verdict:** Approved (`0` must-fix, `0` should-fix; 24/24 WCAG 2.2 AA axe-core scans clean)

## Scope
- `@nucleate/shared/privacy-data` (`packages/shared/src/privacy-data.ts`)
- `apps/worker/src/api/privacy-data.ts`, `apps/worker/src/chapter/{privacy-data,privacy-data-helpers,account-delete,chapter-export,chapter-export-helpers,member-export,member-export-work,member-export-personal,member-export-growth}.ts`
- `apps/web/src/privacy/{privacy-screen,privacy-api}.ts(x)`, `apps/web/src/profile/your-data-card.tsx`, `apps/web/src/settings/export-card.tsx`, `apps/web/src/sign-in-screen.tsx`, `apps/web/src/ui/centred.tsx`, `apps/web/src/text/privacy.ts`
- `apps/worker/src/api/privacy-data.test.ts`, `apps/worker/src/isolation.test.ts`, `e2e/na-78.spec.ts`, `docs/SECURITY_PRIVACY.md`, `docs/ARCHITECTURE.md`, `docs/handoff/questions.md` (`Q149`)

## Review Summary
- **Round 1:** Code & Design reviews caught Sign-in `Privacy` link placement outside `<Card>` (`Centred` `footer` slot with 44px tap target preserving `e2e/na-14.spec.ts`), whitespace-free `/privacy` section IDs (`privacy-{stored,where,retention,rights}`), `VerifiedPanel` tickets + `visibilitychange` dialog close + `<= 30`-char refusal/error toasts + inline `role="alert"` below controls, runtime `chapterContentExportSchema.parse`, StrictMode-safe `/?deleted=1`, `ExportCard` `VerifiedPanel`/ref-busy guards, 15px `inSentence` link styling, and modularizing worker export/delete helpers.
- **Round 2 (`8e7e4a0`) & Delta (`3d7fc8c`):** All items resolved cleanly; added `setDeletingAccount` guard for post-delete WS close race + `clearLastPlace()`, `RoomForTheForm` `deleted={accountDeleted}` for 0 CLS, `w-fit` headings on `/privacy`, and `Q149` renumbering. Shell bundle `176.0 KB / 180 KB`, `/privacy` lazy `0.7 KB`, 0 DB migrations, 349/349 isolation tests, 453/453 Vitest, 8/8 `na-78`, 18/18 `na-14`, 4/4 `na-75`, 4/4 `e2e:evidence` with 0 `no close-up`.
