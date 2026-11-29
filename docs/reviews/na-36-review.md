# NA-36 · See what the chapter got done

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
