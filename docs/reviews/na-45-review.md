# NA-45 · See events

**Approved for independent QA at `08a94013`.** Code, design and privacy reviewers approved the correction. On both phone and desktop, a reader can return to a long event from Home or an inbox notification and continue at the same passage. Short shared-session and legacy event cards keep their original size while the chapter member is checked. [Reviewed changes](https://github.com/themariodiego/nucleate.app/compare/74e4bce9fc620d1b9ec30776412ffb35f0b5f10d...08a940130e0b605aab3aef7d9ca66a78257b5292)

| Criterion | What the independent code reviewer verified |
| --- | --- |
| AC1 · Find upcoming and past events | The test checks two upcoming events against their timestamps and opens a past event by keyboard. [Events list](../../e2e/na-45.spec.ts#L13) |
| AC2 · Read the event details | The detail shows the Tokyo date across midnight, local time, description, venue, audience and available places. [Event detail](../../e2e/na-45.spec.ts#L40) |
| AC3 · Download a calendar entry | The test downloads the actual `.ics` file and checks its parsed title, start, end, location and description. The film now shows that entry. Importing it in Google Calendar, Outlook and Apple Calendar remains a manual acceptance check. [Calendar download](../../e2e/na-45.spec.ts#L82) |

**Privacy.** The cover keeps the card’s dimensions while the title, author, time, text and event link are detached. Both the notification and the publication verify the expected chapter member. The fixture that creates sample publications requires a local environment, a seed token and an active chapter member. The reviewer found zero high, medium or low issues. [Publication](../../apps/web/src/feed/publication-screen.tsx#L106) · [Recipient](../../apps/web/src/notifications/open-notification.tsx#L107) · [Chapter store](../../apps/worker/src/chapter/chapter-store.ts#L1535)

**Test follow-up.** In the case where the publication check finishes first, the test waits for the browser response and confirms the outer cover is still visible. It could also confirm that React has restored the heading inside the detached record before releasing the recipient response. The code reviewer classified this as a should-fix. [Completion order test](../../e2e/publication-reading.spec.ts#L148)

**Design.** The designer approved the Events list, upcoming and past events, calendar download and publications opened from Home and the inbox at 390 × 844 and 1440 × 900. Across 12 combinations, the measured short and long cards retained their height and the restored heading and next keyboard control remained in sequence. At 625 px into a long publication, the loading label stayed 16 px below the top of the viewport. When focus was moved to Home during the opposite response order, it stayed there at both sizes. The designer inspected loading, empty, unavailable and retry states, captured 106 PNGs, and found zero violations or incomplete checks in the event and publication accessibility scans. No design findings remained. [Events design](../DESIGN.md#events)

**Independent checks.** Typecheck and lint passed. All 1,255 unit and Worker tests across 92 files and all 1,098 browser cases passed, including 699 desktop and 399 phone cases. The eight GitHub archives matched their published digests and the independent case inventory, with zero skipped, flaky or unexpected results. The backlog check, 12 clean migrations, 221 isolation tests and production build passed. Compressed sizes were 175.8 KB of 180 KB for the shell, 4.1 KB for Events and 8.8 KB for the crew route, each within its route limit of 60 KB. [Independent run](https://github.com/themariodiego/nucleate.app/actions/runs/47636011978) · [Inventory and production checks](https://github.com/themariodiego/nucleate.app/actions/runs/47636011978/job/146044485200)

## Previous review at `c9dfe40a`

**Changes requested at `c9dfe40a`.** A long publication opened from Home now restores its reader’s scroll position and keyboard focus. A one-line shared-session card still expands during verification, and a long publication opened through a notification still loses the reader’s position. Static privacy review passed. [Change set](https://github.com/themariodiego/nucleate.app/compare/cc8bf74fba93b7e2ad0c9f6140d5f58de8033b71...c9dfe40ac3a7cf97e9837d9ecc7aaba4af6236bb)

| Criterion | Coverage |
| --- | --- |
| AC1 · Discover upcoming and past events | The list test checks chronological order, then opens a past event by keyboard. [Events list](../../e2e/na-45.spec.ts#L13) |
| AC2 · Read the event details | The detail test checks the description, the Tokyo date and time across midnight, venue, audience and open places. [Event detail](../../e2e/na-45.spec.ts#L40) |
| AC3 · Download an importable calendar file | The test downloads and parses the calendar file and compares its event, start, end, location and description. [Download](../../e2e/na-45.spec.ts#L82) |

**Must fix · Keep the cover inside the measured card.** The designer created a real synthetic shared-session entry with a one-line title and body, opened it from Home, then switched tabs and returned as the same member. On phone the card went from 159.9 px to 185.4 px and back. On desktop it went from 174.7 px to 200.2 px and back. Its lower edge moved 25.5 px twice on both screens. The fixed skeleton sets a minimum height, and can exceed the measured content. Constrain the cover and decorative placeholders to the previous height while keeping the accessible loading state. Verify a one-line shared session alongside the scheduled event and long publication coverage. [Publication cover](../../apps/web/src/feed/publication-screen.tsx#L41)

**Must fix · Preserve the same position on the notification route.** The designer opened the same persisted long event through a real cheer notification and scrolled to 440 px with its heading focused. The outer notification cover collapsed from 1,444.78 to 62 px on phone and from 1,468.38 to 86 px on desktop. Both tabs scrolled to zero and stayed there after the original member was verified. Preserve the mounted publication’s measured space through both checks, restore the reader’s offset and allow subsequent keyboard movement. The separate content and recipient checks must continue to protect the publication. [Notification destination](../../apps/web/src/notifications/record-destination.tsx) · [Publication restoration](../../apps/web/src/feed/publication-screen.tsx#L93)

**Verified corrections.** The short scheduled event held its height. In both viewports a long publication restored the reader at 440 px with its offscreen heading focused. The privacy reviewer confirmed that the cover contains fixed placeholders and keeps only the previous height. The current-visit and expected-member checks still govern reattachment. [Tab state](../../apps/web/src/tab-member.ts#L73) · [Panel restoration](../../apps/web/src/ui/verified-panel.tsx#L72)

**Design follow-up.** At a 440 px reading position on a long Home publication, the visible part of the waiting card is blank during a delayed response. A quiet loading indicator visible at the reader’s position would explain the wait. The designer also exercised event lists and detail, the crew link, calendar download and retry, and sign-out and account replacement at both widths.

**Should fix.** The first calendar evidence step frames the pressed button. Show the downloaded filename or combine that step with the existing view of the result parsed from the actual download. [Calendar evidence](../../e2e/na-45.spec.ts#L87)

The builder’s complete run passed 1,086 browser cases, all 1,254 unit and Worker tests, and all 220 isolation checks. Fresh approval checks and QA follow the cover correction. [Build](https://github.com/themariodiego/nucleate.app/actions/runs/47628112435)

## Previous review of the long publication return

**Changes requested at `46671ed3`.** The publication now covers its title, description and publisher on departure. Its read verifies the expected member through the Worker and chapter store. The privacy reviewer approved the correction. Independent code and visual review found that returning to a long publication can still reset the reader to the top. [Reviewed source](https://github.com/themariodiego/nucleate.app/tree/46671ed3d57a9d826965c5b1b76aa51d3ae5352b) · [Build](https://github.com/themariodiego/nucleate.app/actions/runs/47624472045)

| Criterion | Test coverage |
| --- | --- |
| AC1 · Find upcoming events in date order and open a past event | The test compares the event dates and opens the past event. [Events list](../../e2e/na-45.spec.ts#L13) |
| AC2 · See time, audience, venue and available places | The test checks the local date and time, audience, venue and place count on event detail. [Event details](../../e2e/na-45.spec.ts#L40) |
| AC3 · Add the event to a calendar | The test downloads the calendar file, imports it with ical.js and compares the result with the event. [Calendar](../../e2e/na-45.spec.ts#L82) |

**Must fix · Preserve the reader’s place on a long publication.** The designer opened a 36-line publication from Home using Enter, scrolled down while its heading remained focused, switched tabs and returned as the original member. At 390 × 844 the scroll position went from 567 px to zero. At 1440 × 900 it went from 458 px to zero. Both times the heading retained focus. Reattach an offscreen focused heading without scrolling it into view. Restore the reader’s actual position, and preserve existing behavior for visible controls and for someone who moves focus while the content is covered. Add a regression that exercises long content and a real tab return. [Publication panel](../../apps/web/src/feed/publication-screen.tsx#L89) · [Focus and scroll](../../apps/web/src/ui/verified-panel.tsx#L70)

**Security and privacy.** Static review found no high, medium or low issue in the change. Direct, Home and notification publications use the member-bound read. The store checks chapter membership and the expected actor before returning published data, and a member-bound response preserves the current sign-in cookie. [Publication read](../../apps/web/src/api.ts#L456) · [Chapter store](../../apps/worker/src/chapter/chapter-store.ts#L1517) · [Session](../../apps/worker/src/auth/session.ts#L86)

**Code-review follow-up.** The calendar download step’s close-up shows the pressed button. The next step shows the imported event. Showing the filename, or combining the download and import into one outcome-focused step, would make the result easier to follow. [Calendar recording](../../e2e/na-45.spec.ts#L87)

The builder’s seven-stage run passed all 1,082 browser cases, 1,254 unit and Worker tests and 220 isolation checks. Independent approval and fresh QA follow the reading-position correction.

**Design follow-ups.** The short scheduled-publication card shrank by 60 px on phone and 35 px on desktop during a member check. Holding the verified card height would keep its lower edge steady. The changed-account, signed-out and lost-access headings also retain a final full stop, contrary to the heading punctuation guide. The designer checked Home, notifications, shared sessions, upcoming and past events, calendar download, keyboard history, retry and membership loss at both sizes. [Reading-position requirement](../DESIGN.md#events) · [Design and writing](../DESIGN.md)

## Previous review of Events discovery

**Approved for QA at `8d2d405`.** Independent code, design and privacy reviewers examined the NA-45 correction from `81d430b`. A returning Events tab covers the chapter’s titles, dates, location and audience until the original member’s access is verified. A calendar download initiated on an earlier visit cannot complete for a replacement account. [Reviewed revision](https://github.com/themariodiego/nucleate.app/tree/8d2d405365fbe28ad3470980913bd700705d04c2) · [Changes reviewed](https://github.com/themariodiego/nucleate.app/compare/81d430bd435b65af51fb2b8a9219bed23dbce3b5...8d2d405365fbe28ad3470980913bd700705d04c2)

| Criterion | What the independent review verified |
| --- | --- |
| Upcoming events appear in date order and past events open | AC1 compares the two dates and opens a past event with the keyboard. [AC1](../../e2e/na-45.spec.ts#L13) |
| Members can read the time, audience, venue and available places | AC2 checks the description, the Tokyo date across midnight, the room, the audience and the remaining places. [AC2](../../e2e/na-45.spec.ts#L40) |
| A member can add the event to a calendar | AC3 downloads and parses the calendar file, then compares its UTC start and end, title, description, location and unique ID. Individual calendar-app imports remain a manual check. [AC3](../../e2e/na-45.spec.ts#L82) |
| Returning tabs verify access before showing chapter events | Tests cover the original and replacement members, stale list and calendar responses, native activation, keyboard recovery and focus moved deliberately while the check is pending. [Tab-return tests](../../e2e/event-discovery-tab.spec.ts#L25) |

**Findings.** Code and design approved. The privacy reviewer found no high, medium or low issue in this change. The directory checks chapter membership, the chapter store compares the expected member before reading, and calendar exports contain only published event fields. [Events API](../../apps/worker/src/api/events.ts#L11)

Three nonblocking improvements remain.

- Preserve the height of a long Events list while it is covered. Replacing it with three placeholder rows can move a reader who has scrolled farther down the page. [List loading state](../../apps/web/src/events/scheduled-events.tsx#L103)
- Give the focused event heading an accessible generic name while verifying the member. Its ancestor currently receives `aria-hidden`, so a screen reader can lose the name assigned to its current focus. [Detail heading](../../apps/web/src/events/scheduled-events.tsx#L266)
- Give **Event crew** a visible disabled treatment while its destination is covered. It stays underlined and black even while taps and Enter have no effect. Preserve its keyboard position and focus ring. [Crew link](../../apps/web/src/events/scheduled-events.tsx#L306)

**Design verification.** The reviewer used the seeded app at 390 × 844 and 1440 × 900, including phone touch emulation and keyboard operation. They checked the list, upcoming and past detail, crew navigation, calendar download, and loading, empty, retry, session expiry and account replacement. The browser’s native new-tab command opened the correct crew page. The screenshots for the unavailable and restored link are `phone-crew-unavailable.png` and `phone-crew-available.png` under `test-results/design/NA-45/` in the review checkout.

**Independent verification.** The clean GitHub run checked out the reviewed revision. Types and lint passed. All 1,238 unit and Worker tests passed across 92 files. The eight browser shards matched the full inventory exactly, with 584 desktop cases and 284 phone cases. All 868 passed with zero skipped, flaky or unexpected cases. The backlog, migrations, 220 isolation cases and production build passed. The compressed application shell measured 176.6 KB against its 180 KB limit. [Independent verification](https://github.com/themariodiego/nucleate.app/actions/runs/47527268307) · [Browser inventory and production checks](https://github.com/themariodiego/nucleate.app/actions/runs/47527268307/job/145703505081)

## Previous story review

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
