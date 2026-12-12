# Review — NA-67 (Story 10.4: Track partners and sponsors)

- **Branch:** `story/na-67`
- **Final reviewed commit:** `43f8d60` (built `f89c20f`, integrated `faaf17b`, shell headroom `60ca4f2`, polish `43f8d60`)
- **Verdict:** **Approved** (`In Review` → `In QA`)

## Fresh-eyes Code Review (R2 + Integration Delta)
- **Verdict:** Approve (`0` must-fix).
- **Criteria → tests:**
  - AC1 (`add an organisation with its contacts, what we are asking for and an owner`): `e2e/na-67.spec.ts:59-112` (`@phone`)
  - AC2 (`move it through Lead, Contacted, In conversation, Proposal, Committed and Lost`): `e2e/na-67.spec.ts:114-189` (`@phone`)
  - AC3 (`import organisations and contacts from a spreadsheet file and see a preview before anything is saved`): `e2e/na-67.spec.ts:191-252` (`@phone`)
  - AC4 (`each contact shows where we got their details, and I can delete a contact completely`): `e2e/na-67.spec.ts:254-322` (`@phone`)
  - AC5 (`members outside the partnerships team cannot open Partners`): `e2e/na-67.spec.ts:324-399` (`@phone`)
- **Verified:**
  - Migration cleanly re-sequenced to `0052_partners.sql` on top of `0051_feedback.sql` (`_journal.json`, `migrations.js`, `schema.ts`, `migration-fixtures.ts` all consistent).
  - Lead + Partnerships-team-only access (`404` for all others), RFC-4180 CSV/TSV import with preview and server-edge formula-prefix rejection, contact provenance + permanent hard delete + 24-month review warning, per-actor/per-kind idempotency keys.
  - Shell bundle reclaimed to `170.5 KB / 180 KB` via lazy `home-page` chunk; `MoreSheet` carries both `Chapter health` and `Partners` with 0 scroll at 320×568 (`e2e/na-26.spec.ts` 22/22 pass).
  - Review R2 polish applied in `43f8d60`: `'last contacted at'` header key fixed + unit-tested, `seq`-guarded non-revocation error toasts, `w-fit max-w-form` close-up framing (5/5 `e2e:evidence` videos with `0` `no close-up`).
- **Remaining non-blocking note:** Use the 4-card Home waiting placeholder as `<HomeScreen />` `<Suspense>` fallback in `apps/web/src/app.tsx` to avoid a cold-load skeleton jump (fold into Wave 2 integration / Epic 10 gate).

## Fresh-eyes Design Review
- **Verdict:** Approve (`0` must-fix).
- **Screens checked (320×568, 390×844, 1440×900):** `MoreSheet` (2-column `short:`, 0 scroll), `/alpha/partners` (loading, empty, filled, empty stage filter, error), `Add organisation` & `Import spreadsheet` sheets, `/alpha/partners/<id>` (loading, filled, stale warning, stage/owner select, not found, error), `Add contact` & `Delete contact` sheets, non-partnerships refusal screen, keyboard tabbing & reduced motion.
- **Should-fixes applied in `43f8d60`:** Flush `-mx-4 px-4 py-4` sheet bodies with hairline divider above sticky footer actions, `Back to Partners` capitalization, cleaner stale contact wrap.
