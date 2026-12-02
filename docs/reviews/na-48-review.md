# NA-48 · Sign up for an event

**Verdict — send back after the first correction.** The independent design reviewer approved the keyboard recovery and both layouts on `715326d`. Code review found that travelling changes which clock the event should display and that removing a member retains device-zone data on past attendance.

| Criterion | Test and finding |
| --- | --- |
| Sign up, cancel, wait and receive a released place | AC1 shows two members taking the available place, joining the waiting list, cancelling and receiving the released place. |
| Receive a reminder the day before | AC2 checks just before and at the scheduled time and opens the event from the notification. It covers a saved member time zone. |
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
