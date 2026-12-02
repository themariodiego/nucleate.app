# NA-47 · Approve or decline a proposal

**Verdict — send back for the first correction.** Independent code and design reviewers examined the changes from `422c138` to `e1a0fca`. The build passed 494 browser cases before review. Both reviewers found that a successful save can discard newer edits.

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
