# Review: NA-84 (Story 12.10: Pilot with a demo chapter)

- **Branch:** `story/na-84`
- **Reviewed Commit:** `3fc40db` (rebased onto `epic/12-install-release-and-trust` `9a99360`)
- **Code Review Verdict:** Approved (`0` must-fix, `0` should-fix, `0` nits on Delta review)
- **Design Review:** Not required separately — UAT pilot prep, wording fixes (`<= 30`-char toasts & plain words), writing-rules audit, and automated 3-role walk-through only (zero new UI screens).

## Scope
- `docs/UAT_SCRIPT.md` (self-contained preview prep for `https://demo.nucleate.app/demo`, Answer A28 4-device install checklist, Coordinator Step 5 & Lead Step 3 clarity, timing & findings log)
- `docs/reviews/na-84-pilot-findings.md` (28-step 3-role coverage matrix, 2,270-string / 218-toast audit summary, 12 logged findings: `8 Fixed`, `4 Tracked` referencing `Q153`, `Q154`, `A25`, `A28`, `0` unresolved blockers)
- `scripts/lib/writing-rules.mjs`, `scripts/lib/pilot-readiness.mjs`, `scripts/lib/writing-rules.test.mjs`
- `apps/web/src/text.ts`, `apps/web/src/text/{chapter-settings,offline,partners,tasks}.ts`, `docs/DESIGN.md:165` (7 wording fixes)
- `docs/handoff/questions.md` (`Q153`, `Q154`), `e2e/na-84.spec.ts`

## Verification Summary
- Shell bundle `167.6 KB / 180.0 KB`, `css: 8.5 KB / 25 KB`, `initial-transfer: 176.9 KB / 210 KB`, `0` DB migrations.
- `pnpm typecheck`, ESLint, Prettier, `pnpm check` (`357/357` isolation, `5/5` `check-builds`), `988/988` Vitest (`--project node`, including `writing-rules.test.mjs`: `32` files, `2,270` strings, `218` static toasts, `0` violations), `3/3` `na-84` (`verify` + `phone`), `3/3` `e2e:evidence` with `0` `no close-up`.
