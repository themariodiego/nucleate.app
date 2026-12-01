# NA-45 · See events

**Verdict — approved for QA.** Fresh code and design reviewers approved the correction on `eb71eeb`. The design reviewer verified sign-in recovery and retry from the open event on both a phone and a desktop. The three criteria have passing tests.

| Criterion | Test and finding |
| --- | --- |
| Upcoming events appear in date order and past events open | AC1 compares event order and opens a past event. |
| Event details show time in the member’s zone, audience, venue and places left | AC2 verifies these details using a member with a known time zone. |
| The member can add the event to a calendar | AC3 downloads the ICS attachment and checks its contents with an independent parser. Native calendar applications were not exercised. |

## First review at `458ac98`

### Must fix

- When the session expires on an open event detail page, Add to calendar receives a 401 and the browser cancels the download. Show an actionable explanation and a way to sign in again. Cover the failure from the member’s normal entry point. The reviewer observed it at 390 × 844 and 1440 × 900. Screenshot `test-results/design/NA-45/calendar-expired.phone.png`.

### Should fix

- Use skeletons that reserve space for dated rows on the list and the title, metadata and calendar action on detail. Generic bars grew from 260 to 409 pixels on the phone list and from 210 to 501 pixels on the detail page. Screenshots `test-results/design/NA-45/events-loading.phone.png`, `event-loading.phone.png` and `event.phone.png`.
- Include each date alongside its title in the ordering recording. Frame the imported event’s title, start and venue so the calendar recording shows the downloaded contents. See `e2e/na-45.spec.ts`, lines 19 and 113.

### Nit

- Use wording specific to the detail page when an individual event cannot load. Screenshot `test-results/design/NA-45/event-error.desktop.png`.

The design reviewer inspected list, detail and feed entry points on phone and desktop, including keyboard, loading, empty, retry and unavailable states. The build had passed the full 367-case browser suite. The review returned the story before the approval regression.

## Review of the correction

The detail page now explains a refused download, offers sign-in for an expired session, and allows a temporary failure to be retried. The updated skeletons reserve the space taken by the list rows and detail controls. The revised film shows the event imported from the calendar file.

The design reviewer checked the upcoming and past details, events list and feed publication at 390 × 844 and 1440 × 900. They exercised loading, empty, unavailable, failure, retry and keyboard focus, and downloaded a calendar file successfully after retry at both sizes.

Two suggestions remain. The recording could show the downloaded filename immediately before it shows the parsed contents. On past events, past-tense wording for unused places would make it clearer that registration has ended.

| Review check on `eb71eeb` | Result |
| --- | --- |
| Types and lint | Passed |
| Unit and Worker tests | 1,132 passed |
| Full desktop and phone browser regression | 373 passed in 38.7 minutes |
| Backlog, migrations, isolation and builds | Passed, including 197 isolation checks |
| Application shell | 177.5 KB against a 180 KB budget |
