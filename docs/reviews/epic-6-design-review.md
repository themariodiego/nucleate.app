# Epic 6 · Design review

**Design approved at `b935be42`.** The independent reviewer inspected 149 screen and state checkpoints at each of 390 × 844 with touch and 1440 × 900 with a keyboard, plus one additional desktop keyboard checkpoint. The 299 screenshots span event browsing and proposals, funding decisions, publication, signup and waiting-list promotion, crew work, event-day check-in, wrap-up, crew XP and the feed. The reviewer also exercised account switching, returning-member drafts, recipient and expired reminders, and reading position and retry recovery on profiles and publications. [Reviewed source](https://github.com/themariodiego/nucleate.app/tree/b935be42e90cb1811f61bf5fe7662d05c0a4fcd2) · [Story films](https://nucleate-app-evidence.pages.dev/)

**Should fix · NA-50 wrap-up validation.** With a negative attendance count and both notes empty, the form shows an error at **How many came**, but focus moves to **What worked**. The reviewer reproduced this at both widths and confirmed that correcting all three fields permits publication. Move focus to the first invalid field in reading order. No must-fix items or nits were recorded in this review. [Wrap-up validation](../../apps/web/src/events/event-wrap.tsx#L155)

## Previous review at `efbe968e`

**Design approved at `efbe968e`.** The independent designer inspected 75 states at 390 × 844 and 1440 × 900. All six Events journeys were exercised, including 36 keyboard views at each width, phone touch check-in, event reminders, published wrap-up and budget reconciliation in two tabs. The original proposer regained the focused Goal field and its selection. Returning as a replacement account opened an empty proposal form. None of the visited controls was covered, and the reviewer found no horizontal overflow. [Reviewed source](https://github.com/themariodiego/nucleate.app/tree/efbe968e9b5dd37e0cca1522a6266bc26bd5e244)

| Priority | Finding |
| --- | --- |
| Should fix · NA-49 | **Open event tasks on the board** opens the whole chapter board, which starts with unrelated tasks. Use **Open chapter board**, or take the reader to the event’s tasks. The reviewer saw this at both widths in captures 35 and 38. [Crew screen](../../apps/web/src/events/crew-screen.tsx#L461) |
| Should fix · NA-50 | Submitting a negative attendance count with the two lessons empty shows the error on **How many came** and moves focus to **What worked**. Focus the first invalid field. Capture 47 showed the same result at both widths. [Wrap-up validation](../../apps/web/src/events/event-wrap.tsx#L155) |
| Nit · NA-50 | The event owner can still see **Prepare the room and welcome attendees** and **Create checklist tasks** after the wrap-up is published. Capture 74 shows the prompt on the ended event. [Crew checklist](../../apps/web/src/events/crew-screen.tsx#L469) |

There were no design must-fixes. The private set contains 150 screenshots and the observations under `test-results/design/epic-6/` in the independent design checkout.

## Previous design review at `8048ab5`

**Approved on `8048ab5`.** A fresh designer inspected 85 states at each of 390 × 844 and 1440 × 900 using the seeded local app. The reviewed journeys covered all six stories. Keyboard navigation, visible focus, selection restoration, loading and retry worked in the inspected views. The phone check-in target was 52 px high. Horizontally, the content fit both viewports. [Integrated source](https://github.com/themariodiego/nucleate.app/tree/8048ab5151732c5bcb3ef91feb750b0a0bf35262)

| Journey | Screens inspected |
| --- | --- |
| NA-45 | Upcoming, past and empty event lists, event details, calendar files, retry, expired sign-in and account replacement |
| NA-46 | Proposal form, saved field selection, expired submission, member list, proposal status and lead comments |
| NA-47 | Lead question, decline, second approval, threshold settings, direct and approved drafts, concurrent edits, publication and feed |
| NA-48 | Signup, cancellation, waiting list, promotion, reminder, owner roster and expired registration |
| NA-49 | Crew roles, checklist, linked tasks, budget editing, tab return and expired crew changes |
| NA-50 | Phone check-in, roster privacy, editable and published wrap-up, crew XP and Home’s link to the report |

**One wording follow-up on NA-49.** “Open event tasks on the board” opens the whole chapter board. The phone displayed three unrelated tasks before the event checklist. “Open chapter board” would describe the destination. The designer reported no must-fix findings or nits. [Crew](https://github.com/themariodiego/nucleate.app/tree/8048ab5151732c5bcb3ef91feb750b0a0bf35262/apps/web/src/events)

## Prior gate at `68820b1`

**Approved at `68820b1`.** The independent designer examined all six Events journeys at 390 × 844 and 1440 × 900 alongside Board, Home, XP and Notifications. At each width, the 17 acceptance journeys and 27 supplementary cases passed. The designer inspected 242 original screenshots, including event discovery, approval, waiting lists, crew tasks and budgets, check-in, publication and notification recovery. [Reviewed source](https://github.com/themariodiego/nucleate.app/tree/68820b18b9f80e6c3f694526ab2450bbb4962239)

The 242 screenshot states and 48 additional keyboard and touch states passed whole-page axe scans at WCAG 2.2 A/AA, with zero violations or incomplete results. Each reduced-motion walkthrough reached 115 distinct keyboard stops. The phone check-in target measured 318 × 52 pixels. Tapping the attendee on the phone and pressing Space on desktop persisted the check-in. There was no horizontal overflow. The calendar download was parsed as iCalendar. The design reference images were unavailable, so the reviewer used their written descriptions.

**Nit · Published report.** The owner of a past event can still see “Prepare the room and welcome attendees” when there is no saved checklist. Past-event wording would better explain the action. The designer reported no must-fix or should-fix. [Crew screen](../../apps/web/src/events/crew-screen.tsx#L412)

## Previous whole-epic review

**Approved at `dceebb1`.** The independent designer reviewed all six Events journeys next to Board, Home, XP and Notifications. The fresh walkthrough passed 32 cases at each of 390×844 and 1440×900 and produced 95 original screenshots at each size. Keyboard and touch checks covered validation, retry, draft restoration and a phone check-in that persisted after reload. The reviewer found no must-fix or nit. [Integrated walkthrough and private screenshots](https://github.com/themariodiego/nucleate.app/actions/runs/47475549371)

| Priority | Screen | Finding |
| --- | --- | --- |
| Should fix | NA-46 · Empty proposal on a phone | Submitting focuses Title but scrolls the top 10 pixels of its 18-pixel label above the viewport. Keep the entire label, focus ring and message visible together. |
| Should fix | NA-49 · Event crew to Board | “Open event tasks on the board” opens the ordinary Board with its saved filters. A prior Mine filter can hide the two new tasks. “Open chapter board” would describe the destination. |
| Should fix | NA-50 · Wrap-up with multiple invalid fields | With an invalid attendance count and both lessons empty, the form identifies the count error but moves focus to What worked. Follow the reading order and focus the invalid attendance field first. |

## Previous gate reviews

**Initial verdict · return NA-47.** An independent reviewer used the integrated app at `b0df92f` on a 390 × 844 phone and a 1440 × 900 desktop. The review covered all six Events stories, the chapter Board, Home, XP and notifications. It included keyboard, touch, loading, empty, success and recovery states. The reviewer inspected 95 screenshots at each size.

| Priority | Finding |
| --- | --- |
| Must fix · NA-47 | Publishing a draft with only Location missing or Capacity set to 100001 produces the same generic checklist. Focus stays on Publish and the invalid field has no associated explanation. Identify each invalid field, explain the correction and focus the first. This is required by WCAG 2.2 criterion 3.3.1. The existing end-before-start message demonstrates the intended behavior. See `phone-draft-only-location-missing.png`, `desktop-draft-capacity-over-limit.png` and `phone-draft-end-before-start.png`. |
| Should fix · NA-48 | On past events the owner’s reservation list still says “Who’s coming” and “Nobody has signed up yet.” Past-tense signup wording would distinguish reservations from recorded attendance. See `phone-past-owner-roster.png`. |
| Nit · NA-45 | The lead sees four proposal and draft links before the first event date. Giving the dates earlier visual priority would make the schedule easier to scan. See `phone-discovery-filled.png`. |

Screenshots are under `test-results/design/epic-6/` in the independent design checkout. No other must-fix design finding was reported.
