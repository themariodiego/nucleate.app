# NA-45 · See events

**Verdict — returned to In Progress.** Independent code review approved all three criteria at `458ac98`. Independent design review found that a member whose session expires while reading an event gets no feedback when the calendar download fails.

| Criterion | Test and finding |
| --- | --- |
| Upcoming events appear in date order and past events open | AC1 compares event order and opens a past event. |
| Event details show time in the member’s zone, audience, venue and places left | AC2 verifies these details using a member with a known time zone. |
| The member can add the event to a calendar | AC3 downloads the ICS attachment and checks its contents with an independent parser. Native calendar applications were not exercised. |

## Must fix

- When the session expires on an open event detail page, Add to calendar receives a 401 and the browser cancels the download. Show an actionable explanation and a way to sign in again. Cover the failure from the member’s normal entry point. The reviewer observed it at 390 × 844 and 1440 × 900. Screenshot `test-results/design/NA-45/calendar-expired.phone.png`.

## Should fix

- Use skeletons that reserve space for dated rows on the list and the title, metadata and calendar action on detail. Generic bars grew from 260 to 409 pixels on the phone list and from 210 to 501 pixels on the detail page. Screenshots `test-results/design/NA-45/events-loading.phone.png`, `event-loading.phone.png` and `event.phone.png`.
- Include each date alongside its title in the ordering recording. Frame the imported event’s title, start and venue so the calendar recording shows the downloaded contents. See `e2e/na-45.spec.ts`, lines 19 and 113.

## Nit

- Use wording specific to the detail page when an individual event cannot load. Screenshot `test-results/design/NA-45/event-error.desktop.png`.

The design reviewer inspected list, detail and feed entry points on phone and desktop, including keyboard, loading, empty, retry and unavailable states. The build had passed the full 367-case browser suite. The review returned the story before the approval regression.
