# NA-50 · Check people in and wrap up

**Changes requested at `e35364b`.** All three check-in, wrap-up and publication criteria have passing tests. Independent reviewers found that saves can complete out of order after verification, an explicit account mismatch can leave private input visible, and the keyboard can lose its place when the edited row returns.

| Criterion | Review |
| --- | --- |
| Crew can check people in from a phone on the event day | AC1 taps the attendee’s name in the phone project, uses Space on desktop and verifies the check after reload. |
| After the event the owner writes the turnout and lessons | AC2 records the headcount, what worked and what to change, then reads all three back after reload. |
| Publication awards crew XP and puts the event in the feed | AC3 verifies one 15 XP award for a member holding two roles and follows the feed link to the published lessons. |

## First independent code review

- **Must fix · Touch input.** Use the touch-enabled phone project to tap the attendee row, check the result and reload. Keep desktop keyboard coverage. See `e2e/na-50.spec.ts:25`.
- **Must fix · Attendance and cancellation.** A member can check in before the scheduled start, cancel the signup and disappear from the wrap-up count. Preserve recorded attendance when a reservation is cancelled, and test the sequence. See `apps/worker/src/chapter/event-wrap.ts:84`.
- **Must fix · Feedback receipts.** The wrap-up feedback notice on Home takes the reader to the crew route without acknowledging the notice. Follow the existing notification destination flow and verify the bell count after opening it. See `apps/web/src/notifications/notifications-card.tsx:82`.
- **Must fix · The roster deadline.** Computing the deadline from the phone clock can expose names after the scheduled cutoff on a slow clock or repeatedly re-read on a fast clock. Use the server’s timing and test both directions of skew. See `apps/web/src/events/crew-access.ts:62`.
- **Should fix · Pending check-in.** Show the requested value beside the attendee immediately, keep the saving state apparent, and restore the verified value with an error if the write fails. See `apps/web/src/events/event-wrap.tsx:35`.

## First independent design review

The reviewer inspected check-in, the private and published wrap-ups, recovery of another tab’s wording, Home, XP and notifications at 390 × 844 and 1440 × 900. The following issues reproduced at both sizes.

- **Must fix · Check-in closes.** If a focused attendee checkbox disappears when the event ends, returning to the tab leaves focus on the page body and the next Tab goes to the event link. Announce closure and put focus on that status. See `test-results/design/NA-50/after-check-in-close-next-tab.phone.png`.
- **Must fix · Another tab publishes.** When a private field disappears, focus the retained unpublished wording if present, or the published report. After explicitly discarding that draft, focus the published heading. See `after-other-owner-tab-publishes-tab.phone.png` and `after-discard.desktop.png` in the same directory.
- **Must fix · Failed publication followed by success elsewhere.** A confirmed report appears alongside a stale retry button. Discarding the private draft still leaves other crew actions disabled. Resolve that pending write on the server-confirmed report, keep different wording for the owner, and restore the remaining actions. See `wrap-private-draft-closed.phone.png` and `wrap-private-draft-discarded.desktop.png`.
- **Must fix · Invalid turnout.** A negative count produces only the browser’s generic format message. Provide a persistent inline message with the accepted whole-number range, linked to the field. See `wrap-format-error.phone.png`.

## Second independent review

The code reviewer approved all three criteria at `c6e78f6`. AC1 now taps the attendee’s name on a touch-enabled phone and checks the persisted result. Both reviewers verified the previously returned corrections. The design reviewer approved the story at 390 × 844 and 1440 × 900, including the notification destination, retained drafts and recovery after a failed action.

