# Review — NA-74 (11.6 Attach files by link)

**Story:** `docs/stories/11.6-attach-files-by-link.md`  
**Branch:** `story/na-74` (integrated commit `01bf8d9`, re-sequenced to `0056_file_links.sql`, `Q143`)  
**Verdict:** Approved (Code Review R2 + Design Review R2 + Integration Delta Review)

## Criteria → tests
- **AC1** (`e2e/na-74.spec.ts:108-194`): On tasks, playbooks, and events, a member can paste a link (`https://` / `http://` only), gets the right exact-hostname Google Docs/Sheets/Slides/Drive icon and an editable title, and can edit or remove links.
- **AC2** (`e2e/na-74.spec.ts:196-268`): Clicking an attached link opens it in a new tab (`target="_blank" rel="noopener noreferrer"`) and the app never fetches external files or requests Google Drive OAuth access.

## Review history
- **Code Review R1 + Design Review R1:** Caught `useMemberRows` missing `false` for object-scoped 404, optimistic `canEdit: true`, dead `deleteLinksForTarget`, `stopClock` before axe, `popup.close()` race with `Film.start`, `requestAnimationFrame` focus drop to `BODY`, and a competing primary button on screen. All fixed in `515297b` and `46732c7` (`useMemberRows(..., false)`, `canEdit: false`, `useLayoutEffect` focus handoff, `variant="secondary" dense` buttons, `hold(popup)` + `closeUp`, `0px`-delta loading skeleton).
- **Code Review R2 + Design Review R2 (`46732c7`):** Approved (`0` must-fix, `0` should-fix).
- **Integration Delta Review (`01bf8d9`):** Approved (`0` must-fix, `0` should-fix). Verified `0056_file_links.sql` snapshot chain on top of `0055_slack_updates.sql`, `Q143`, `editEventDraft` `enqueueSlackUpdate` relocation for pre-0055 `crew-upgrade.test.ts` safety, and `e2e/na-74.spec.ts` adjustments without weakening any criterion.

## Checks & budgets
- `pnpm typecheck`, targeted ESLint/Prettier, `pnpm check` (`check:backlog`, `db:check`, `check:isolation` 333/333, `check:budgets`): PASS
- Shell bundle: `172.8 KB` of `180.0 KB` (`file-links-card`: `6.0 KB` of `60 KB`)
- Unit & Worker tests: 35 shared/web files (254 tests) + 55 worker files (869 tests) PASS
- Browser tests: `e2e/na-74.spec.ts` 4/4, `e2e/na-72.spec.ts` + `e2e/na-26.spec.ts` 26/26, `e2e:evidence` 2/2 (`0` `no close-up`)

## Open questions
- `Q143` in `docs/handoff/questions.md`

## Nits left for later
- `apps/worker/src/chapter/event-planning.ts:17`: unused `name?: string` on `Actor` after moving `enqueueSlackUpdate` to `ChapterStore.editEventDraft`.
