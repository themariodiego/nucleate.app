# NA-48 · Sign up for an event

**Verdict — send back.** Independent code and design reviewers assessed `ccf3b45...700251c`. Both requested corrections. The current build passed all 387 browser cases. The review found a time-zone case outside those tests and two keyboard paths where focus is lost.

| Criterion | Test and finding |
| --- | --- |
| Sign up, cancel, wait and receive a released place | AC1 shows two members taking the available place, joining the waiting list, cancelling and receiving the released place. |
| Receive a reminder the day before | AC2 checks just before and at the scheduled time and opens the event from the notification. It covers a saved member time zone. |
| The owner sees who is coming | AC3 verifies that an ordinary member who owns the event can see the confirmed attendee. The waiting member is excluded. |

## Must fix

- **Reminder day.** When a member has no profile time zone, the event detail uses the device zone and the reminder uses the chapter zone. For a January 20 event at 00:30 UTC, a Los Angeles member sees January 19. A Copenhagen chapter can deliver the reminder on January 19 in Los Angeles, the day of the event. Use a consistent effective zone and cover an unset profile zone with an event that crosses the date boundary. See `apps/worker/src/chapter/event-reminders.ts:37`.
- **Registration closes.** When a live refresh removes the focused signup button, keyboard focus falls to the document body. This also happens when registration closes during the write. If the disappearing button held focus, move focus to the status that explains the closure. Observed at 390 × 844 and 1440 × 900. Screenshot `test-results/design/na-48/closed-on-submit.desktop.png`.
- **Event becomes unavailable.** Pressing Enter on Sign up when the event becomes unavailable replaces the whole card and drops focus to the document body. Focus the replacement heading or All events link. Observed at both sizes. Screenshot `test-results/design/na-48/event-missing.phone.png`.

## Should fix

- Frame the reminder sentence and timestamp closely enough to read on a phone. The paragraph selected at `e2e/na-48.spec.ts:82` spans the desktop card.
- Put the owner-only roster action in shared permissions. Cover both an ordinary member who owns the event and a chapter lead viewing someone else’s event. See `apps/worker/src/chapter/events.ts:52`.
- After an uncertain signup write, use the result of the first recovery read. A second read can replace successful recovery with an error or erase a retry control. See `apps/web/src/events/use-event.ts:109` and `apps/web/src/events/use-event.ts:116`.
- For a member who remained on the waiting list until the end of an event, use past-tense wording that explains the outcome. Screenshot `test-results/design/na-48/waiting-past.phone.png`.
- Align the signup placeholder with its control and reserve room for the owner’s roster. The signup action moved 23 pixels horizontally on load, and the calendar action moved 74 pixels vertically when one attendee appeared. Screenshots `test-results/design/na-48/owner-loading.phone.png` and `test-results/design/na-48/owner-roster.phone.png`.

The design review covered signup, cancellation, promotion, closed registration, roster, loading and recovery, keyboard navigation, the calendar, the reminder in the bell and Home, and both reminder destinations. The reviewers reported no nits. This first return precedes the independent approval regression and QA recording.
