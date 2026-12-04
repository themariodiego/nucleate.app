# NA-47 · Approve or decline a proposal

## Gate correction · independent approval

**Code, design and security approved the gate correction at `d0cc86d`.** The reviewed product is `a180b95`. Only the board handoff distinguishes these commits.

- AC1 verifies the waiting queue and recorded question, a proposer-visible reason for decline, and approval of another proposal. AC2 opens the private draft as its proposer and verifies the owner and editable description. AC3 shows the initial lead cannot approve twice and the draft is available after the second distinct approval.
- The design reviewer verified the exact backward selection in both the proposal message and draft Location. Typing replaced the selected word, and Tab advanced to Approve or Audience. The focused threshold also recovered after an announced failure and a successful keyboard retry. An account switch removed the original lead’s settled confirmation. At both sizes, a verified lead returned to the same expanded history entry or to the History heading when the entry had aged out.
- The chapter name and accent now follow the latest verified settings. A delayed older save cannot overwrite a newer heading, accent or receipt. The Worker validates the active expected lead inside the transaction before changing settings or audit history. Security reported no high, medium or low finding. Captures from the final independent design review are under `test-results/design/NA-47-gate-r2/`.
- The code reviewer suggested narrowing the focus helper’s state parameter. The combined Events branches use its denied state in the notification controls. The rehearsal exercised the shared helper in the recipient, registration and Settings screens.

