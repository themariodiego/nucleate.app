# Review 1 — NA-63 (Story 9.4: Share opportunities)

- **Branch:** `story/na-63` (base `9fecbbd`, reviewed head `75643d7`)
- **Date:** 2026-12-11
- **Verdict:** approve (code reviewer: approve, 0 must-fix, 0 should-fix; design reviewer: approve, 0 must-fix)

## Criteria → tests
- AC1: ok — `AC1: anyone in the chapter can post an opportunity with its kind, a link and a closing date @phone` (`e2e/na-63.spec.ts:113`)
- AC2: ok — `AC2: I can filter by kind and save the ones I like @phone` (`e2e/na-63.spec.ts:172`)
- AC3: ok — `AC3: a post leaves the list after its closing date @phone` (`e2e/na-63.spec.ts:241`)

## Checks on reviewed head (`75643d7`)
- `pnpm typecheck`: pass · `pnpm lint`: pass · `pnpm db:check` (`0050_opportunities.sql`, 51 migrations / 51 tables): pass · `vitest` (opportunities, permissions, chapter-store, isolation): 330/330 pass · `pnpm check:isolation`: 281/281 pass · `pnpm check:budgets`: pass (shell `179.3 KB / 180 KB`) · `pnpm e2e e2e/na-63.spec.ts e2e/na-60.spec.ts`: 22/22 pass · `pnpm e2e:evidence e2e/na-63.spec.ts --grep "AC[1-3]:"`: 3/3 pass with 0 `no close-up` annotations.

## Should-fix (for a later story)
- `/alpha/growth/opportunities`, loading state — Shape skeleton closer to the controls + one opportunity row (`test-results/design/na-63/loading-390.png`).
- `/alpha/growth/opportunities`, combined kind + `Saved` empty state — Reflect the combined filter in wording (`test-results/design/na-63/filter-empty-390.png`).
- `/alpha/growth/opportunities`, `Share an opportunity` sheet `Title` hint at `sm:` — Keep hint to one line on desktop so validation doesn't shift 18px (`test-results/design/na-63/sheet-1440.png`).
- `/alpha/growth/opportunities`, desktop layout — Consider `max-w-reading` (720px) so all 5 kind tabs sit on one row on desktop (`test-results/design/na-63/filled-1440.png`).

## Nits
- `apps/web/src/growth/use-opportunities.ts:151-156` — Retain `optimisticSaves` entry until reconcile `refresh()` resolves when two overlapping saves finish out of order.
- `e2e/na-63.spec.ts:108-111` — Exercise the `Open opportunities` link from `GrowthScreen` once at runtime.
- `/alpha/growth/opportunities`, metadata line — Add a middot (`·`) between closing date and `Shared by …`; sentence-case example "Summer biotech intern".
