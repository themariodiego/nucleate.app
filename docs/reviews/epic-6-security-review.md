# Epic 6 · Security and privacy

**Initial verdict · return NA-50.** An independent reviewer read the complete Events diff from `ac6c18e` to `b0df92f`. The code and review used demo data. A high finding affected attendance access during the first-sign-in name step.

| Severity | Story | Finding and correction |
| --- | --- | --- |
| High | NA-50 and the NA-49 crew role | A redeemed membership still awaiting its display name could gain access to named attendance. The lead’s roster and management actions excluded that membership. Apply the first-sign-in rule in the crew transaction and give a lead a way to revoke a redeemed membership while protecting private contact details. See `apps/worker/src/chapter/chapter-store.ts:330`, `chapter-store.ts:648`, `chapter-store.ts:1135` and `apps/worker/src/chapter/event-wrap.ts:52`. |
| Medium | NA-48 | Event reminders in an open Home or Notifications view could disclose the former member’s registration after a shared-browser account change. Verify the expected recipient before showing the history or unread count. See `apps/web/src/notifications/notifications-card.tsx:173` and `notifications-screen.tsx:60`. |
| Medium | NA-47 | A stale approval-threshold form could write its original lead’s unsaved values under a successor lead’s identity. Bind the save to the member who opened the form and verify that member before showing private edits again. See `apps/web/src/settings/change.ts:75`, `packages/shared/src/settings.ts:92` and `apps/worker/src/chapter/chapter-store.ts:1461`. |
| Medium | NA-50 | Changing the chapter’s time zone can close the current check-in window. An open crew view could keep its old roster until another refresh. Cover the roster on a committed zone change and verify the current window. See `apps/worker/src/chapter/event-wrap.ts:14` and `apps/web/src/events/crew-access.ts:53`. |

The reviewer found no low issues. The inspected routes check chapter membership at the edge and inside the chapter store. Reminder data is scoped to its recipient at the Worker. Wrap-up publication and distinct crew XP awards share a transaction. The reviewer found no new committed credential.

## Independent review of the NA-50 correction

At `024a4bc` on `story/na-50`, the security reviewer closed the high attendance finding, both reminder and roster findings in the NA-50 correction, and the later low findings concerning membership management and recipient verification. The lead’s management list omits redeemed email addresses. The invitation reference is independent of the sign-in credential and rotates on a new grant. Removal checks the redemption inside the same transaction that writes a contact-free audit receipt.

Recipient-bound reads and writes cover the matching views after access loss. An unavailable individual notice triggers a separate membership check. An earlier visit’s success or failure cannot overwrite the current recipient’s state. The separate medium finding about approval settings remains with NA-47. Story QA and whole-epic re-review still precede release. [Story review](na-50-review.md)

## Independent review of the NA-47 correction

The security reviewer closed the approval-settings finding at `d0cc86d`. The chapter transaction checks the expected member and lead role before it writes settings or history. Returning to the tab covers private edits and history until the member is verified. The form and keyboard selection belong to the verified chapter and member. A delayed save cannot replace the shell’s current settings or leave a previous lead’s confirmation visible. The reviewer reported zero high, medium or low findings in this amendment. [NA-47 review](na-47-review.md)
