# Review 1 — NA-62 (Story 9.3: Hold 1:1s)

- **Branch:** `story/na-62` (base `51bf273`, reviewed head `f7a6afd`)
- **Date:** 2026-12-11
- **Verdict:** send back (pre-merge fresh-eyes code R3 + design R2 approved the product code with 0 must-fix, 0 should-fix; integration review caught 7 `closeUp` targets wider than 448px on the `max-w-reading` 1:1 detail page that would fail QA phone readability)

## Criteria → tests
- AC1: ok — `AC1: a lead and a member can plan a 1:1 with a date and an agenda both can edit @phone` (`e2e/na-62.spec.ts:68`)
- AC2: ok — `AC2: notes are shared: both people see everything written there @phone` (`e2e/na-62.spec.ts:145`)
- AC3: ok — `AC3: an action item can be turned into a task @phone` (`e2e/na-62.spec.ts:193`)
- AC4: ok — `AC4: nobody else, including other leads, can open the 1:1 @phone` (`e2e/na-62.spec.ts:252`)

## Must-fix (blocking QA video readability)
1. `e2e/na-62.spec.ts:111,134,141,166,186,205,284` — On `/$chapter/growth/one-on-ones/$id` (`max-w-reading` = 720px, inner card 656px at 1280×720), `closeUp(...)` targets full-width 656px elements (`agenda`/`notes` textareas, date/privacy `<p>`, action item `<p>`, `1:1 not available` `<h1>`), exceeding the 448px close-up width limit (`e2e/support/film.ts:107-120`) and triggering `no close-up` (`large`). Fix so every AC1–AC4 step films cleanly with 0 `no close-up` notes and readable 390px frames.

## Nits (worth taking in the same pass)
- `packages/shared/src/one-on-ones.ts:17,27,40,50` — Use `z.strictObject` matching sibling Epic 9 schemas.
- `docs/handoff/questions.md:29` — Correct `eligiblePartnersFor` to `partnersFor`.

---

# Review 2 — NA-62 (Story 9.3: Hold 1:1s)

- **Branch:** `story/na-62` (delta `0ebfb21...31373ec`)
- **Date:** 2026-12-11
- **Verdict:** approve (code reviewer: approve, 0 must-fix, 0 should-fix, 0 nits; design reviewer: pre-merge R2 approved with 0 must-fix, 0 should-fix)

## Checks on reviewed head (`31373ec`)
- `tsc --noEmit`: pass · `eslint` & `prettier`: pass · `vitest` (one-on-ones): 11/11 pass · `e2e/na-62.spec.ts`: 9/9 pass · `e2e:evidence` AC1–AC4: 4/4 pass with 0 `no close-up` annotations.
