# Review of NA-30, story 3.3: claim a task

## First pass (26 and 27 November 2026)

Range `e1bd32f..ade57a7` on `story/na-30`. A fresh code reviewer read from git; a fresh design reviewer looked at 320 by 568, 390 by 844, 1024 and 1280 by 800, at 200% and in forced colours, as a member, a coordinator and a lead, with axe clean on 31 states; the orchestrator ran the five checks alone on `2ee6033`: typecheck pass, lint pass, 936 tests, 232 browser tests (8.9 minutes), `pnpm check` pass with isolation 127 of 127 and the shell at 154.1 KB of 180.

**Verdict: returned.** Code: approved, no must-fix. Design: two must-fix. With them go the product owner's answer A36 (a lead or coordinator can take a held task back or reassign it, with a reason) and the code review's privacy item.

Criteria: all five proven by their tests (`e2e/na-30.spec.ts:63, 112, 149, 186, 243`), red before the code; AC5 holds one request at the browser's edge while the other is sent, both in flight, and asserts one 200 and one 409 `gone`. Rule 1 holds: `claim`, `give-back`, `assign` and `/notifications` sit under the membership check and the isolation suite enumerates them with bodies; notifications are filtered by the reader; the live word stays one word; the race is decided in the Durable Object's transaction. One `can()`; the moves guard is tested at the route. Earlier tests adjusted, none weakened.

### Must-fix

1. **The keyboard lands on nothing after Assign and after a lost race** (task page, 1280 and 320): the actions block disappears and `KeyboardPlace` has nothing to move to. Right: a shared rule in `ui/keyboard-place.tsx` for where the keyboard goes when nothing stands there (the holder's line, else the main content); it will recur for Submit (3.4) and Approve (3.5).
2. **A long holder's name is cut with an ellipsis on the task's own page** at 390 and 320 (`HolderLine` in `task-parts.tsx` truncates everywhere); the guide says a name cut on a card is read whole on the page. Let it wrap on the page.
3. **Answer A36:** a lead or coordinator can give a held task back on the holder's behalf, or assign it to somebody else, with a short reason kept in `task_events` and the former holder told (a notification). Tests for both, for the refusal of a member, and for the former holder's notification.
4. **`apps/worker/src/chapter/tasks.ts:52-57`:** the holder's photo is read from a whole row past the one projection (`seen` in `members.ts`), so a paused holder's photo id is named, which the architecture forbids. Use the one projection.

### Should-fix (taken in the fix round)

- `task-actions.tsx:118-124`: Assign to offers paused members, whom the store then refuses as `noMember`; filter to active before `ChooseMember`.
- `task-actions.tsx:100`: `maxLength={140}` is a second copy of `taskLimits.reason`.
- The refusal sentence is inserted above the button and pushes it 52 pixels under the finger; put it under the controls, as the hand-over says.
- Home's empty state stacks two sphere clusters (the place card's and the notifications'); the notifications' empty state is the sentence alone.
- The components page shows no board card with a holder line and no notification row.
- Words: "Held by Nora Example" without a stop beside "You hold this task." with one; "three" spelt out in "You hold three tasks already"; the empty state in one line; `leading-reading` on a refusal that wraps.
- `tasks.ts:271`: a non-holder giving back an open task gets 409 `moved` before 403; answer 403 first.
- `e2e/na-28.spec.ts:686`: axe with forced colours off; disable the colour-contrast rule alone so the rest is still checked under the theme (and the same pattern in `na-29`).

### Carried

- Story 3.4: whether a task in review counts toward the three held (the count reads `in progress` alone) and keeps its holder.
- Story 3.5: `told` asks up to three small queries per task; Q70 is answered (A35: chapter roles only), look again when the team coordinator gets the review.
- Gate: `apps/worker/src/auth/session.ts:86-95`, a 401 for a session the directory no longer has deletes whatever cookie the browser now holds (two tabs, sign-out, sign-in): drop the `deleteCookie` for an unknown session, with a test that the 401 carries no Set-Cookie (story 1.3's AC2 waits for Home to be whole meanwhile); `Bar` and `NotLoaded` imported from a screen in the notifications card; `text.settings.when` borrowed across sections; the toast cuts a long name at 320; notifications show the device's time zone until the member sets one; the rail's forced-colours look.

### Size

About 970 lines of product code against the aim of 400. Separable: the notifications card with its route and schema (about 150 lines) and the two carried items from 3.2 (about 120 with tests). Not split now; noted for the epic report.
