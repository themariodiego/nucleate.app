# NA-44 — See who needs help getting started

**Verdict — Approved for QA.** Independent code and design review verified the second correction. All three acceptance criteria have passing tests.

| Criterion | Coverage |
| --- | --- |
| Lead changes the chapter checklist | AC1 changes the enabled steps, adds a custom step and checks completion from a member’s Home. |
| Show progress and time since joining | AC2 verifies the member’s completion count and join age. |
| Put members stuck for more than 14 days first | AC3 compares a stalled member with members who recently made progress or joined. |

## Must fix

- A lead opening the report can see an incomplete Claude step for a member who genuinely connected before onboarding tracking began and has not revisited Home. Reconcile recorded evidence of successful connections for the correct member and chapter. Use its historical time when determining inactivity and cover the lead reading the report first. Consent alone does not establish a connection. See `apps/worker/src/api/api.ts`, line 70.
- The custom-step draft and its retry ID disappear on reload or navigation. Preserve them for the current member and chapter until the successful add, including through a lost response. See `apps/web/src/onboarding-screen.tsx`, line 25.
- Pending checklist edits and a member ticking a custom step continue to show the old state until a server read completes. Show the pending state immediately. Retain the last accepted state for rollback, give a visible error on failure and reconcile with the server on success. Cover both delayed and refused writes. See `apps/web/src/onboarding-screen.tsx`, line 118, and `apps/web/src/onboarding-card.tsx`, line 38.
- Keyboard focus goes to the document body when a lead toggles a checkbox and when a member completes a custom step. Preserve focus during the write and move it to the completed step when the focused action goes away, while respecting a move to another control. The design reviewer reproduced both at 390 × 844 and 1440 × 900.

## Other findings

AC1’s close-up should include the unchecked control and the “Connect Claude” label together, so someone watching can identify the step. See `e2e/na-44.spec.ts`, line 29.

Keep the lead’s checkbox, reorder and add controls focused during the save. When a control disappears, choose a nearby destination only if focus was still on that control. Screenshots include `editor-after-keyboard-save-phone.png`, `home-custom-focus-phone.png` and `home-custom-complete-phone.png` under `test-results/design/NA-44/`.

Design also suggested reserving the Edit checklist disclosure’s height while the lead report loads. The Member progress heading moved 68 pixels at both tested widths. Give a pending custom step an explicit “Mark complete” control to distinguish completion from navigation. The builder’s initial handoff passed all 307 browser cases, 1,093 unit and Worker tests, and 183 isolation checks, with a 173.1 KB compressed shell.

## Second review

The independent reviewers inspected `674793e...5d5b9f7`. The builder passed all 1,099 unit and Worker tests, the complete 314-case browser inventory, 183 isolation checks and three recordings. The recorded correction preserves custom-step drafts, shows pending updates immediately and uses historical evidence of a real connection.

**Must fix**

- If the lead report records a member’s connection first, an open member Home never hears about the new mark. The later background write correctly sees that the step already exists, so it emits no event either. After the transaction commits, notify each member whose connection was first recorded. Cover the lead-first order with the member’s Home already open. See `apps/worker/src/chapter/chapter-store.ts`, line 1185.
- When a failed custom-step save removes its temporary row, focus falls to the document body if the lead moved to that row’s reorder control. Restore focus to the preserved input or Add step only if that disappearing row held focus. Both widths reproduced the issue. See `editor-row-focused-phone.png` and `editor-row-refused-phone.png` under `test-results/design/NA-44/review-5d5b9f7/`.
- With an empty custom-step title, Add step has the same black fill and white text as an enabled action. Apply the established unavailable-control styling, including hover and pressed states, while preserving the intentional keyboard behavior. See `editor-disabled-desktop.png` in the same folder.

The reviewer also suggested waiting for the successful custom-step PUT before reloading in AC1 and reserving the member row’s three text lines in the report skeleton. No other findings.

## Review of the second correction

Fresh code and design reviewers approved `3a332de...f60c091`. AC1 verifies lead configuration and a persisted member check-off, AC2 verifies progress and time since joining, and AC3 verifies the strictly-more-than-14-days order.

The lead-first connection write now informs the affected member after commit. An already-open Home updates without reloading. The lead editor also recovers focus when a failed add removes the focused row, preserves intentional navigation, and distinguishes an unavailable Add step from an enabled one. The reviewers also verified that the member-row skeleton reserves all three text lines and that the browser acceptance test waits for the completed save before reloading. Design inspected the lead’s More menu, report, editor, member Home and restricted management page at 390 × 844 and 1440 × 900.

There were no blocking findings or should-fix items. Design suggested a small vertical gap between the focused Mark complete control and its retry message.

On the reviewed head, typecheck and lint passed, as did 1,100 unit and Worker tests and all 318 browser cases (297 desktop, 21 phone). The backlog, database, 183 chapter-isolation checks and build budgets passed. The application shell used 173.7 KB of 180 KB.
