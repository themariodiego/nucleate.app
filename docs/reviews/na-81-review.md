# Review: NA-81 (Story 12.7: Stay fast on a mid-range phone)

- **Branch:** `story/na-81`
- **Reviewed Commit:** `bafb319` (rebased onto `epic/12-install-release-and-trust` `c37837f`)
- **Code Review Verdict:** Approved (`0` must-fix, `0` should-fix, `0` nits on Delta R2)
- **Design Review:** Not required separately — performance, chunking, prefetching, and budget verification only (zero new UI screens).

## Scope
- `apps/web/vite.config.ts` (client-only non-recursive `codeSplitting` groups: `vendor-react`, `vendor-router`, `vendor-zod`, `shell-core`, `route-shared`, cutting initial `<link rel="modulepreload">` files `31 -> 10`)
- Lazy wording splits (`apps/web/src/text/{tasks,invitations,people,connector}.ts`, direct `xpWords` import), lazy `SignInLinkScreen`, `beforeLoad` public route JS preload + invalidation-hardened `prefetchedMe` (`chapter-shell.tsx` + `chapter-prefetch.test.ts`), O(1) `useMemo` Board column grouping, gated closed `MoreSheet`, deferred online `OfflineStatus`, and strict-origin `WARM_ASSETS` SW warming (`boot.ts`, `sw.js`)
- `scripts/lib/perf-budget.mjs` + `scripts/lib/perf-budget.test.mjs`, `scripts/check-bundle.mjs`, `scripts/check-builds.mjs`, `e2e/na-81.spec.ts`

## Verification Summary
- **Bundle budgets (`pnpm check`):** `shell` **`167.4 KB / 180.0 KB`** (`-11.6 KB` vs `179.0 KB`), `css` **`8.2 KB / 25.0 KB`**, `initial-transfer` **`176.4 KB / 210.0 KB`**, largest lazy route **`11.2 KB / 60.0 KB`**.
- **Mid-range phone 4G + 4x CPU timings (production build):** Home `1,920 ms` (`< 2,000 ms`), Board `850 ms` (`< 2,000 ms`), Task `971 ms` (`< 2,000 ms`); tap-to-next-paint `49 ms` tab / `59 ms` filter (`< 100 ms`).
- **Checks:** `pnpm typecheck`, ESLint, Prettier, `pnpm check` (`357/357` isolation, `5/5` `check-builds`), `971/971` Vitest, `6/6` `na-81`, `9/9` `na-76`, `2/2` `e2e:evidence` with `0` `no close-up`.
