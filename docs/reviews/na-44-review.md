# NA-44 — See who needs help getting started

**Verdict — Send back.** Review of `f3a5265...4b663b0` found missing historical progress and problems with drafts, pending edits and keyboard focus.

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
