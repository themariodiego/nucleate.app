# NA-49 · Run the event as a crew

**Approved for QA.** Both reviewers approved the final product commit `f80c5a3`. The final review and verification results appear below.

| Criterion | Review |
| --- | --- |
| The event owner adds roles and members claim them | AC1 verifies the assignment from both the owner's and the member's accounts. |
| Event checklist tasks appear on the board linked to the event | AC2 verifies both generated cards on the Board and follows their links to the event. |
| Planned and spent amounts are totaled against the approved estimate | AC3 approves a proposal, publishes its event, records two lines and verifies the totals and remaining budget after reload. |

## First independent review

### Must fix

- **Inactive crew on future events.** A member who is paused or removed keeps a future crew role occupied. Release the assignment so an active replacement can claim it. Preserve historical assignments. See `apps/worker/src/chapter/crew.ts:82`.
- **Budget drafts.** Choosing Edit on one line immediately replaces any unsaved new line or edits to a different line, including the copy saved for reload. Preserve those edits across row changes or offer an explicit choice before discarding them. See `apps/web/src/events/crew-forms.tsx:122`.
- **Board evidence.** Assert that both generated task cards are visible on the board and that each links to this event. See `e2e/na-49.spec.ts:40`.
- **Event links.** A valid long, unbroken event name extends beyond a Board column and widens a 390-pixel page to 441 pixels. A short name such as “Q&A” yields a 32 × 44-pixel target. Wrap long titles and keep the target at least 44 × 44 pixels on the Board and task detail. See `long-event-board-phone.png`, `long-event-task-phone.png` and `short-event-board-phone.png`.
- **Crew member names.** A valid unbroken name on a claimed role widens the phone page to 465 pixels. Wrap the full name and keep its focus ring within the row. See `long-member-name-phone.png` and its desktop counterpart.
- **Tab return.** When the owner leaves with Edit Room hire focused, re-verification drops focus and returns the screen to the top. The next Tab goes to the event title. Restore the row and its visible focus after verifying the same member. See `budget-edit-focus-before-return-phone.png` and `budget-edit-focus-after-return-phone.png`.
- **Type weight.** Crew role names, template, budget lines and the spending total render bold. Follow the Regular weight in the design guide and use the type scale and spacing for emphasis. See `role-focus-phone.png` and `budget-over-desktop.png`.

### Should fix

- Give the Edit, Cancel and Board controls stable focus targets for the same verified member, including where there are several editable rows. See `apps/web/src/events/crew-access.ts:19`.
- Reuse the same currency parser, precision, formatting and maximum for proposals and crew budget entries. Maintain route-level loading and existing validation semantics. See `packages/shared/src/crew.ts:38`.
- Include each line's planned and spent amounts in its recording close-up. See `e2e/na-49.spec.ts:87`.
- Reserve the crew section geometry on load and during verification to protect scroll position. See `crew-loading-phone.png` and `owner-empty-phone.png`.
- Add an All events link on the unavailable crew screen. See `unavailable-phone.png`.

### Nit

Give a currency-specific precision example when a budget amount is invalid. See `budget-invalid-phone.png`.

Design inspected event detail, the crew views for owners and members, the Board and checklist task detail at 390 × 844 and 1440 × 900. Its independent screenshots are under `test-results/design/na-49/`.

## Review of the first correction

All three criteria have direct browser evidence. AC1 shows role creation, claim and the owner's view, alongside Worker and upgrade coverage for inactive holders. AC2 now checks both event links on the Board. AC3 verifies each planned and spent amount and the combined balance against a real approved proposal. The build passed 558 browser cases, 1,199 unit and Worker tests and 220 isolation checks on `365ee69`.

### Must fix

