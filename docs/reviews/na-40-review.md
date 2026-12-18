# Review — NA-40 (Story 4.5: Find anything)

**Branch:** `story/na-40` (`a21b329..e7026d5`)  
**Date:** 2026-12-17  
**Outcome:** **Approved → In QA** (Round 2: 0 Must-fix, 0 Should-fix, 0 Nits)

## Round 1 (`6ae7929`)
- **Code Review:** `Changes requested` — 2 Must-fixes (`useTabMember` missing `beforeCover` / post-flight `guard.ticket()` / stale `status` on tab return; `?q=` > 100 chars 400 loop & route sync) + 6 Should-fixes (per-group and per-destination `closeUp(...)` in `e2e/na-40.spec.ts`, `can(actor, 'edit-event-drafts', ...)` in `search.ts`, standalone isolation probes, modular file split) + Nits.
- **Design Review:** `Changes requested` — 2 Must-fixes (off-token low-contrast placeholder clipping at 320px/390px; side-by-side `Clear` button shrinking label/input by 99px + duplicate native search cancel icon) + 4 Should-fixes (`rounded-field` skeleton, deduplicated copy, `PersonRow` `-mt-8` focus spacing, landmark for header `Search`/`Feedback`) + Nits.

## Round 2 (`e7026d5`)
- **Code Review:** **Approved** — 0 Must-fix, 0 Should-fix, 0 Nits. Verified `beforeCover` timer/request cancellation, pre-flight `guard.ticket()`, tab-return status reconciliation + browser test, `initialQuery` clamping and external route sync, `can()` permission check, standalone isolation probes, server `upcoming` flag, and tightened `e2e/na-40.spec.ts` close-ups.
- **Design Review:** **Approved** — 0 Must-fix, 0 Should-fix, 0 Nits. Re-checked screenshots at 320×568, 390×844, and 1440×900 across empty/idle, live results, all 4 groups, no-results, initial `?q=` loading, `<nav aria-label="Chapter tools">` with `aria-[current]` underline cue and 99+ unread bell clearance, keyboard Tab order, and 0 axe violations.
