# NA-46 · Propose an event

**Approved for independent QA at `2b8644d`.** The code, design and privacy reviewers approved both member-bound proposal reads. Both acceptance criteria have browser coverage. There were no must-fix findings or nits. [Frozen change](https://github.com/themariodiego/nucleate.app/compare/7847fe4b14119540cc3a5cee916933bd3fd03b3d...2b8644d26a8cc3a41d8189298bcc01c95bb4a0fe)

| Criterion | Coverage |
| --- | --- |
| AC1 · Send a proposal with its title, goal, audience, rough date, needs and budget | An ordinary member submits all six fields, reloads the saved proposal and checks each value. [Proposal form](../../e2e/na-46.spec.ts#L5) |
| AC2 · See the proposal’s status and lead comments | The proposer reopens the saved detail and verifies its status, the lead’s name and the question. [Proposal status](../../e2e/na-46.spec.ts#L48) |
| Account switch · Keep both members’ private information and sessions separate | The browser tests cover a held proposal read, an account change in a second tab, the original draft and the replacement member’s own profile. The Worker tests cover member-bound list and detail responses and session-cookie behavior. [Two-tab cases](../../e2e/proposal-recovery.spec.ts#L149) · [Worker contracts](../../apps/worker/src/api/proposals.test.ts#L58) |

**Code and privacy.** The independent code reviewer approved both acceptance criteria with no findings. The static privacy reviewer found no high, medium or low issues. The chapter store looks up the active actor and checks the expected member inside the transaction before reading a list or a row and its comments. Both web requests carry the member identity, and the tab drops superseded replies. [List](../../apps/web/src/events/proposal-index.tsx#L55) · [Detail](../../apps/web/src/events/proposal-page.tsx#L42) · [Store](../../apps/worker/src/chapter/chapter-store.ts#L1376)

**Builder verification.** The factory passed 606 related unit and Worker tests, all four desktop and phone story cases, 28 proposal correction cases, 1,254 full unit and Worker tests, 1,070 browser cases and 220 isolation checks on `1d421bd`. On the first attempt a separate font-test server encountered an occupied temporary port. Its entire 140-case shard passed on a fresh runner at the same commit. The shell measured 175.3 KB and the proposal route 3.6 KB gzip. [Both attempts](https://github.com/themariodiego/nucleate.app/actions/runs/47607356826)

**Design.** At 390 × 844 and 1440 × 900, the reviewer exercised all six proposal fields, validation, failed submission and retry, status and lead comments. The verified original member’s focused link and draft selection returned, and the prior member’s detail stayed covered across an account change. The reviewer inspected 98 screenshots and found zero accessibility violations on the four ready screens at both widths.

**Should fix.** In proposal detail after an account change, “Your sign-in changed” has zero spacing below it before “This proposal is unavailable”. A spacing token would distinguish the heading from its explanation. Design approved with this follow-up. Code and privacy reported no additional findings. [Detail recovery](../../apps/web/src/events/proposal-page.tsx#L68)

**Independent checks.** On the reviewed commit, typecheck and lint passed and all 1,254 unit and Worker tests passed across 92 files. The eight hosted browser archives matched their SHA-256 digests and a separately generated list of 1,070 cases. All 685 desktop and 385 phone cases passed exactly once, with zero skipped, flaky or unexpected results. The backlog covered 30 of 30 Must Haves, migrations matched the schema on an empty database, all 220 isolation checks passed, and the production shell measured 175.3 KB gzip against 180 KB. [Independent run](https://github.com/themariodiego/nucleate.app/actions/runs/47611663076) · [Production checks](https://github.com/themariodiego/nucleate.app/actions/runs/47611663076/job/145967498868)

## Earlier review at `10c43af`

**Verdict — approved for QA at `10c43af`.** The owner-authorized correction preserved private drafts and submission outcomes across verified tab returns. Code and design reviewers independently approved the final list refresh, receipt and keyboard behavior. Both criteria have passing tests.

## First review at `cc4e6bf`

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

## Second review at `ef24947`

Both criterion tests passed review. AC1 checks all submitted values, including the full date and currency. AC2 checks the status and the lead’s comment as the owner. The builder’s full regression passed 389 browser cases.

### Must fix

- A tab whose chapter shell still identifies the former member can open that member’s private draft after another tab switches the active account. The proposals read succeeds for the new member, but the form selects local storage using the old identity. Bind the read and draft display to the current, verified chapter member. Cover returning to the form in the original tab while a different account is signed in. See `apps/web/src/events/proposal-page.tsx`, line 162.
- When a keyboard submission receives 412 because the account changed, the focused form disappears and focus falls to the document body. Focus the replacement recovery control and associate the explanation with it. Reproduced at both sizes using a real account switch. Screenshot `test-results/design/na-46/form-account-switch.phone.png`.

### Should fix

- An estimate above the allowed maximum currently gets decimal-precision advice even when its precision is correct. Explain the maximum in the chapter currency. See `apps/web/src/events/proposal-form.tsx`, line 50.
- Give the focused proposal link enough clearance above the status text in the member’s list. Screenshot `test-results/design/na-46/list-focus.phone.png`.

## Review after the second correction

AC1 verifies the six submitted fields after reload. AC2 verifies the owner can revisit the status and the lead’s comment. The corrected build passed 407 browser cases and 1,140 unit and Worker tests. The new draft privacy checks passed. Both reviewers returned the story before an approval regression.

### Must fix

- A submission that fails while the member is in another tab loses its failure message when the rechecked form mounts. Keep the outcome scoped to its requesting chapter, member and submission ID, and surface it when that member returns. See `apps/web/src/events/proposal-form.tsx`, line 115.
- When browser storage rejects a write, switching away and back discards a draft typed during this page visit. Retain the in-memory draft privately across the account check and show it only after confirming the same member and chapter. See `apps/web/src/events/proposal-page.tsx`, line 228.
- Returning to an unchanged account moves keyboard focus from Budget estimate to the heading. Restore the original field and caret when appropriate so the member can continue typing. Verified in full Chromium at 390 × 844 and 1440 × 900. Screenshot `test-results/design/NA-46/form-tab-return.phone.png`.
- After a currency change during keyboard submission, focus the revised budget field so its new currency and explanation are announced together. The reviewer observed focus on the heading at both widths. Screenshot `test-results/design/NA-46/form-currency-from-events.phone.png`.

The code reviewer also suggested removing a public, test-only wrapper around the budget parser. See `packages/shared/src/proposals.ts`, line 77. All implementation and review history is on `story/na-46`. The current evidence is from the builder. Independent QA has not started.

## Owner-approved correction at `b4089df`

Independent code review confirmed that AC1 verifies all six stored fields after reload and AC2 verifies the owner’s status and the lead’s comment and name. The builder’s seven checks passed on product commit `24bed04`, including 419 browser, 1,148 unit and Worker, and 201 isolation cases. The shell measured 178.7 KB. Twelve focused tab cases distinguished refused writes from committed writes with a lost reply.

The independent design reviewer approved the events list, event detail, private proposals list, form and detail, sign-in and demo inbox at 390 × 844 and 1440 × 900. They exercised all four statuses, comments, validation, submission, retry, draft recovery, currency changes, account changes and keyboard use. One nonblocking suggestion remains: prevent Enter from adding a hard line break to a title. Screenshot `test-results/design/na-46/form-title-enter.phone.png`.

**Required receipt correction.** When the member submits and immediately opens Your proposals, the list can load before the write commits. The form’s success handler then exits on unmount and the list stays stale. Refresh that member’s active list after the confirmation and verify with a held pre-commit request. See `apps/web/src/events/proposal-form.tsx:135`.

**Related suggestion.** If the same member switches tabs during a successful submission, show a receipt and link without moving their keyboard focus or overwriting newer edits. See `apps/web/src/events/proposal-form.tsx:134`.

## Final review of the delayed receipt and visible focus

Code review approved `727752f`. A confirmed submission refreshes the submitting member’s mounted list through the authenticated chapter read. A returning member sees the receipt and link alongside their newer draft. Tests distinguish a write refused before commit from a successful write whose reply was lost.

Design review of a 30-item list at `727752f` found a remaining keyboard issue. During verification the page shortened and scrolled to the top. The correct link regained DOM focus but was more than 2,800 pixels below the viewport. The fix at `10c43af` brings a restored link into view and preserves a different control and scroll position deliberately chosen by the member. On both a real tab return and a delayed receipt, the independent design reviewer saw the full 2-pixel focus ring before the next keypress at 390 × 844 and 1440 × 900. Screenshots are in `test-results/design/na-46-visibility/`.

The independent code reviewer approved the final revision. AC1 submits all six fields and verifies their saved values after reload. AC2 verifies status, lead attribution and comment. On a delayed submission, the member’s list receives the new proposal without a reload. Only the title-field line-break suggestion remains nonblocking.

| Independent check on `10c43af` | Result |
| --- | --- |
| Types and lint | Passed |
| Related tests and desktop/phone criterion cases | 573 and 4 passed |
| Full unit and Worker suite | 1,148 passed |
| Full browser suite | 431 passed in 52.7 minutes |
| Backlog, migrations, isolation and build budgets | Passed, including 201 isolation cases |
| Shell and lazy proposal route | 178.7 KB of 180 KB and 4.7 KB of 60 KB |
