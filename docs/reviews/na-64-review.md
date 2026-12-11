# Review 1 — NA-64 (Story 10.1: Send feedback about the app)

- **Branch:** `story/na-64` (base `68900dd`, reviewed head `f9c4ada`)
- **Date:** 2026-12-11
- **Verdict:** send back (code reviewer: send back, 1 must-fix; design reviewer: approve, 0 must-fix)

## Criteria → tests
- AC1: ok — `AC1: on every screen I can open Feedback, choose problem, idea or praise, and write @phone` (`e2e/na-64.spec.ts:62`)
- AC2: ok — `AC2: the page I was on and the app version are attached for me @phone` (`e2e/na-64.spec.ts:122`)
- AC3: ok — `AC3: I can see my past feedback and its status @phone` (`e2e/na-64.spec.ts:170`)

## Must-fix
1. `apps/web/src/feedback/feedback-screen.tsx:85-91` — `headingRef` depends on `[heading]` (a fresh `{ ref, tabIndex }` object on every render of `useTitleTakesKeyboard()`), so arriving via the footer `Feedback` link (`state={{ pressed: true }}`) re-runs `h1.focus()` on every re-render and pulls keyboard focus off `Send feedback` and `Message`. Destructure `const { ref: titleRef, tabIndex: titleTabIndex } = useTitleTakesKeyboard()` and depend on `[titleRef]`.

## Should-fix
- `e2e/na-64.spec.ts:137-139` — AC1 step 4 calls `closeUp(list)` on 3 rows (~340–400px tall, exceeding 448×192px); frame a single row or split Problem and Praise into separate steps so QA videos get clean close-ups.
- `e2e/na-64.spec.ts:242` — Navigate via `feedbackLink(page).click()` before testing submit/in-flight-typing focus so `TitleTakesKeyboard` is exercised.
- `e2e/na-64.spec.ts:383-404` — Add an async retry focus test where the reader moves focus away before the held retry answers.
- `/alpha/feedback`, loading skeleton (`feedback-screen.tsx`) & inset boxes (`feedback-form.tsx`, `feedback-screen.tsx`) — Shape skeleton closer to the loaded form and add `border border-line` on `Attached automatically` / `Reply from leads`.

## Nits
- `packages/shared/src/feedback.ts:94` — Constrain `feedbackDraftSchema.submissionId` to `z.union([z.literal(''), z.uuid()])`.
- `apps/worker/src/isolation.test.ts:485-493` — Store the server-generated feedback item `id` in `ofBeta.feedback`.
- `/alpha/feedback` — Change `"Up to 2000 characters."` to `"Up to 2000 letters."`.

---

# Review 2 — NA-64 (Story 10.1: Send feedback about the app)

- **Branch:** `story/na-64` (delta `79ac1c7...55d36fa`)
- **Date:** 2026-12-11
- **Verdict:** approve (code reviewer: approve, 0 must-fix, 0 should-fix; design reviewer: approve, 0 must-fix)

## Checks on reviewed head (`55d36fa`)
- `tsc --noEmit`: pass · `eslint` & `prettier`: pass · `vitest` (feedback + isolation): 291/291 pass · `check:budgets`: pass (shell `179.7 KB / 180 KB`) · `e2e/na-64.spec.ts`: 10/10 pass · `e2e:evidence` AC1–AC3: 3/3 pass with 0 `no close-up` annotations.

## Nits
- `docs/handoff/questions.md:20-22` — Q135 says "story 10.3" where maintainer escalation is story 10.2 (NA-65).