- **Must fix · A chapter date that starts after midnight.** On 6 September 2026 in America/Santiago, the local clock skips midnight. Before the first real instant of that date, the previous calculation can return a negative delay and make the crew screen unavailable. Derive the first real instant of the chapter date and cover both sides of the transition. See `apps/worker/src/chapter/event-wrap.ts:22`.
- **Must fix · Rejected check-in at the end of the event.** If a check-in write fails immediately before closing, the verified closed roster can leave an obsolete retry blocking the owner’s wrap-up fields. Resolve the expired write when the roster closes, retain a useful outcome message and let the owner write the wrap-up immediately. See `apps/web/src/events/crew-screen.tsx:146`.
- **Should fix · Open private draft.** After same-owner verification, restore the expanded state and focused control when the owner left with Discard this draft focused. The current version retains the wording but collapses the disclosure. See `test-results/design/NA-50-r1/retained-draft-after-tab-return.phone.png`.
- **Should fix · Validation layout.** Reserve two lines for either the turnout hint or its inline validation. Clearing the count currently moves the lesson fields and button up 18 pixels. See `test-results/design/NA-50-r1/count-error-during-edit.phone.png`.

The first correction’s factory passed 602 browser cases (450 desktop, 152 phone), all 1,211 unit and Worker tests, and 220 isolation tests on product `325bbb5`.

## Final independent review

Both reviewers checked the second correction on `22bdce9`. Only the board handoff differs from the tested product `f146aa3`.

- **Crew check-in.** AC1 taps the name on the actual touch-enabled phone project, uses Space on desktop, and verifies the checked state after reload. The chapter date opens at its own first real instant, including the skipped Santiago midnight. Attendance survives a later reservation cancellation, which continues to release the place.
- **Owner wrap-up.** The owner can immediately edit the headcount and both lessons at event close. An expired check-in retry gives way to the verified count. The tests distinguish refusals before commitment, lost successful replies and late responses. They check that a replacement member cannot see the former owner’s notice or wording.
- **Publication.** AC3 verifies one 15 XP award for two roles held by one person and opens the published lessons from the chapter feed. A separate owner tab’s wording remains available for comparison. The Home feedback notification acknowledges an open without consuming newer activity.

The design reviewer inspected closure with refused, lost and delayed check-in responses at 390 × 844 and 1440 × 900. In all four cases the closure notice received focus, the next Tab reached the verified headcount, and the owner could publish. The expanded private draft retained focus on Discard after returning to the tab. Showing the headcount error moved the lesson fields by zero pixels at both widths. Both reviewers reported no remaining findings. The final screenshots are under `test-results/design/NA-50-r2/`.

| Independent check on 22bdce9 | Result |
| --- | --- |
| TypeScript and lint | Both passed |
| Full unit and Worker suite | 1,216 passed across 89 files |
| Full browser suite | 454 desktop and 156 phone cases passed. The eight shards matched the full inventory. No skipped, flaky or unexpected results. |
| Repository checks | Backlog, migration replay, schema checks and 220 isolation tests passed. |
| Bundle budgets | Shell 178.2 of 180 KB. Crew route 7.6 of 60 KB. All routes passed. |

## Whole-epic gate correction · first re-review

**Returned for completion at `90e933f`.** All three story criteria passed review. The security reviewer confirmed the original high finding closed in the chapter store, along with recipient verification for reminders and fresh attendance verification after a chapter time-zone change. The capture of the past roster also verified its corrected wording. This review found the following remaining issues on the changed surfaces. The approval-setting finding is assigned to NA-47.

| Priority | Finding |
| --- | --- |
| Must fix | The unfinished-membership response includes a redeemed member’s email although the address-sharing exception applies only to pending invitations. Identify the redemption using a distinct opaque reference and omit its email. A stale confirmation for one redemption must never revoke a later one on the same member row. See `apps/worker/src/chapter/chapter-store.ts:629` and line 674. |
| Must fix | Record who removed an unfinished membership, its target member ID and the time in the same transaction. Retrying the original removal must create only one audit record. See `apps/worker/src/chapter/chapter-store.ts:690` and `docs/ARCHITECTURE.md:184`. |
| Must fix | A verified recipient who returns to email preferences before a pending save commits can see the former value indefinitely. Preserve or reconcile the write in the correct member’s view, even after the form unmounts. See `apps/web/src/notifications/notifications-screen.tsx:96`. |
| Must fix | Restore the focused reminder, preference or armed removal confirmation for the same verified member. Focus Reload page on account change. If the pending membership disappeared, choose an available People control. See `home-next-tab.phone.png`, `notifications-reminder-after-return.desktop.png` and `lead-removal-same-tab-return.phone.png`. |
| Must fix | Failed membership removal moves focus to Search and truncates the retry instruction in a phone toast. Keep the full error and a reachable retry action with the affected row at both widths. See `lead-removal-error.phone.png`. |
| Must fix | Loading the first-sign-in profile module shows a single word in the top left before the whole welcome card appears. Use the welcome view’s spacing, a card skeleton and an accessible loading status. See `first-signin-loading.phone.png` and `member-first-signin.phone.png`. |
| Should fix | Name the unfinished-membership list in its load error so it is distinct from the successfully loaded directory. See `lead-awaiting-list-read-failed.phone.png`. |