- **Concurrent edits to one budget line.** If another tab changes the same line, the list updates but the editor continues using its old baseline on every retry. Choosing Edit on that line returns early because its ID matches. An owner has to cancel and retype the changes, including after reload. Preserve local edits and provide a way to reconcile them with the current values. Cover two tabs editing different fields of the same line. See `apps/web/src/events/crew-forms.tsx:145`.
- **Row-switch confirmation.** With an ordinary label such as “Refreshments for event volunteers”, the discard-and-edit button is 476 pixels wide in a 318-pixel phone column and can also extend beyond the desktop card. Let its complete label and focus ring fit both layouts. See `test-results/design/na-49-r1/budget-switch-everyday-phone.png` and its desktop counterpart.

### Should fix

Keep validation feedback after a verified owner returns to the tab. In the current build, an invalid DKK amount of `1.111` and the field's focus are restored, but its error and invalid state disappear before the owner changes it. See `invalid-before-return-phone.png` and `invalid-after-return-phone.png`.

Code and design reported no nits. Design verified the original long event and member names, minimum target dimensions, type weight, keyboard and scroll recovery, missing-event navigation and DKK, JPY and KWD amount handling at both widths.

## Re-review of the second correction

The new tests reproduced conflicting edits by two owner tabs. The second correction preserves the other tab’s stored changes until the verified owner chooses and saves a version, including across reload. All 566 cases passed in the final browser run on `eddcd37`, alongside 1,203 unit and Worker tests and 220 isolation cases. An earlier attempt at one group encountered a GitHub 503 looking up a historical workflow; all 79 cases in that group passed on the unchanged revision when GitHub responded.

Code review confirmed all three criteria and identified one remaining case on creation. Add can commit and lose its reply. If another owner tab changes that newly created line before the first retries, the server returns a conflict. The creation draft has no original line for comparison and stays in an Add/retry loop after reload. Recognize the committed creation by its stable ID, leave the later changes intact and give the owner an accurate recovery outcome. See `apps/web/src/events/crew-budget-changes.ts:17`.

Design approved the confirmation wrapping, focus rings and restored validation at 390 × 844 and 1440 × 900. Both ways to resolve a conflict worked by keyboard. One optional improvement would focus the conflict notice if verification first discovers a conflict on return. The notice after Use my edits could also say “Save changes” to match the button. See `test-results/design/na-49-r2/return-to-changed-row-phone.png` and `conflict-keep-result-phone.png`.

## Final creation receipt

The red regression reproduced a successful Add whose reply was lost, followed by another tab renaming or editing that new line. An attempted recovery could repeatedly return a conflict after reload. The correction confirms the creation by its stable line ID in a verified member read, keeps the other tab's later saved values and distinguishes a request refused before it reached the Worker. If the owner typed new values while the request was pending, they can compare them and choose what to save.

The independent code reviewer approved `f80c5a3`, including original member scope, pre-commit refusal, post-commit lost acknowledgement, and the three criteria. The independent design reviewer approved the creation confirmation and new-input comparison at both widths. On the phone, Continue moved to an empty new budget field. With newer edits, the reviewer reconciled DKK 45.25 planned with the second tab's DKK 20.75 spent and verified that both remained on one line. See `test-results/design/na-49-r2/creation-confirmed-phone.png`, `creation-edit-choice-phone.png` and `creation-applied-phone.png`. No further findings on this amendment.

The refreshed private films on the same commit show the role assignment, each of the two Board cards linking to the event, and both budget lines' values. The summary shows DKK 150.30 planned and 120.20 spent against the approved 200.37, leaving DKK 80.17. The build's frame inspection checked each film at 390 pixels. Independent QA records the gallery versions.

### Independent verification on f80c5a3

| Check | Result |
| --- | --- |
| TypeScript and lint | Both passed |
| Related tests | 687 passed |
| Story acceptance | 6 desktop and phone cases passed |
| Full unit and Worker suite | 1,206 passed |
| Full browser suite | 435 desktop and 137 phone cases passed across eight shards, matching the unsharded list. Zero skipped, flaky or unexpected results. |
| Repository checks | Passed, including 220 isolation tests, migrations, and bundle budgets. Shell 177.7 of 180 KB, crew route 5.8 of 60 KB. |
