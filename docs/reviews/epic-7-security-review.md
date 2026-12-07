# Epic 7 · Focus sessions · Security review

**No high finding.** At `68f46fa` on `epic/7-focus-sessions`, against `main` at `6f8ad65`, a fresh security reviewer found no way across chapters, no route that tells another member's focus time, goal, week or unshared words, and no way to act for another member. One medium finding is a matter for the product owner to decide, not a coding defect, and is asked as Q109. Seven low findings follow.

The reviewer read the change set and the code around it and ran the Worker's and the web's suites for focus, isolation, the store, the operator and settings, and `pnpm check:isolation` (233 tests); all passed. It drove no browser, so the findings about what a browser keeps come from reading.

## Medium

**M1. "Working now" lets any member keep a timesheet of every listed member (NA-53; touches NA-54's third criterion).** `apps/worker/src/chapter/working.ts:43-59` (the list), `apps/worker/src/chapter/chapter-store.ts:1521` (the word at start, pause, resume and end) and `:1002` (the word when time runs out), `apps/worker/src/chapter/schema.ts:63` (listed until hidden). A member or lead who leaves a tab open, or asks the list again and again, learns each listed member's start, pauses and end to the second, and from the word at time-up the length chosen. Summed, that is a member's focus time by day and week, which story 7.4 gives to the member alone, and `docs/SECURITY_PRIVACY.md`, section 4, promises the list tells "never since when or for how long". The code does what story 7.3 asks; it is the promise that cannot hold as written. The choices: say truthfully, in the document and under the field, that others can see when and for how long a member works; list nobody until they choose it (Q105, option B); or tell less, for example no word at time-up, or changes on a slower beat. Asked as Q109.

## Low

1. **Words typed under "Only you see this while you work." are shown if the member chooses to be seen mid-session (NA-53).** The list reads the member's choice at the moment of asking; a session keeps nothing of what its form said (`apps/worker/src/chapter/working.ts:18-34`, `chapter-store.ts:626-640`). Right: a session is listed only if both it and the member say shown, or the profile's choice says a running session is shown now.
2. **Removal resets "Only you" (NA-53).** `apps/worker/src/chapter/members.ts:102` forgets the choice, and a member invited again is listed without choosing it. Right: keep the choice, or reset to the private value.
3. **The draft of a session's record outlives sign-out in its tab (NA-52).** `apps/web/src/focus/ending.tsx:37-42` keeps it in the tab's storage, forgotten only after an end made from that tab (`:82`); sign-out clears no storage. The app never shows it to another member; the next person at the same tab could read it with the browser's tools until the tab closes. Comment drafts are kept the same way since before this epic.
4. **A shared session cannot be taken back and outlives its member's removal; the box starts as last chosen (NA-52).** `apps/worker/src/chapter/focus.ts:202-212`, `chapter-store.ts:830`, `apps/web/src/focus/ending.tsx:45`, `:121`. Already asked as Q101.
5. **The words of unshared sessions are kept without end, and nothing reads them (NA-52, NA-54).** `apps/worker/src/chapter/focus.ts:198-201`. The retention paragraph of `docs/SECURITY_PRIVACY.md` says nothing of focus sessions; story 12.4's export and deletion should include both tables.
6. **The label and the line admit invisible and direction-changing characters (NA-51, NA-52).** `packages/shared/src/teams.ts:10-11`, used at `packages/shared/src/focus.ts:84` and `:98`. Both are drawn as text, so there is no markup risk; team names and task titles use the same rule.
7. **No limit on session changes (NA-53).** A listed member looping pause and resume makes every open Focus tab ask the list again. The same class as task changes today; the limiter is Q48.

## Checked and found sound

- **Other chapters.** All eight new routes sit under the sign-in and membership checks and open only the asker's chapter's store. Every store method resolves the asker; a paused or removed member gets nothing. Session ids are looked up among the asker's own rows. Broadcasts and the alarm stay inside one store. The local route that makes minutes pass is local only and behind the seed token.
- **Private data inside a chapter.** No address names a member for the week or the goal; a lead gets their own. `weekly_goals` is read only by `week.ts`. The list answers id, name, photo and label, sorted by name. A hidden member has no row, no broadcast and no alarm, also after the store slept. An unshared session never becomes a publication. Nothing of focus is in notifications, emails, the history, search or the connector. Every answer is `no-store`, and the app registers no service worker.
- **Roles.** Every write acts on the session's person and needs the app's own origin. Nobody sets another member's "who sees". Removal deletes sessions and the goal in one transaction.
- **Inputs.** Lengths, minutes and hours are bounded, bodies are strict, the server's clock alone counts time, one open session per member is held by a unique index, a second end is 404 and a replayed start is the same session. No XP is given for focus time yet.
- **Home currency.** Only the operator's local route sets it at the start, from a country validated against the table, which is kept nowhere; afterwards only a member who may change settings. The server clears the limit when the currency changes.
- **Secrets and logs.** None in the change set; tests use invented names and `nucleate.test` addresses.

Not covered: the browser specs and any live browser check; sign-in and the connector's tokens, which this change set does not touch.