The screenshots are under `test-results/design/NA-50-gate/`. The first gate correction passed 620 browser cases and 1,217 unit and Worker tests. The full GitHub metadata shard passed on retry after a temporary 503. The three public story films from the first QA remain available while the correction is in progress.

## Whole-epic gate correction · second re-review

**Narrow management amendment required at `70205e6`.** The security reviewer closed the original three findings in scope and both management regressions. The lead’s response and audit omit redeemed emails. Revocation checks the exact redemption and records the actor, target and server time once. Both story reviewers confirmed the original acceptance criteria. The reminder and preference controls now recover focus on return, replacement accounts receive the reload action and the welcome form fits at 320 pixels.

- **Must fix · Identify the intended registration.** Two redeemed memberships display distinct UUIDs, but the invitation and welcome screens show neither reference. A lead cannot match an invitation to its management row. Provide the same non-secret reference in the invitation lifecycle, keep redeemed addresses private, and verify that two separate redemptions can be distinguished and that only the intended membership is revoked. See `apps/web/src/people/awaiting-name.tsx:93` and `test-results/design/NA-50-gate-r2/two-invitations-before-redemption.phone.png`.
- **Must fix · Visible focus.** With two pending rows on desktop, returning to Confirm removal puts focus below the viewport. A failed attempt similarly leaves its retry action and error off-screen. Restore the visible row and readable error without stealing focus from a lead who has moved elsewhere. See `second-confirm-after-return.desktop.png` and `removal-error-and-retry.desktop.png` in the same capture directory.
- **Should fix · Inbox focus.** If the focused notification was read elsewhere, focus a remaining unread item or the empty message on verified return. See `remaining-unread-after-tab-return.desktop.png` and `focused-reminder-read-elsewhere.phone.png`.
- **Low security finding · Definitive access denial.** A preference save that receives 401 or a chapter 404 should cover the previous recipient’s inbox and preferences just as it does for 412. See `apps/web/src/notifications/mail-preferences.tsx:62`.
- **Documentation.** Align the removal-audit description with the transaction, its contact-free contents and visibility. See `docs/ARCHITECTURE.md:201`.

## Whole-epic gate correction · third re-review

**Code approved. Design returned access-denial recovery at `3ca9066`.** The independent reviewers closed all earlier registration and focus findings. The lead could match both invitations to their welcome and People references, then revoke only the intended membership. Confirmation, retry and the complete inline error remained in view at 390 and 1440 pixels. A welcome form with a long address also fit at 320 pixels. The inbox now focuses the remaining unread item or its empty state after a focused notice is read elsewhere. All three original story criteria retained their automated proof.

- **Must fix · Recovery after sign-out or membership loss.** At both widths, the preference held keyboard focus when its save received a definitive refusal. The inbox covered its contents, then focus fell to the body. Tab skipped the retry action and retry repeated the error. A browser reload reached sign-in after session expiry or the membership-ended screen after removal. Offer that recovery from the app. Focus it when the disappearing control owned focus and preserve an intentional move to the bell or another control. See `test-results/design/NA-50-gate-r3/preference-denied-signed-out-next-tab.phone.png` and `preference-denied-removed-retry.desktop.png`.
- **Low · First denial on a recipient read.** Static review confirmed that a denied preference write covers the recipient’s bell, inbox and preference views even if an older successful count arrives later. When a live recipient GET receives the denial first, only that view rechecks. Apply the same invalidation to the matching chapter and recipient after a definitive read refusal. Keep the ordinary retry available for a service failure. See `apps/web/src/notifications/use-recipient.ts:28`.
- **Security.** No high or medium finding remains in the NA-50 correction. The invitation reference is independent of the credential. Removal verifies the lead and redemption inside the transaction and records a contact-free, idempotent receipt. NA-47 owns the separate chapter-settings finding.

