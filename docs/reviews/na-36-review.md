# NA-36 · See what the chapter got done

**Verdict — approved for QA.** Fresh code and design reviewers approved `447761a..d140b83` after two returns. All four acceptance criteria have browser coverage.

| Criterion | Proof accepted |
| --- | --- |
| AC1 | The feed includes all four kinds in chronological order across pages. Private sessions and draft events stay out. |
| AC2 | Each item identifies the actor, subject and time. Enter opens its record and focuses its heading. |
| AC3 | Scrolling appends the next page in order. The keyboard and retry paths keep the reader’s place. |
| AC4 | Both chapters’ complete feeds contain only their own fixtures. Cross-chapter requests are refused. |

The design reviewer checked both chapter feeds, all four destinations, loading, empty, error, retry and unavailable states at 390 × 844 and 1440 × 900. The delayed return and failed-publication tests now check focused headings, scroll position, the next Tab stop and recovery. No must-fix findings remain.

Three nonblocking findings remain. Browser Back from an older item reloads the first page and loses the reader’s prior position. If every remaining item disappears during keyboard paging, focus can fall to the document. The time assertion could compare the displayed value with the reader’s formatted timestamp.

The orchestrator independently ran all five required commands at `d140b83`. Type checking and lint passed. All 1,035 unit and worker tests and 261 browser tests passed (16.1 minutes). The repository checks passed with 162 isolation checks, migrations and build budgets. The shell measured 164.7 KB of 180 KB.

## Second review

**Verdict — send back, second review.** At `2da2ac1`, fresh code review approved all four criteria. Fresh design review confirmed the original keyboard and overflow fixes. It found two reproducible keyboard failures on the recovery paths.

| Criterion | Second review |
| --- | --- |
| AC1 | All four kinds, chronology and draft/private exclusions across pages are covered. |
| AC2 | All four destinations show the expected actor, subject, time and focused heading on success. |
| AC3 | Automatic paging, preserved entries, retry and keyboard paging pass. |
| AC4 | The tests walk both chapters’ feeds and verify the other chapter’s route returns 404. |

## Second return

- `apps/web/src/feed/publication-screen.tsx:38` links to a heading that mounts after an asynchronous response. With a 450 ms response, Back to feed leaves the reader at the top of Home and the next Tab goes to Fill in your profile. Focus and scroll to the feed when the target becomes available. Verify the next Tab reaches the first entry. Screenshot in `test-results/design/na-36/review2/back-to-feed-tab.phone.png`.
- `apps/web/src/feed/publication-screen.tsx:45` leaves focus on the document when the detail request fails. Give the error a focusable heading that announces the failure, with Try again next in the tab order. Verify keyboard entry and retry with a failed response. Screenshot in `test-results/design/na-36/review2/publication-failed.desktop.png`.

Both failures reproduce at 390 × 844 and 1440 × 900. Check accessibility in the ready and error states. Remove the full stop from the unavailable heading and clarify the personal-awards limit in `apps/worker/src/chapter/xp.ts:43`. The log/archive and video tooling fixes have separate commits.

At the independent review head, types, lint and all 1,035 unit and worker tests passed. The builder’s run passed all 259 browser tests and the repository checks. The second return precedes the full approval run.

## First review

**Verdict — send back.** Fresh code and design reviewers assessed `447761a..64a4dbb`. Publication details overflow on a phone, keyboard users lose their place, and the browser tests leave gaps in the visibility and chapter-isolation criteria.

| Criterion | Browser proof | Review |
| --- | --- | --- |
| AC1 · Visible kinds, newest first | Home lists four kinds of chapter news, newest first | Weak. The four positive cases and their order are covered. Walk the full feed and check that a private session and a draft event stay out. |
| AC2 · Who, what, when and destination | Every entry names who, what and when and opens its subject | The four links open their records. Three destinations need keyboard focus on arrival. |
| AC3 · Scrolling loads more | Scrolling loads older entries and keeps the ones already shown | Passed. The keyboard alternative needs to preserve the reader’s place. |
| AC4 · Chapter isolation | Members see only their own chapter’s news | Weak. A foreign event and direct request are checked. Exercise all four kinds across all pages in each chapter. |

## Must fix

- `e2e/na-36.spec.ts:40` creates approvals in the shared Alpha fixture. Repeated runs accumulate duplicate titles and a concurrent reset can remove a task mid-test. Use deterministic seeded approvals or chapters owned by the tests.
- `e2e/na-36.spec.ts:75` and `:141` need exhaustive, fixture-backed checks for the negative visibility cases in AC1 and AC4.
- `apps/web/src/feed/feed-card.tsx:166` leaves focus on the paging button after newly inserted links, or on the document when the button disappears. When the paging or retry control has focus, move focus to the first appended link. Scrolling should preserve the reader’s current focus. See `test-results/design/na-36/older-next-tab.phone.png`.
- Activating an event, shared session or member profile with Enter leaves focus on the document. Focus the destination heading as the task link already does. Reproduced at 390 and 1440 pixels. See `test-results/design/na-36/event-from-keyboard.desktop.png`.
- A valid unbroken 60-character author name makes the publication page 885 pixels wide on a 390-pixel phone. Wrap the byline within the card. See `test-results/design/na-36/publication-long-name.phone.png`.

## Should fix

The publication skeleton is 60 pixels tall before a 185-pixel card arrives on the phone. Reserve room for the title, byline and body and label its loading state. Give the unavailable state a way back to the feed. On later pages, the feed query fetches the reader’s XP and up to 100 awards only to discard them (`apps/worker/src/chapter/feed.ts:54`). The demo clock ages member joins and approvals but leaves publication timestamps behind (`apps/worker/src/chapter/nudges.ts:189`).

The archive fallback and the video encoder changes have their own commits and can be reviewed individually. A comment in `e2e/na-15.spec.ts:302` still describes an empty Beta feed and the old whole-card measurement.

## Checks and screens

At review head `64a4dbb`, type checking, lint and all 1,035 unit and worker tests passed. The builder’s full suite passed 258/258 at its implementation head. Independent review found must-fix items before the approval run. The design review covered Home, a task, a profile, a shared session and a published event at 390 × 844 and 1440 × 900, including loading, empty, error, retry, unavailable and keyboard states.
