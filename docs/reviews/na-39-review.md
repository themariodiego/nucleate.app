# NA-39 · Get notifications in the app and by email

**Verdict — approve for independent QA.** Fresh code review approved the complete criterion coverage and the final delivery corrections through 89644a9. Independent design approved the integrated screens with one nonblocking loading-state follow-up. Security review found no remaining high, medium or low findings.

| Criterion | Independent code review |
| --- | --- |
| AC1 · Bell, destination and persisted read state | Covered by opening the member’s unread notice, checking its destination and reloading the read state. |
| AC2 · Immediate mention and review-result emails | Covered for mentions, requested changes and approval in the recipient’s demo inbox. Delivery regressions also cover resume reconciliation, independent recipients and exactly-once receipts. |
| AC3 · Weekly digest | Covered immediately before and after Monday 09:00 in the member’s zone, with the completed work, contributors, open tasks, due dates and deduplication. |
| AC4 · Email categories and signed-out unsubscribe | Covered by each persisted category choice and actual subsequent delivery events, signed-out stops, pause and resume, concurrent choices and migration upgrades. |

## Review findings

All blocking findings are resolved. The queue retains an active member’s email during directory reconciliation, defers that job while delivering other eligible recipients, and orders retries by next-attempt time so slow handoffs cannot starve newer work. The 25-attempt limit and earliest nudge, digest and retry alarms remain covered. Stops and enables use ordered durable intents, stale reconciliation cannot overwrite a later choice, and pending stops suppress handoff.

The stop route preserves existing chapter addresses and previously issued links. The initial live subscription reconciles counts and list contents, including stale response races. Phone notification rows are full-sized native links, the wordmark remains centred with clear space, and the keyboard checks cover pending, success, failure, retry and deliberate movement.

Independent design found no must-fix or nit. It recommends a content-shaped skeleton for the unread list’s loading message. The reviewer inspected all notification and stop states, the demo emails, integrated Home/feed/discussions and earlier Board/task/profile screens at phone and desktop sizes, plus the 320-pixel header and More sheet. Keyboard, reduced motion, forced colours and accessibility were included. Screenshots are archived under /tmp/na39-design-final/test-results/design/na-39/.

## Verification

The broad local suite passed all 296 cases at e3be4a6, with zero skipped, unexpected or flaky tests. The later 89644a9 production delta changes only the retry ordering expression and its comment. Its deterministic slow-pass regression, full 1,078-test unit and Worker suite, 479 related tests, 44 targeted cases, types, lint, migrations, 175 isolation checks and both builds pass. The shell is 169.1 KB against 180 KB. All 18 affected desktop and phone flows and all four final builder films pass on 89644a9 with zero skipped, unexpected or flaky results. The final web/shared source matches the independent design-review source exactly.

The final epic’s broad GitHub Checks must pass before the PR is made ready. This report distinguishes the broad local run’s head from the later targeted correction.

## Security review

A fresh reviewer assessed the whole integrated candidate from 03d0980 through 7d1f1c6, then independently rechecked the ordered preference and delivery corrections through 89644a9. No high, medium or low findings remain. Current membership, opt-out suppression and receipt deduplication are checked for each eligible delivery.


## Prior reviews

**Verdict — send back for delivery resilience.** Fresh code review of `4997eeb` found adequate coverage for all four criteria and one delivery race before QA.

| Criterion | Independent code review |
| --- | --- |
| AC1 · Bell, destination and persisted read state | Covered. |
| AC2 · Mention and both review-result emails | Covered. |
| AC3 · Member-local Monday digest timing, contents and deduplication | Covered. |
| AC4 · All category opt-outs and signed-out unsubscribe | Covered. |

At `apps/worker/src/chapter/mail.ts:109`, an active chapter member can temporarily be absent from the directory during resume reconciliation. The delivery adapter returns success for that missing membership, and `chapter-store.ts:718` deletes the queued email. Retain and retry it while the active member's directory membership is being restored. Prove this with a held resume reconciliation, a real mention and an alarm in the gap, then verify eventual delivery once membership settles.

The integrated source passed all 296 browser tests, 1,071 unit and Worker tests, 175 isolation checks, migrations and builds, with a 169.1 KB shell. Security approved the ordered preference changes at `8eafb33`. The independent design review is in progress. The builder must correct and verify this delivery failure before independent QA.

## Prior reviews

**Verdict — send back.** Independent code and design reviewers assessed `63c89c3`. All four criteria have sufficient browser coverage. Three additional failures block QA.

| Criterion | Independent code review |
| --- | --- |
| AC1 · Bell, task destination and persisted read state | Covered by opening a member's mention and reloading the unread list. |
| AC2 · Immediate emails | Covered by reading the mention, changes-requested and approval emails in the recipient's inbox. |
| AC3 · Weekly digest | Covered on both sides of Monday 09:00 in the member's local zone, including the content and absence of duplicates. |
| AC4 · Preferences and unsubscribe | Covered by signed-out unsubscribe, persisted category preferences and actual subsequent events that exercise the three delivery paths. |