The builder’s complete regression at `96406df` passed 642 browser cases (470 desktop and 172 phone), 1,224 unit and Worker tests and 220 isolation cases. The independent design review reproduced the recovery issue twice at both screen widths.

## Whole-epic gate correction · fourth re-review

**Design approved. Code review requested a correction in the notification-opening route at `515991b`.** The three original acceptance criteria remain covered by the touch check-in, persisted owner wrap-up and distinct crew XP and feed tests. The full factory passed all 660 browser cases on its first run, 1,226 unit and Worker tests and 220 isolation tests.

The design reviewer verified 390 × 844 and 1440 × 900. The app now offers a working, focused Sign in again, View chapter access or Reload page link as appropriate after a denied preference write or live read. A deliberately selected bell keeps focus. A stale successful response leaves private data covered. The same reviewer confirmed the notification module’s recovery, check-in, budgets and wrap-up publication. One phone polish item remains in `test-results/design/NA-50-gate-r4/recovery-save-removed.phone.png`: the focus outline can appear to underline the preceding sentence.

Security review closed the prior low finding for recipient-bound GETs. The bell, Home, inbox and preferences share a recipient-scoped terminal denial and retire outstanding responses. Temporary transport failures remain retryable.

- **Code must fix · Opening one notification.** The notice-opening POST handles an expired-session 401 or changed-recipient 412 locally, leaving the former bell count visible until its next read. Propagate a current definitive refusal to the matching membership. An individual notice can itself be missing, so a notice-level 404 alone does not establish that the person lost chapter access. Security review classed this pre-existing behavior on the moved route as low. See `apps/web/src/notifications/open-notification.tsx:44` and `e2e/playbook-notification.spec.ts:159`.
- **Should fix · Old preference refusal after a new sign-in.** A delayed failure from the old form can cover an independently verified visit by the same member. Invalidate from the request only when that refusal still belongs to the current visit. Cover both a genuine current refusal and an obsolete one. See `apps/web/src/notifications/mail-preferences.tsx:69`.

No high or medium finding remains in this part of the epic. The separate NA-47 threshold finding remains open.

## Whole-epic gate correction · fifth re-review

**Returned at `024a4bc`. Security review found no remaining high, medium or low issue in NA-50.** Opening a notice now clears an obsolete bell after a current 401 or 412. A missing individual notice triggers a membership check before it can affect the other views. Delayed writes respect a new visit by the same member. Code review confirmed the previous findings closed and the three original criteria covered. The seven builder checks passed on `12c1346`, including all 682 browser cases, 1,229 unit and Worker tests and 220 isolation cases.

Both independent story reviewers found a regression after opening a record from Home notification history. Returning to the same account can recreate the record screen. The note and evidence links in a task hand-in live in the component and can disappear. The design reviewer selected a word in a task comment, switched tabs, and tried to replace the selection after returning. On the direct route typing worked. On the notification route focus moved to the title, the selection reset and the typed replacement was lost. Cancel signup likewise lost focus on the event route. Preserve unsent fields, focus and selection for the verified original member while covering the record on a tab return or account change. See `apps/web/src/notifications/open-notification.tsx:110`, `apps/web/src/tasks/submit-form.tsx:29` and `test-results/design/NA-50-gate-r5/direct-continued-typing.desktop.png`.

A missing bookmarked reminder also offers Try again after the member’s chapter access is verified. That action returns the same missing-item result. Offer Open Notifications as the recovery. All observations reproduced at 390 × 844 and 1440 × 900. The previously requested recovery-link spacing passed.

