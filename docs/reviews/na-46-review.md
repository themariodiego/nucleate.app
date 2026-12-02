# NA-46 · Propose an event

**Verdict — returned to In Progress.** Independent code and design review found two must-fix issues on `cc4e6bf`.

| Criterion | Coverage |
| --- | --- |
| Propose an event with six requested fields | AC1 submits all six fields as an ordinary member and checks the saved values after reload. |
| See the proposal status and lead comments | AC2 opens a saved proposal as its owner and checks the status, lead’s name, and comment. |

## Must fix

- When a session expires during editing, submission returns 401. The form only offers another attempt, which will fail until the member signs in. Offer sign-in, preserve the draft for the returning member and cover the recovery in the browser. See `apps/web/src/events/proposal-form.tsx`, line 102.
- A valid, unbroken 60-character lead name overflows the comment card at both widths and increases the 390 px page width to 536 px. Wrap the full name within the row. Screenshot `test-results/design/NA-46/detail-long-author.phone.png`.

## Should fix

- Offer sign-in on 401 for the proposal list and detail as well. See `apps/web/src/events/proposal-page.tsx`, line 150.
- Assert the saved rough date’s full machine-readable year, month and day in AC1. See `e2e/na-46.spec.ts`, line 39.
- Reserve space in the loading layouts for navigation, status and comments. The blank form grew 60 px on load, the one-row list grew 28 px and the detail card grew 83 px. Screenshots `test-results/design/NA-46/form-skeleton.desktop.png` and `form-ready.desktop.png`.
- State the allowed precision on an invalid estimate, with an example for the selected currency. A DKK value of 100.123 currently gets a general estimate prompt. Screenshot `test-results/design/NA-46/form-budget-error.phone.png`.
- Use the guide’s reading line height for long goals, needs and comments. Screenshot `test-results/design/NA-46/detail-long-text.phone.png`.
- Let long title and audience inputs wrap so the member can check them on a phone. Screenshot `test-results/design/NA-46/form-long-title.phone.png`.

The design reviewer checked Events, event detail, proposal creation, the member’s list and proposal detail at 390 × 844 and 1440 × 900. The builder’s full 377-case regression passed on `8b6fe6b`. This review returned the story before the approval regression.
