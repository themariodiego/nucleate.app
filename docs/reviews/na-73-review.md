# Review — NA-73 (11.5 Bring in members and past events)

**Story:** `docs/stories/11.5-import-members-and-events.md`  
**Branch:** `story/na-73` (integrated commit `775b845`, re-sequenced to `0057_chapter_imports.sql`, `Q144`)  
**Verdict:** Approved (Code Review R2 + Design Review R2 + Integration Delta Review)

## Criteria → tests
- **AC1** (`e2e/na-73.spec.ts:32-120`): As a lead, upload a CSV/TSV file of members to invite, see a preview with problems marked (invalid email, invalid role, already invited, missing fields) without leaking cross-chapter emails, and confirm to send invitations.
- **AC2** (`e2e/na-73.spec.ts:122-211`): Upload past events with their dates and attendance, see problems marked (future dates, negative attendance, missing title), confirm import, and view imported past events cleanly in Past events and event detail.

## Review history
- **Code Review R1:** Caught missing payload fingerprint `409` on `import_requests`, OS file-picker `window.blur` stalling `MembersImportCard`, missing AC2 date assertion & `closeUp` defects, and missing `publishWrap` guard for imported past events. Fixed in `f558a5b`.
- **Code Review R2 (`f558a5b`):** Approved (`0` must-fix, `0` should-fix).
- **Design Review R1:** Caught `"Import from file"` pushing `"Send invitations"` below the 320×568 phone bottom bar, 4 error toasts > 30 chars, plain `<p role="status">` loading state, `/$chapter/settings/import` missing from `behindMore`, two competing primary buttons on one screen, and contradictory live-signup chrome on imported past events. All fixed in `99cc7d0`.
- **Design Review R2 (`99cc7d0`):** Approved (`0` must-fix, `0` should-fix, `0` axe-core WCAG 2.2 AA violations across 320/390/1440px).
- **Integration Delta Review (`775b845`):** Approved (`0` must-fix, `0` should-fix, `0` nits). Verified `0057_chapter_imports.sql` chained from `0056_file_links.sql`, `Q144`, `scheduled-events.tsx` preserving both `NA-74` `FileLinksCard` and `NA-73` historical event display, `settings-screen.tsx` CLS placement below `History` (above `SlackCard`), `crew-upgrade.test.ts` 0033 fixture seeding, and `e2e/na-73.spec.ts` adjustments without weakening any criterion.

## Checks & budgets
- `pnpm typecheck`, targeted ESLint/Prettier, `pnpm check` (`check:backlog`, `db:check`, `check:isolation` 337/337, `check:budgets`): PASS
- Shell bundle: `172.9 KB` of `180.0 KB` (`import-screen`: `5.1 KB`, `imports`: `1.6 KB`)
- Unit & Worker tests: `@nucleate/shared` 261/261 + `@nucleate/worker` 878/878 PASS
- Browser tests: `e2e/na-73.spec.ts` 4/4, `e2e/na-74.spec.ts` 4/4, `e2e/na-66.spec.ts` 11/11, `e2e/na-26.spec.ts` 22/22, `e2e:evidence` 2/2 (`0` `no close-up`)

## Open questions
- `Q144` in `docs/handoff/questions.md`

## Nits left for later
- `<ImportWaiting>` file-input placeholder is 8px shorter than the styled `<input type="file">` (`52px` vs `60px`).