NA-50 is In Progress with the correction on hold under the implement skill’s return limit. Q90 records the decision needed to resume. The independent NA-47 correction can proceed. The original public QA films remain available while the new build awaits review and QA.

The owner approved Q90 on 4 December. The destination correction is authorized to proceed through independent verification and publication after the active NA-47 correction. [Decision A49](../handoff/questions.md)

## Q90 correction · independent review of c15decd

**Return to the builder.** The check-in, wrap-up and crew award criteria retain coverage. AC1 taps an attendee on a phone and reads the saved check-in after reload. AC2 reads the headcount and both lessons back after reload. AC3 follows the published feed link and verifies that one member holding two roles earns one award.

- **Must fix · An expired notice belongs to the current visit.** A shared read can return an earlier visit’s missing-notice result before the new visit verifies its recipient. Require a current, recipient-bound check before displaying the expired message or inbox link. The existing test holds a single visit. Add a return across a delayed older check and an account or session change. Code and security reviewers independently identified this path. The security reviewer rated it medium and found no exposure of hand-in contents. See `apps/web/src/notifications/open-notification.tsx:55` and `apps/web/src/notifications/notification-entry.ts:74`.
- **Must fix · A pending cancellation needs its outcome.** Covering the retained destination disconnects the event guard and retires pending signup writes. If a member cancels before leaving the tab and loses the reply, the verified return can omit the reconciliation message. Retain the outcome for the originating member and exercise the write across a real tab return. See `apps/web/src/notifications/record-destination.tsx:61`.
- **Must fix · An already-claimed task must retain its hand-in through a retry.** A task-list read can restart when the destination reconnects. For a task claimed before opening Home, a transient error in that read can unmount the hand-in form after member verification has succeeded. Keep the note and links through retry. See `apps/web/src/tasks/task-screen.tsx:241`.
- **Should fix · Withdrawn task activity.** The retained view may show a comment deleted while the original member was away until the refreshed activity request resolves. Preserve editor input and withhold the previous activity rows while their refresh is outstanding. The security reviewer rated this low. See `apps/web/src/tasks/activity.tsx:364`.

Static privacy review found zero high issues. A definitively refused recipient unmounts the retained destination. The replacement-account test also checks that the original member returns to an empty ephemeral hand-in after a new sign-in.

Independent design checks at 390 × 844 and 1440 × 900 verified the original member’s continued typing, replacement-account refusal, loss-of-access recovery, the reminder control and the expired bookmark’s inbox link. The reviewer also exercised phone and keyboard check-in, publication, the feed link and the single 15 XP award. The visual walkthrough reported no must-fix. One **should-fix** remains. The previous member’s “Task claimed.” toast can appear over the changed-account recovery card on a phone. Dismiss the departing member’s confirmation when the account change is confirmed. The original capture is `test-results/design/NA-50-Q90/phone/44-replacement-at-rest.png`.

## Q90 correction · independent review of 833bcd5

AC1 verifies the saved attendee check-in after a phone tap or desktop key press. AC2 verifies headcount and both lessons after reload. AC3 follows the feed link to the published lessons and checks a single 15 XP award for a crew member holding two roles.

- **Must fix · Cover task confirmations with the private record.** A lead or coordinator mentioned on an open task can assign it from the notification destination. The confirmation names the assignee in the page’s global status. The toast currently stays active through the pending check, and an earlier action can deliver a new toast during that interval. Dismiss the record's toast on cover and suppress confirmations from a covered or retired visit. Exercise an existing named confirmation and a delayed response with the current recipient check held. Code and privacy reviewers identified this independently. Privacy rated it low because no record or action is accessible through the confirmation. See `apps/web/src/notifications/record-destination.tsx:60`, `apps/web/src/ui/toast.tsx:253` and `apps/web/src/tasks/task-actions.tsx:76`.
- **Must fix · Protect the unsent hand-in on the retry screen.** The task retains the note and links when a list refresh fails. Its leave guard still belongs to the unmounted form, so choosing another route at that point discards the draft without asking. Keep the guard with the retained draft. Exercise leaving, choosing Stay, retrying and reading both fields back. See `apps/web/src/tasks/task-screen.tsx:241`.
- **Should fix · Preserve editing position during the activity refresh.** Withholding the old comment rows can unmount an inline edit and reset its selection. Reconnect the editor for a surviving comment with the same selection, and respect focus moved to the bell during verification. Keep withdrawn content absent. See `apps/web/src/tasks/activity.tsx:328`.

