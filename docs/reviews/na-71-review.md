# Review — NA-71 (11.3 Connect Claude from the app)

**Story:** `docs/stories/11.3-connect-claude.md`  
**Branch:** `story/na-71` (integrated commit `6befe39`, `0` DB migrations, `Q146`)  
**Verdict:** Approved (Code Review R2 + Design Review R1 + Integration Delta Review)

## Criteria → tests
- **AC1** (`e2e/na-71.spec.ts:91`): Settings/Profile links to a Connect Claude page (`/<chapter>/profile/claude`) with the 3-step setup guide, copyable `${origin}/mcp` address, live `Check connection` showing when the connection last worked (or `Not used yet.` / `Not connected.`), and `Disconnect Claude`.
- **AC2** (`e2e/na-71.spec.ts:155`): On-board tasks show a secondary `"Work on this with Claude"` pill link opening `https://claude.ai/new?q=...` in a new tab with a prompt naming the task and chapter, leaving the app tab intact.

## Review history
- **Code Review R1:** Caught UTF-16 `slice()` surrogate crash in `sanitizePromptSegment`, unconditional `giveKeyboardTo` on disconnect, `claudeStubPage` close-up height risk, 3 unnecessary `data-testid` attributes, `<MemberChanged>` `requiresAccessCheck` fallback, `ClaudeCard` alignment, held-request focus assertion, and `<ConnectClaudeSteps>` extraction. All fixed in `ff00ece`.
- **Code Review R2 (`ff00ece`):** Approved (`0` must-fix, `0` should-fix). Suggested shared sequence ref between `checkConnection` and `disconnect` — folded in at integration (`6befe39`).
- **Design Review R1 (`ff00ece`):** Approved (`0` must-fix, `0` axe-core WCAG 2.2 AA violations across 320/390/1440px, 0px skeleton jump). Both polish should-fix items (`font-sans` + `breakable(address)` on `<code>` and unified `'Not used yet.'` copy) were folded in at integration (`6befe39`).
- **Integration Delta Review (`6befe39`):** Approved (`0` must-fix, `0` should-fix, `0` nits). Verified strictly 14 NA-71 files, 0 DB migrations, `Q146`, conflict resolutions preserving `NA-70`/`NA-73`/`NA-74` work, and `statusSeq` race guard.

## Checks & budgets
- `pnpm typecheck`, targeted ESLint/Prettier, `pnpm check` (`check:backlog`, `db:check`, `check:isolation` 345/345, `check:budgets`): PASS
- Shell bundle: `173.3 KB` of `180.0 KB` (`connect-claude-screen`: `2.5 KB` of `60 KB`)
- Unit & Worker tests: `@nucleate/shared` 269/269 + `@nucleate/web` 87/87 + `@nucleate/worker` 892/892 PASS
- Browser tests: `e2e/na-71.spec.ts` 5/5, `e2e/na-70` + `na-69` + `na-18` + `na-26` 45/45, `e2e:evidence` 2/2 (`0` `no close-up`)

## Open questions
- `Q146` in `docs/handoff/questions.md`