## Must fix

- `apps/web/src/app.tsx:140` assigns `/unsubscribe` to the stop page even though an existing chapter can use the slug `unsubscribe`. Preserve the bare chapter path. Generate stop links under a reserved prefix and test the two destinations, including issued links when applicable.
- `apps/web/src/notifications/notifications-screen.tsx:23` fetches the count and list before the initial socket subscription is guaranteed. If a notice arrives in that gap, it can stay invisible. Refresh after subscribing and cover the race without a reload.
- Opening a notification by keyboard removes its focused row. When the request fails, focus falls to the body and the error is unannounced. Route focus to an accessible error heading with the retry action next. Cover pending, failure and retry at phone and desktop sizes. Screenshot: `test-results/design/NA-39/independent-return/desktop-open-error.png`.

## Other findings

Design observed the bell, unread list, preferences, task, demo emails and unsubscribe at 390 × 844 and 1440 × 900. Move keyboard focus to the Notifications heading when opening the bell. Give readers of an invalid unsubscribe link a route to their preferences. Include the email kind and recipient in the accessible name of each stop link in the demo inbox. Use the human-readable date style in the weekly digest. Code review recommends sharing the token body validator with sign-in links.

The builder passed 270 browser tests, 1,052 unit and worker tests and 169 isolation checks. Independent approval checks and QA follow the corrections.

## Prior review

**Verdict — send back.** Independent code and design reviews of `df256c7..683f37e` found a missed digest scheduling case on upgrade, incomplete delivery and isolation tests, and three UI issues. The story stays In Progress. The product change is on [story/na-39](https://github.com/themariodiego/nucleate.app/tree/story/na-39).

| Criterion | Code review |
| --- | --- |
| AC1 · Bell, destination, read state | Covered. Opening a mention reaches the task and the read state survives reload. |
| AC2 · Immediate mention and review emails | Covered. Tests inspect mention, changes-requested and approval messages in the recipient’s demo inbox. |
| AC3 · Weekly digest | Weak. The negative assertion before 09:00 can pass while the inbox is loading. |
| AC4 · Preferences and unsubscribe | Weak. All preferences persist, but the browser only exercises actual delivery after disabling mentions. |

## Must fix

- `apps/worker/src/chapter/chapter-store.ts:174` skips missing digest schedules when an upgraded chapter already has a nudge alarm. A Tuesday nudge can prevent a Monday digest. Initialize missing schedules for pre-existing members and choose the earliest outstanding wake. Add an upgrade test with an existing later alarm.
- `e2e/na-39.spec.ts:148` must wait for a known message in the loaded inbox before asserting that no digest has arrived. In AC4 at line 206, trigger all three kinds after opt-out, run the delivery pass and verify their absence.
- `apps/worker/src/isolation.test.ts:155` omits the new directory mail receipts. Seed a Beta receipt and compare Beta’s rows before and after requests to the other chapter.
- The unread link is 19 pixels high in a 73-pixel row. Make the row a keyboard-focusable link with at least a 44-pixel target. See `test-results/design/na-39/r1/unread-row-focus.phone.png`.
- Toggling an email preference with Space loses focus to the document body during and after the save. Keep focus on that checkbox through the pending and settled states. Reproduced on phone and desktop. See `test-results/design/na-39/r1/preference-saved.phone.png`.
- The phone header shrinks the wordmark to 24 pixels and aligns it left. Restore the centred 32-pixel wordmark and its clear space alongside the bell. See `test-results/design/na-39/r1/bell-focus.phone.png`.

## Should fix

Narrow the concurrency block that currently serializes up to 25 deliveries while other chapter requests wait. Notify connected bells when a membership-triggered nudge pass writes a notice. Use bounded inbox refresh after an asynchronous delivery. Reserve space for the preference controls during loading. Separate invalid unsubscribe links from transient failures and provide a way to reach preferences. Restore the demo inbox explanation that opening a sign-in or invitation link switches the browser to the recipient’s account.

## Checks and epic pause

The independent review head passed type checking, lint, 1,050 unit and worker tests, 169 isolation checks, migrations, builds and the shell budget (166.1 KB of 180 KB). The builder passed all 265 browser tests and captured four videos. Weak tests and the upgrade issue still prevent QA. Design inspected the bell, task destination, notification and preference states, demo emails, and signed-out unsubscribe at 390 × 844 and 1440 × 900.

All three active stories lost keyboard focus across an asynchronous update. NA-36 lost focus on paging and recovery, NA-37 lost it on a discussion retry, and NA-39 loses it on a preference save. The first two paths have focused regression tests. The implement workflow stops the epic at the third occurrence. Add a reusable keyboard check that observes the active element and the next Tab stop through a held successful or failed response and retry. Apply it to these paths before resuming the feature pipeline.
