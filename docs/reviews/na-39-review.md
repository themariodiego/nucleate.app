# NA-39 · Get notifications in the app and by email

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