The independent clean installation passed `pnpm typecheck`, `pnpm lint`, all 1,221 unit and Worker tests, and `pnpm check`, including migrations, 220 isolation cases and production bundle budgets. All 636 browser cases passed, covering 467 desktop and 169 phone cases. The recorded test identities match the complete inventory with zero skipped, flaky or unexpected results. Two attempts on the development machine exhausted its capacity to start processes. The successful GitHub runner checked out the same reviewed revision. [Independent regression](https://github.com/themariodiego/nucleate.app/actions/runs/47333078625)

## Earlier review findings

| Criterion | Review |
| --- | --- |
| Lead queue and decisions | AC1 demonstrates asking, declining with a reason and approving an initially waiting proposal. It misses a question asked by the second lead after the first has approved. |
| Approval creates a private draft owned by the proposer | AC2 changes to the proposer’s account, opens the resulting draft and checks its owner and editable description. |
| An estimate above the chapter limit needs a second lead | AC3 checks both decision statuses and distinct leads. It must also show that the proposer cannot open a draft after the first approval and can open it after the second. |

## First review

### Must fix

- **Questions during second approval.** A lead reviewing a proposal that already has one approval cannot ask for clarification. The store rejects the question and the review hides the action. Allow the question, retain the first approval and still require a different lead. See `apps/worker/src/chapter/event-planning.ts:115`.
- **Newer edits are discarded.** Saving “North hall” and then typing “West hall” while the save is pending restores “North hall” when the response arrives. A stale-version refusal also clears the whole editable draft. Preserve newer text and let the member reconcile conflicting edits. Exercise both with a held response. See `apps/web/src/events/planning-page.tsx:71` and the phone screenshots `draft-edit-during-save` and `draft-edit-after-save`.
- **Reload recovery.** Reloading loses the unsent review message, direct-draft title and unsaved event edits. Restore them only for the verified member, chapter and resource. See `apps/web/src/events/planning-page.tsx:56`.
- **Lost question receipt.** If a question commits and its reply is lost, the suggested retry resends the same question against the new version, adding it twice. Reconcile the original write and prove there is exactly one comment. See `apps/web/src/events/planning-page.tsx:98`.
- **Settings conflict.** A concurrent currency change remounts the settings form on a stale save. The chapter name or XP values a lead was editing are lost. Preserve independent edits when reconciling the currency and threshold. See `apps/web/src/settings/settings-screen.tsx:38`.
- **Over-budget evidence.** In AC3, show the proposer’s drafts before and after the second lead’s decision. See `e2e/na-47.spec.ts:132`.
- **Keyboard outcome.** Asking, declining, recording first approval and saving a draft all leave keyboard focus on the document body. Save also jumps to the top and leaves its confirmation below the phone viewport. Preserve the activating control or focus the visible result. See `draft-save-viewport.phone.png` and `decline-result-viewport.desktop.png`.
- **Long names.** A valid 60-character unbroken proposer or owner name widens a 390-pixel document to 885 pixels. Wrap it in the review and editor. See `proposer-long-name.phone.png` and `draft-long-owner.phone.png`.
- **Expired session.** Returning to a review after session expiry shows a load error and an ineffective retry. Give the member a sign-in link that returns to the review. See `review-expired-retry.phone.png`.
- **Loading and pending approval.** Review footer links move down by about one screen when the details arrive. Reserve space while loading and show which decision is being recorded. See `review-loading.phone.png`, `review-waiting.phone.png` and `decision-pending.desktop.png`.

### Should fix

- Reject a direct-draft creation that reuses the same submission ID with a different title. See `apps/worker/src/chapter/event-planning.ts:158`.
- Frame the selected title in the waiting queue. The current AC1 close-up shows a goal both proposals share. See `e2e/na-47.spec.ts:56`.
- Associate the missing-message error with the field, focus it and clear the error once corrected. Explain that both questions and declines need a message. See `message-error-after-entry.phone.png`.
- When DKK input has three decimal places, explain the two-digit precision limit. See `settings-invalid.phone.png`.

### Nit

Remove the trailing period from the unavailable-review heading. See `review-unavailable.phone.png`.

Design inspected Events, the waiting queue, decisions, the proposer’s view, the draft list and editor, publication and chapter settings at 390 × 844 and 1440 × 900. It exercised keyboard operation, loading, empty and failed reads, validation, expiry and two-lead approval. The screenshots are under `test-results/design/na-47/`.

## Review of the first correction

The corrected build passed 508 distinct browser cases, 1,181 unit and Worker tests and 215 chapter-isolation checks on `e664895`. AC1 now identifies the selected proposal and proves all three decisions. AC2 opens the editable draft as the proposer. AC3 shows an empty draft list after the first approval and the available draft after the second distinct lead approves.

### Must fix

- A lead can publish a draft while its owner is editing. The owner's next save then conflicts, but the published view hides both the unsent values and the conflict message. Identify the publication and keep unsent values available to copy, including on reload. See `apps/web/src/events/draft-editor.tsx:113`.
- Saving a new chapter currency and amount can clear a newer amount entered before the response returns. Saving JPY 100 and then typing 125 in JPY must leave 125 editable when the 100 receipt arrives. See `apps/web/src/settings/settings-form.tsx:84`.
- Saving a complete draft whose end is before its start produces a generic publication checklist and leaves focus on Save draft. Mark Ends at invalid, explain that it must follow the start, and focus it. See `test-results/design/na-47-r1/invalid-end-time.phone.png` and its desktop counterpart.
- Pressing Enter on Use my edits removes the focused button, drops keyboard focus to the document body and leaves no indication that a save is needed. Move focus to Save draft and announce the unsaved selection. See `test-results/design/na-47-r1/draft-conflict-feedback.phone.png` and `draft-after-use-edits.phone.png`.

### Should fix

- Normalize accepted time instants before comparing a retried draft save. The forms `12:00:00Z` and `12:00:00.000Z` represent the same instant. See `apps/worker/src/chapter/event-planning.ts:211`.
- A proposal decision between the first HTTP snapshot and subscription can leave the proposer's list or detail showing old information. Use the first-subscription reconciliation on both screens. See `apps/web/src/events/proposal-page.tsx:37`.
- Keep the decision/threshold and draft publication/recovery changes separately identifiable in the history and review notes. The story, including the direct-draft work assigned by Q10, exceeds 2,500 added lines outside snapshots and tracking.
- Show both the saved and locally edited values together during a conflict and offer a way to choose the saved value. On a phone the local value otherwise sits outside the viewport while the saved value is displayed. See `draft-conflict-feedback.phone.png`.
- Wrap the editable draft title so the owner can read a long title as it changes. See `draft-long-title.phone.png` and `draft-long-title.desktop.png`.

Both reviews reported no nits. The design reviewer inspected the lead and member flows, settings, publication, failure and retry, and keyboard and conflict recovery at 390 × 844 and 1440 × 900.

## Re-review of the second correction

The corrected build on `6eea62a` passed 35 focused browser cases, 1,181 unit and Worker tests, 520 full browser cases and 215 isolation tests. Design approved the corrected behavior at both sizes. The reviewer verified that invalid chronology focuses Ends at and explains its error, both conflict choices focus Save draft and announce the result, and the owner can select private unsent edits when another lead publishes and recover them after reload.

Code review confirmed all three criteria, equivalent-instant retries, first-subscription and reconnect updates on the proposer's list and detail, and preservation of later edits to the currency being saved. One overlapping settings case still needs an amendment. A lead who opened Settings in DKK submits only a chapter-name change after another lead changed the currency to JPY. While the name save is pending, the first lead explicitly chooses EUR and enters 125. The JPY response can discard both newer values. Preserve the explicit choice and amount, and verify that the next save persists EUR 125. See `apps/web/src/settings/settings-form.tsx:85`.

Two non-blocking design notes remain. Long draft titles wrap, but Enter also inserts a hard line break. The published-event recovery label “Your edit to Who is it for?” could instead use the existing audience heading as part of its accessible name. See the phone and desktop captures `editable-title-enter` and `published-local-selected` under `test-results/design/na-47-r2/`.

## Final amendment and independent review

The held-response regression reproduced the last settings issue on the earlier revision. A lead saved only the chapter name while another lead's JPY settings were current. When the first lead chose EUR and entered a new limit before the name-save response arrived, the response discarded those edits. The amended merge keeps an explicit currency and amount entered after submission. The next save persists both through reload. Six focused desktop and phone cases and 33 Settings unit and Worker tests passed during the amendment.

The independent code reviewer approved `a589e76`. AC1 covers the waiting queue, a question, the proposer's view of the decline reason and approval. AC2 confirms the proposer can open and edit the resulting draft. AC3 verifies two different leads are required above the chapter threshold. The reviewer found no remaining code issues.

The independent design reviewer checked the overlapping save at both widths on the same revision. A second lead saved JPY 80. The first lead's name-only save retained focus and the EUR 125.50 just entered. The form identified both unsaved settings, and a second save persisted them through reload. Design approved with the two previously recorded optional notes about the title field and published-recovery label. The final phone and desktop captures are under `test-results/design/na-47-r2/name-save-*`.

The builder recorded three fresh private acceptance films on the final revision, with all 15 captioned steps and 36 sampled phone-width frames. The independent QA stage records the versions for the gallery.

## Final independent verification on `a589e76`

| Check | Result |
| --- | --- |
| Types, lint and formatting | Passed. |
| Related tests | 671 passed across 51 files. |
| Story browser checks | All nine cases in the story specification passed, including the three criteria on desktop and phone. |
| Unit and Worker tests | 1,181 passed across 84 files. |
| Full browser suite | 522 passed, comprising 410 desktop and 112 phone cases. The eight groups matched every test in the unsharded listing, with zero skipped, flaky or unexpected cases. |
| Backlog, migrations and isolation | Passed, including 215 chapter-isolation checks. |
| Production and preview builds | Passed. The compressed shell was 176.6 KB of 180 KB. The planning, Settings and task routes measured 5.0, 4.3 and 9.5 KB respectively, each with a 60 KB budget. |

## Gate correction · first independent review

**Returned for same-member recovery at `1adc67d`.** Code review confirmed all three acceptance criteria, including distinct approvals and the proposer’s ownership of the resulting editable draft. Design review inspected both 390 × 844 and 1440 × 900, including field-specific draft publication errors, conflict resolution and the published event. The security reviewer closed the medium approval-threshold finding. The Worker verifies the active chapter member and lead authority inside the settings transaction, before either settings or history changes. A budget or currency write without an expected actor receives 400 and a mismatched actor receives 412. Other supported callers retain their response shapes. The builder passed 1,221 unit and Worker cases, 620 browsers (459 desktop and 161 phone) and 220 isolation cases at `80c52ff`.

- **Must fix · Settings receipt and chapter appearance.** When the lead returns before a successful save response, verification can restore the new form values while the chapter heading and accent in the shell still use the old values. Apply the verified name and accent to the shell and test a held response through the account-bound flow. See `apps/web/src/settings/use-settings.ts:61`.
- **Must fix · Return to an edited field.** The proposal decision’s message caret resets, and the draft editor loses focus from Location after a same-member tab return. The next Tab lands on Title. Preserve the original control and selection after verification at both widths. See `test-results/design/NA-47-gate/phone/focus-draft-first-tab.png` and `desktop/focus-review-return.png`.
- **Must fix · Failed settings check.** A failing member check removes the threshold input and leaves keyboard focus on the document body. Announce the failure, focus Try again when the removed control held focus, and restore that lead’s field after successful retry. See `test-results/design/NA-47-gate/phone/focus-settings-error.png`.
- **Should fix · History and messages.** Preserve how far the verified lead expanded audit history and their place in it. Clear a settled Settings confirmation when the form is covered so it cannot appear on a successor lead’s changed-account screen. See `apps/web/src/settings/settings-screen.tsx:98` and `test-results/design/NA-47-gate/desktop/settled-receipt-other-lead.png`.

The two original gate findings have corresponding improvements. Independent re-review and a new QA recording remain before integration.