The previous stale expiring-notice verdict, lost cancellation receipt, transient hand-in reload, withdrawn activity and changed-account confirmation were exercised in the completed factory. It passed 611 related tests, all six story project cases, 1,234 unit and Worker tests, 738 unique browser cases across desktop and phone, and 220 isolation cases. Both shells passed their production bundle budgets. [Factory](https://github.com/themariodiego/nucleate.app/actions/runs/47381531104) · [Private story recording](https://github.com/themariodiego/nucleate.app/actions/runs/47388931767)

The independent visual reviewer reproduced the inline edit’s backward selection resetting from 15–22 to 0–0 at 390 × 844 and 1440 × 900. Typing prepended text. An editor that reappeared after an activity refresh also took focus back from Notifications. The same interactions preserved focus and selection on the comparison base. The reviewer raised the inline edit to must-fix and found no other design issue. [Base and head comparison](https://github.com/themariodiego/nucleate.app/actions/runs/47391221136) · [Primary walkthrough](https://github.com/themariodiego/nucleate.app/actions/runs/47390793130) · [Keyboard retry](https://github.com/themariodiego/nucleate.app/actions/runs/47392328207)

## Q90 correction · independent review of 495bbbd

AC1 checks attendance on a touch-enabled phone and verifies persistence after reload. AC2 reads back the headcount and both lessons. AC3 verifies one 15 XP award for two roles and opens the report from the feed.

- **Must fix · Retain the open comment editor in memory.** An activity refresh unmounts the comment row. The row then relies on browser storage to recover its edit. Clearing the field removes its storage entry, and unavailable storage loses even a nonempty edit. Keep the original member’s editing state, including an open empty field, until fresh activity confirms whether that comment still exists. See `apps/web/src/tasks/activity.tsx:241`.
- **Must fix · Preserve the keyboard position across consecutive checks.** A second tab switch during the activity refresh replaces the remembered editor with null. When the confirmed row returns, preserve the saved selection and respect focus the member deliberately moved elsewhere. See `apps/web/src/notifications/record-destination.tsx:71`.
- **Must fix · Keep unsaved work protected during the outer recipient check.** The leave guard survives a failed task-list read but lives inside the Activity that disconnects during recipient verification. Following Home during the pending check or a retryable refusal can discard both hand-in fields. Keep a way to stay with the draft throughout recovery, with private details covered until verification. See `apps/web/src/tasks/submit-form.tsx:26`.

Independent privacy review confirmed that the named assignment disclosure is closed. Existing and late confirmations disappear during verification and after replacement. The reviewer found no new high, medium or low privacy issue in this correction. [Covered assignment tests](../../e2e/notification-destination.spec.ts) · [Verified factory](https://github.com/themariodiego/nucleate.app/actions/runs/47396943152)

The same static review recorded two inherited findings relevant to comment editing. An earlier Save can clear newer work typed before the reply arrives. Creating a comment from a stale page can attribute it to the replacement member if the cookie changes before the page sees the account change. The latter was rated medium. Preserve the newer edit revision on a late reply, and check the originating member when saving a comment from the covered destination. [Comment activity](../../apps/web/src/tasks/activity.tsx) · [Comment requests](../../apps/web/src/api.ts)

**Must fix · Keep the unsaved-work dialog modal when the member changes tabs.** At 390 × 844 and 1440 × 900, opening a second Chromium tab and returning left the dialog visible after it lost its native modal state. The backdrop disappeared and controls behind the dialog accepted keyboard and pointer input. The three story criteria still passed at both sizes. [Second-tab screenshots and interaction results](https://github.com/themariodiego/nucleate.app/actions/runs/47423845012) · [Story walkthrough](https://github.com/themariodiego/nucleate.app/actions/runs/47422702435)

## Q90 correction · independent review of e35364b

**Returned for correction.** The reviewer traced AC1 to the phone check-in and persisted attendance at `e2e/na-50.spec.ts:15`, AC2 to the reloaded headcount and two lessons at line 41, and AC3 to the feed and single 15 XP award at line 65. All three criteria have passing tests. [Story tests](../../e2e/na-50.spec.ts)

- **Must fix · Serialize saves on the retained inline edit.** While the first save is outstanding, verification can remount a comment row and reset its local `busy` flag. Saving newer text can then complete before the old request and leave the older text on the server. Keep the pending save with the original member’s retained editor. Hold the first write before it commits, return to the editor, type new text and verify that it can be saved after the first write settles. [Comment writer](../../apps/web/src/tasks/activity.tsx#L145)
- **Must fix · Cover the record when a write establishes an account change.** The Worker rejects a stale comment write with HTTP 412. The editor treats that response as an ordinary save failure and refreshes activity. The previous member’s comment and hand-in can remain on screen after the mismatch is known. The security reviewer rated this medium. Use the existing chapter/member denial path for the current visit and cover the fields immediately. A missing comment still needs its ordinary missing-record response, and a retired visit’s late result must respect the currently verified visit. [Comment errors](../../apps/web/src/tasks/activity.tsx#L128) · [Recipient checks](../../apps/web/src/notifications/recipient-check.ts#L11)
- **Related existing privacy finding · Bind the retained hand-in to its author.** Submission checks that the signed-in person currently holds the task. If both the account and the task holder change while the original form is stale, that check alone can publish the old holder’s note and evidence as the new holder. Use the originating member on hand-in submission and verify the replacement sees neither field. Ordinary holder submission must still work. [Submission](../../apps/web/src/api.ts#L191) · [Task holder check](../../apps/worker/src/chapter/tasks.ts#L520)

The builder’s clean factory passed 614 related cases, six story project cases, 1,235 unit and Worker tests, all 772 unique browser cases (535 desktop and 237 phone), 220 isolation checks and both bundle budgets. The original headed-browser job timed out at browser startup. Its diagnostic run and original-job retry both passed on the same commit. The three private recordings show attendance after reload, the headcount and both lessons, and a single 15 XP award for two crew roles. [Factory](https://github.com/themariodiego/nucleate.app/actions/runs/47430767911) · [Native browser](https://github.com/themariodiego/nucleate.app/actions/runs/47431408561) · [Original recordings](https://github.com/themariodiego/nucleate.app/actions/runs/47436116481/artifacts/15895452943)

**Independent design review · Return.** At 390 × 844 and 1440 × 900, the action carrying keyboard focus before a check was still present after the same member and comment were verified. Focus nevertheless fell to the document body for both Save and Cancel at both widths. Restore the same action on the verified row when the member has kept their place. The paired screenshots are 70–73 under the phone and desktop folders. The designer also exercised check-in, owner publication, XP, the feed, Notifications, the hand-in, the native leave dialog and private recovery. A supplemental Playwright run could not establish that its tab was hidden and supplied no verdict on that path. [Focused keyboard evidence](https://github.com/themariodiego/nucleate.app/actions/runs/47438090994/artifacts/15894749786) · [Owner walkthrough](https://github.com/themariodiego/nucleate.app/actions/runs/47438250950/artifacts/15894109239)

Two **should-fix** items remain. If the member types more before a save returns, “Comment saved.” should distinguish the saved version from the unsaved text on screen. For an empty inline edit, return focus to the field that says “Write a comment.” The designer confirmed both at both widths. [Save feedback](https://github.com/themariodiego/nucleate.app/actions/runs/47438369432/artifacts/15894099427) · [Validation and keyboard](https://github.com/themariodiego/nucleate.app/actions/runs/47438090994/artifacts/15894749786)
