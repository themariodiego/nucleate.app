# Review of NA-34, story 3.7: get nudged about due and quiet tasks

## First pass (27 November 2026)

Range `d006348..6e9df02` on `story/na-34`. A fresh code reviewer read from git; a fresh design reviewer looked at the nudged states (its findings below); the orchestrator ran the five checks alone on `4c45eea` (code head `6e9df02`): typecheck pass, lint pass, 1014 tests, 250 browser tests (14.4 minutes, story 1.4's AC2 green again now that GitHub's run opened its artifact), `pnpm check` pass with isolation 157 of 157 and the shell at 161.7 KB of 180.

**Verdict: returned.** Code: one must-fix. Design: approved, no must-fix, five should-fix taken in the same round. The product owner's answer A41 keeps the nudges' hour, snooze and place as built.

Criteria: all three proven by their tests (`e2e/na-34.spec.ts:134, 194, 294`), red without the code; the hour (nine by the chapter's clock, UTC with no zone) proven at the Worker. Rule 1 holds: the alarm runs inside the chapter's store on its own database; the three routes sit behind the membership check and in the isolation suite with bodies; the days-pass path is behind the build switch, the seed token and a store that throws elsewhere, so no production browser reaches it; migration `0013` adds only; the unique index holds "once a day per task and kind" under a double wake. `nudgeRules`, `addDays` and `momentOf` in `shared`; `tell` and `did` reused as carried; earlier tests adjusted, not weakened; S36 sound.

### Must-fix

1. `apps/worker/src/chapter/tasks.ts:59-62`: `givenBack` reads the newest `given-back` event whatever came after it. Until now a task reached Open only by a give-back; a task given back by A with a reason, then held by B and returned by the store, shows "Given back by A: “…”" on its page, which is false. Right: as `sentBack` does, read the newest event of any kind and answer only when it is a `given-back`; add the case to the Worker tests (give back, claim anew, return: `givenBack` null).

### Should-fix (taken in the fix round)

- `chapter-store.ts:571-580`: `setAlarm` and `deleteAlarm` fired with `void`, `alarm()` synchronous; Cloudflare's examples await both and declare `alarm` async. A rejected `setAlarm` is an unhandled rejection with no retry.
- `nudges.ts:98-101`: a snooze skips the whole task, so a due-today nudge inside the snoozed day is never written. The story snoozes "a nudge": put off the question alone, never the due-date nudges (decided by the orchestrator, minor).
- Decision 5: the holder is told nothing when their task returns to Open and may find it gone with only the activity saying why. Tell the holder too (decided by the orchestrator, minor): one more notification, no email.
- `chapter-store.ts:550-562`: a chapter from before this story, or one whose alarm failed six times, sets no alarm until its next task write; on wake, after migrating, run one pass when `getAlarm()` is null and anything is held; a zone change in `changeSettings` runs no pass, so the alarm stays at the old morning.


Design (taken in the fix round):
- The question "Are you still on it?" is dressed exactly like "Hand in your work" and the eye lands on "Send for review"; set it apart as the send-back comment is (the accent tint), or at least its sentence in ink at body size.
- At 390 and 320 the two answers stack and Snooze, a quiet button, lands on its own line indented with no edge; full width under Yes, or no side padding when it starts a line.
- After Snooze the keyboard goes to "Send for review", past the sentence that took the group's place ("Snoozed. No nudge about this task until …"); the rule says "else its sentence". After Yes, "Send for review" is a fair landing; say so in DESIGN.
- The refused second snooze stands two groups below the press and says what happened, not what to do: "You snoozed this once already. Answer with Yes, still on it."
- Home keeps every question listed after it is answered or the task returned, with nothing marking it as over, and its link leads to a page with no question; mark it over (or drop it) once answered or returned.

### Nits

"You snoozed this once already." twice in `text.ts`; `tasks` listed twice in `aged`; `SnoozedLine` reads `Date.now()` at render alone; `#boardChanged` broadcasts for `still-on-it` and `snooze`, which move nothing; `3 * 24 * 60 * 60 * 1000` by hand where `answerBy` is the helper; `askedOf` checks the holder directly as `submitTask` does, holder-only still no `can()` action (a question for the gate); Home's nudges state a fact and leave the next step to the link; the components page shows the question group at rest alone.

### Carried

- Gate: the answered or stale state of a question on Home for Epic 4's bell; the question's weight against the primary button once Epic 4 reshapes Home and the task page; one keyboard rule for a group that leaves a sentence behind; `askedOf` and `submitTask` check the holder directly, holder-only as a `can()` action or not; `told` asks three more queries per held task.

### Size

About 720 lines of product code against the aim of 400. Separable: the alarm, the index and the due nudges with the days-pass path first; the question, the answers and the snooze after. Not split now; noted for the epic report.

## Second pass (27 November 2026)

Range `e65102b..7fe8627` on `story/na-34`, the fix round. The same code reviewer read the diff from git; the same design reviewer looked again at 320, 390 and 1280 with axe clean; the orchestrator ran the five checks alone on `d883342`: typecheck pass, lint pass, 1017 tests, the browser suite 249 of 250 in 14.4 minutes with the one failure story 3.5's AC3 falling in its setup on the chapter-start 409 (the known collision in the test support, seen now in four stories of this epic and handed to a fix of its own), `pnpm check` pass with isolation 157 of 157 and the shell at 162.0 KB of 180.

**Verdict: approved, In Review → In QA.** No must-fix from either reviewer.

What held: the must-fix is taken (`givenBack` reads the newest event of any kind and answers only for a give-back; the Worker case was red before); the alarm is awaited and `alarm()` async, so a rejected `setAlarm` fails the handler and the runtime retries six times with backoff and then stops, and the passes stay idempotent through the unique index and the return by state, so a retry writes nothing twice; the wake pass runs only when no alarm is set, and a zone change moves the alarm (tested); a snooze puts off the question alone and a due nudge still goes out in the snoozed day; the holder is told of a return (`unanswered`), to the holder alone; a question answered or over is marked so on Home for its reader; the question stands apart on the accent tint; the stacked answers, the keyboard's landings, the refusal's next step and the components page's variant as the design asked. Earlier tests adjusted, not weakened.

### Carried

- Gate: a wake pass that throws inside the store's constructor (`blockConcurrencyWhile`) resets the object and blocks the chapter until it succeeds; make that pass fail soft, with a test. `over` adds three queries per quiet row and `told` three more per held task (one line for the gate's query count). `text.ts` still holds "You snoozed this once already." twice. `SnoozedLine` reads the clock at render alone. Holder-only (`askedOf`, `submitTask`) as a `can()` action or not. The first pass's gate list (the answered state of a question on Home for Epic 4's bell; the question's weight against the primary button; one keyboard rule for a group that leaves a sentence behind).
