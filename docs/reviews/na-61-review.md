# Review 1 — NA-61 (Story 9.2: Set goals)

- **Branch:** `story/na-61` (base `bcf2132`, reviewed head `96646e8`)
- **Date:** 2026-12-11
- **Verdict:** send back (code reviewer: approve, 0 must-fix; design reviewer: send back, 1 must-fix)

## Criteria → tests
- AC1: ok — `AC1: I can write up to three goals for the season @phone` (`e2e/na-61.spec.ts:67`)
- AC2: ok — `AC2: For each goal I choose whether leads can see it @phone` (`e2e/na-61.spec.ts:148`)
- AC3: ok — `AC3: I can link a task to a goal and see my linked tasks under it @phone` (`e2e/na-61.spec.ts:213`)

## Must-fix
1. `/alpha/task/<id>`, filled goals card, 320×568 / 390×844 / 1440×900 — Goal link buttons break out of the card and clip off the right edge of the viewport (+367px at 320×568, +297px at 390×844, +325px past the card at 1440×900 for a 120-letter goal). `TaskGoalLink` puts `<Button wrapLabel>` inside `flex flex-wrap gap-8`, while `Button` sets `shrink-0` without `max-w-full` (and its inner span lacks `min-w-0`), so flex items size to max-content instead of wrapping. Constrain goal buttons to card width (`max-w-full` + `min-w-0` wrapping inside the label span, or `grid-cols-1` stack with `max-w-full`), with zero horizontal overflow at 320, 390, and 1440 (`test-results/design/na-61/task-goals-filled-390.png`, `test-results/design/na-61/task-goals-filled-320.png`, `test-results/design/na-61/task-goals-long-1440.png`).

## Should-fix
- `/alpha/growth/goals`, filled goal row — `Delete` wraps onto a second line even on 1440×900 desktop; tighten toggle proportions or align wrapped quiet buttons cleanly.
- `/alpha/growth/goals`, lead `Shared by members` card & member linked tasks — Make parent goal heading larger (`text-title-sm`) than nested linked task links (`text-body` / `text-body-sm`).
- `/alpha/growth`, loading to ready — Render `ToGoals` once Growth data resolves (inside `VerifiedPanel`) so it does not jump 223px down when `SharingCard` mounts.
- `/alpha/growth/goals`, loading state — Shape the loading skeleton closer to the goals list layout.
- `/alpha/growth/goals`, private visibility toggle — Keep icon/wording consistent so state and action never pull in opposite directions.

## Nits
- `apps/web/src/growth/goal-tasks.tsx:52` and `goal-item.tsx:65` — Wrap `linkSelected`, `toggleShare`, and `confirmDelete` loading cleanup in `try/finally`.
- `/alpha/growth/goals`, limit reached line — Prefer "three" and "Edit or delete one to make room." for one-word consistency.
- `/alpha/growth/goals`, linked task row — Trim extra gap before quiet `Unlink`.
