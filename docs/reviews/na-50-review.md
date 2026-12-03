# NA-50 · Check people in and wrap up

**Second return.** All three criteria and the first review’s corrections passed independent re-review. Two newly identified boundary cases need correction before QA.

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

## Second independent review

The code reviewer approved all three criteria at `c6e78f6`. AC1 now taps the attendee’s name on a touch-enabled phone and checks the persisted result. Both reviewers verified the previously returned corrections. The design reviewer approved the story at 390 × 844 and 1440 × 900, including the notification destination, retained drafts and recovery after a failed action.

- **Must fix · A chapter date that starts after midnight.** On 6 September 2026 in America/Santiago, the local clock skips midnight. Before the first real instant of that date, the previous calculation can return a negative delay and make the crew screen unavailable. Derive the first real instant of the chapter date and cover both sides of the transition. See `apps/worker/src/chapter/event-wrap.ts:22`.
- **Must fix · Rejected check-in at the end of the event.** If a check-in write fails immediately before closing, the verified closed roster can leave an obsolete retry blocking the owner’s wrap-up fields. Resolve the expired write when the roster closes, retain a useful outcome message and let the owner write the wrap-up immediately. See `apps/web/src/events/crew-screen.tsx:146`.
- **Should fix · Open private draft.** After same-owner verification, restore the expanded state and focused control when the owner left with Discard this draft focused. The current version retains the wording but collapses the disclosure. See `test-results/design/NA-50-r1/retained-draft-after-tab-return.phone.png`.
- **Should fix · Validation layout.** Reserve two lines for either the turnout hint or its inline validation. Clearing the count currently moves the lesson fields and button up 18 pixels. See `test-results/design/NA-50-r1/count-error-during-edit.phone.png`.

The first correction’s factory passed 602 browser cases (450 desktop, 152 phone), all 1,211 unit and Worker tests, and 220 isolation tests on product `325bbb5`.
