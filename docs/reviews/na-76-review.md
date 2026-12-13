# Review: NA-76 (Story 12.2: Keep working on a weak connection)

- **Branch:** `story/na-76`
- **Reviewed Commit:** `3b570e9` (rebased onto `epic/12-install-release-and-trust` `16c42f9`: NA-79 + NA-75 + NA-83 + NA-78)
- **Code Review Verdict:** Approved (`0` must-fix, `0` should-fix; Delta Code Review approved `3b570e9` with `0` must-fix, `0` should-fix, `0` nits)
- **Design Review Verdict:** Approved (`0` must-fix, `0` should-fix; 24/24 WCAG 2.2 AA axe-core scans clean, `0` offline CLS)

## Scope
- `apps/web/public/sw.js` (network-first shell & static asset caching, strict bypass on auth/API/OAuth/MCP/`no-store`)
- `apps/web/src/pwa/{offline-shell,offline-boot,offline-cache,offline-queue,offline-overlays,offline-status}.ts(x)`, `apps/web/src/text/offline.ts`
- `apps/web/src/shell/{chapter-shell,profile-visit}.tsx/.ts`, `apps/web/src/app.tsx`, `apps/web/src/tasks/{task-data,board-screen,task-screen,task-actions,activity}.ts(x)`, `apps/web/src/playbooks/playbook-screens.tsx`
- `apps/web/src/pwa/{offline-cache,offline-queue}.test.ts`, `e2e/na-76.spec.ts`, `docs/ARCHITECTURE.md`, `docs/handoff/questions.md` (`Q150`)

## Review Summary
- **Round 1:** Code & Design reviews caught reconnect replay cancellation on `pendingCount` decrement, `optimisticList` pruning on delete, `offlineGeneration()` + owner guards on async cache/replay writes, AC2 multi-item isolation in `gammaWith`, `giveKeyboardTo(null)` focus recovery on `Dismiss`, zero-CLS `offlineSlot` reservation, `@mentions` preservation offline, `Dismiss` focus ring alignment, and syncing icon/punctuation.
- **Round 2 (`e877bef`) & Delta (`3b570e9`):** All items resolved cleanly; added monotonic `mountTokenRef` + `failures` deduplication under `<StrictMode>`, removed preview-only route markers from `sw.js` for production `check-builds`, and renumbered `Q150`. Shell bundle `176.8 KB / 180.0 KB`, 0 DB migrations, 349/349 isolation tests, 927/927 Vitest, 6/6 `na-76`, 4/4 `na-75`, 4/4 `na-83`, 3/3 `e2e:evidence` with 0 `no close-up`.
