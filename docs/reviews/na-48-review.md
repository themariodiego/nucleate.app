# NA-48 · Sign up for an event

**Verdict — approved for independent QA.** Code review approved the complete correction on `4e2b7ba`. Design approved the retry, account protection and focus at both phone and desktop sizes. All seven independent checks passed on the final revision.

| Criterion | Test and finding |
| --- | --- |
| Sign up, cancel, wait and receive a released place | AC1 shows two members taking the available place, joining the waiting list, cancelling and receiving the released place. |
| Receive a reminder the day before | AC2 checks just before and at the scheduled time and opens the event from the notification. The corrected test covers a device-zone date boundary with no saved profile zone. |
| The owner sees who is coming | AC3 verifies that an ordinary member who owns the event can see the confirmed attendee. The waiting member is excluded. |

## First review at `700251c`

Independent code and design reviewers returned the first build after its 387-case browser run.

### Must fix

- **Reminder day.** When a member has no profile time zone, the event detail uses the device zone and the reminder uses the chapter zone. For a January 20 event at 00:30 UTC, a Los Angeles member sees January 19. A Copenhagen chapter can deliver the reminder on January 19 in Los Angeles, the day of the event. Use a consistent effective zone and cover an unset profile zone with an event that crosses the date boundary. See `apps/worker/src/chapter/event-reminders.ts:37`.
- **Registration closes.** When a live refresh removes the focused signup button, keyboard focus falls to the document body. This also happens when registration closes during the write. If the disappearing button held focus, move focus to the status that explains the closure. Observed at 390 × 844 and 1440 × 900. Screenshot `test-results/design/na-48/closed-on-submit.desktop.png`.
- **Event becomes unavailable.** Pressing Enter on Sign up when the event becomes unavailable replaces the whole card and drops focus to the document body. Focus the replacement heading or All events link. Observed at both sizes. Screenshot `test-results/design/na-48/event-missing.phone.png`.

### Should fix

- Frame the reminder sentence and timestamp closely enough to read on a phone. The paragraph selected at `e2e/na-48.spec.ts:82` spans the desktop card.
- Put the owner-only roster action in shared permissions. Cover both an ordinary member who owns the event and a chapter lead viewing someone else’s event. See `apps/worker/src/chapter/events.ts:52`.
- After an uncertain signup write, use the result of the first recovery read. A second read can replace successful recovery with an error or erase a retry control. See `apps/web/src/events/use-event.ts:109` and `apps/web/src/events/use-event.ts:116`.
- For a member who remained on the waiting list until the end of an event, use past-tense wording that explains the outcome. Screenshot `test-results/design/na-48/waiting-past.phone.png`.
- Align the signup placeholder with its control and reserve room for the owner’s roster. The signup action moved 23 pixels horizontally on load, and the calendar action moved 74 pixels vertically when one attendee appeared. Screenshots `test-results/design/na-48/owner-loading.phone.png` and `test-results/design/na-48/owner-roster.phone.png`.

The design review covered signup, cancellation, promotion, closed registration, roster, loading and recovery, keyboard navigation, the calendar, the reminder in the bell and Home, and both reminder destinations. The reviewers reported no nits. This first return precedes the independent approval regression and QA recording.

## Review of the first correction at `715326d`

All three criteria had real browser coverage. The updated reminder test shows an event on Sunday at 16:30 Los Angeles time and the reminder on Saturday at 09:00, with no profile zone set. The builder’s full run passed 403 browser cases, 1,140 unit and Worker tests and 200 isolation cases. The design reviewer approved the events list, signup and waiting list, owner roster, Home notification history and notification inbox at 390 × 844 and 1440 × 900. They checked loading, empty, filled, pending, recovery, closed registration and keyboard focus.

### Must fix

- **Show dates on the member’s current clock.** When no profile zone is set, both the event list and detail now display registered events in the device zone captured at signup. After travelling, two events in the same list can show dates in different zones. Use the current device zone for display, keep the captured zone available to schedule the reminder, and cover a visit from a second time zone. See `apps/web/src/events/events-screen.tsx:52` and `apps/web/src/events/events-screen.tsx:190`.
- **Clear retained device zones on removal.** The removal transaction erases the profile zone and keeps past attendance, but the past signup retains the member’s device zone. Clear that value on retained rows and test both erasure and preservation of attendance. See `apps/worker/src/chapter/chapter-store.ts:612`.

### Should fix

- Complete a pending foreground identity check after a signup write settles. Leaving and returning during a recovery read can leave a verified owner’s roster concealed until the next refresh. See `apps/web/src/events/use-event.ts:118`.
- Update an open detail page when the event starts so its registration control closes without needing a later action. See `apps/web/src/events/use-event.ts:93`.
- On a past event, the badge “4 places left” implies signup is open. Hide it or use wording appropriate to past attendance. Screenshot `test-results/design/na-48/past-event.phone.png`.
- When a waiting member leaves, confirm “You left the waiting list” so the feedback matches the action. Screenshot `test-results/design/na-48/left-waiting-list.phone.png`.

Neither reviewer reported nits. The second return precedes the independent approval regression and QA recording.

## Review of the second correction at `2cfa16b`

All three criteria had real browser coverage. The complete build passed 415 browser cases, 1,142 unit and Worker tests, 200 isolation cases and migration replay. The shell measured 179.3 KB against 180 KB. The independent design reviewer approved signup, cancellation, promotion, reminders, owner roster, keyboard focus and the event-start transition at 390 × 844 and 1440 × 900.

### Must fix

