# NA-50 · Check people in and wrap up

**Returned for correction.** The check-in list needs to preserve an actual attendance record through cancellation and enforce the server’s end time on return to a tab. The review also found that opening wrap-up feedback can leave an unread notice on Home.

| Criterion | Review |
| --- | --- |
| Crew can check people in from a phone on the event day | The desktop and phone projects exercised Space on the checkbox and checked persistence after reload. Include a real tap on the labelled row in the phone project. |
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