- **A promotion during recovery can be lost on the open page.** If the signup response is lost, the page reads the state back. A cancellation can promote the waiting member while that recovery response is held. The hook discards the live update and can display “waiting” even after the member has the place. Remember intervening event updates and reread once recovery settles. Cover a promotion during a held recovery read. See `apps/web/src/events/use-event.ts:156`.
- **Reconcile future places in an upgraded chapter.** Earlier versions could leave a future signup behind when a member was paused or removed. Those rows still occupy places and can appear on the owner’s roster because the new cleanup only runs on a subsequent membership change. Reconcile existing future registrations and promote eligible waiting members in order, preserving past attendance. Cover a chapter upgraded with such rows. See `apps/worker/src/chapter/events.ts:49`.

### Should fix

- Reuse a reminder deadline for attendees sharing the same event start and zone within one alarm scheduling pass. See `apps/worker/src/chapter/event-reminders.ts:39`.
- Reserve room for the lost-response message. Its appearance displaces the focused signup action and calendar control by 44 pixels. Screenshot `test-results/design/na-48/signup-checked.phone.png`.

### Nit

- The empty Home notification history lists task updates, cheers and comments. Mention event reminders there as well. Screenshot `test-results/design/na-48/home-empty.phone.png`.

The story is In Progress. Independent approval checks, QA and publication follow correction of the two remaining findings.


## Independent review of the Q82 correction

The reviewers compared the story at `590b478` with the integrated epic at `2af2e69`. AC1 demonstrates signup, cancellation, waiting and promotion. AC2 checks the instant before and at the reminder's deadline on the previous local calendar day and follows it to the event. AC3 shows that the owner sees the confirmed attendee and the waiting member is excluded. The build passed all 481 desktop and phone cases before this review.

### Must fix

- A returning member can keep seeing “waiting” after receiving a place. A foreground read can capture the waiting state, then a different member can cancel while that response is in flight. The event update arrives while the tab lacks a verified member and the old response subsequently restores the obsolete state. Reconcile intervening updates before restoring the member's view. See `apps/web/src/events/use-event.ts:90`.
- Reminder receipts remain in notification history and unread counts after the 90-day retention period. Expire the stored receipts and verify both views at the boundary. See `apps/worker/src/chapter/event-reminders.ts:51` and `docs/SECURITY_PRIVACY.md:48`.
- On the event error screen, two Enter presses on “Try again” start two simultaneous requests. The button gives no busy feedback while the first request is held. Keep keyboard focus, show the busy state and suppress the second request. Observed at 390 × 844 and 1440 × 900 in `test-results/design/na-48-final/{phone,desktop}-retry-pending-second-press.png`.

### Should fix

- An unrelated chapter write scans future confirmed registrations to find the next reminder. Restrict scheduling work to relevant writes and alarms, or index the next deadline. See `apps/worker/src/chapter/event-reminders.ts:33`.
- During foreground verification, the focused signup button widens from 108 to 230 pixels and its spinner moves 61 pixels away from the original center. Keep its width stable while foreground verification conceals the action. See `test-results/design/na-48-final/phone-owner-signup-focus.png` and `phone-owner-checking.png`.

Design covered the Events list, signup and cancellation, waiting and promotion, registration closing, the owner's roster, calendar download, notification bell and Home reminders at both widths. Neither review reported a nit.

## Re-review of the amendments

The initial foreground-promotion regression failed on the previous build at both widths. It held the returning member's authenticated “waiting” response while a cancellation promoted that member. The corrected page rechecks the place under the same member's identity before restoring the signup controls. The retry button now shows a spinner, ignores repeated Enter and Space presses, and retains keyboard focus.

The independent design reviewer approved the updated UI on `e12966c` at 390 × 844 and 1440 × 900. On successful retry focus moved to Sign up. A temporary refusal returned focus to Try again. An expired session, replacement account or unavailable event each put focus on the appropriate recovery action. The focused signup control remained 108 × 52 pixels in the same position while verification hid the former owner's signup status and attendee names, including from the accessibility tree. See `test-results/design/na-48-amended/phone-retry-pending.png`, `phone-owner-checking-same.png` and `desktop-owner-replacement.png`.

The code re-review on `b0cfc01` confirmed that expired receipts cannot appear in history, unread counts or the notification link at the 90-day boundary. An alarm deletes the rows even if the chapter sits idle. An unrelated chapter write reuses the next reminder deadline, and a write at the deadline still delivers the reminder once. The reviewer found one further timing case. A cancellation between the initial HTTP snapshot and the first WebSocket subscription can change the place before this tab starts receiving broadcasts. The regression reproduced at both widths. First connection now triggers the same member-bound recheck used for reconnects and event changes. The test releases the older waiting response after the confirmed place is visible and verifies the older response cannot overwrite it.

The code reviewer approved `4e2b7ba`, including the first-subscription ordering and member scope. Both independent reviewers closed all must-fix and should-fix findings. Neither reported nits.


## Independent verification on `4e2b7ba`

| Check | Result |
| --- | --- |
| Types, lint and formatting | Passed. |
| Related tests | 633 passed across 47 files. |
| NA-48 browser criteria | All six passed across desktop and phone. |
| Unit and Worker tests | 1,161 passed across 84 files. |
| Full browser suite | 485 passed in 50.3 minutes, with zero skipped, flaky or unexpected cases. |
| Backlog, migrations and chapter isolation | Passed, including 204 isolation checks. |
| Production and preview builds | Passed. The compressed shell was 179.3 KB of 180 KB. The scheduled-event route was 3.3 KB and the returning-member check was 1.0 KB, each of 60 KB. |

The three private builder films were recorded on `b0cfc01` and inspected in 35 phone-width frames. The last amendment changed when the initial subscription checks for a promotion. Its dedicated regression failed before the change at both widths and passed four repeat runs after it.
