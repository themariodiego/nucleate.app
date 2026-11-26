# Review of NA-28, story 3.1: create a task with a clear finish line

## First pass (26 November 2026)

Range `603c57e..41dab46` on `story/na-28`, code head `1147d6a`. A fresh code reviewer read from git; the orchestrator ran the five checks alone on `41dab46` (typecheck, lint, 894 tests, 212 browser tests, `pnpm check` with isolation 119 of 119 and the shell at 149.3 KB of 180), all green; the design reviewer then looked at 320 by 568, 390 by 844 and 1280 by 800, in forced colours and at 200% and 400%, with axe clean on about 100 runs.

**Verdict: returned.** Code: approved, no must-fix. Design: two must-fix, both small. With them goes the product owner's answer A32 (why it matters is needed to publish).

Criteria: all five proven by their tests (`e2e/na-28.spec.ts:137, 230, 289, 357, 401`). Rule 1 holds: the three routes sit behind the membership check and reach only `chapterStore`; the isolation suite asks them with a draft of Beta's. Roles hold: a member gets 403 before a row is looked for; drafts and others' suggestions reach no member; `/contents` lists published tasks only. The migration adds columns only. No earlier test weakened.

### Must-fix

1. **The components page shows neither `TextArea` nor `--leading-reading`** (`apps/web/src/components-page/`, unchanged in the range), against `docs/DESIGN.md` line 111. Right: a field of several lines with hint and error under "Inputs", and the reading line height under "Type".
2. **The form's loading skeleton is the reading page's four bars**, so the card grows from about 280 to 1,200 pixels when the form arrives, against `docs/DESIGN.md` line 137. Right: at `/task/new` the form's own skeleton, as Settings has.
3. **Answer A32:** a task is published only with a title, why it matters and what done looks like. One rule in `packages/shared/src/tasks.ts`, asked by the page, the route and the tests; AC2's test and film cover "why" too; the hint says which fields publishing needs ("Needed to publish."), with `aria-required`.

### Should-fix

Code:
- `apps/worker/src/chapter/tasks.ts:113`, `packages/shared/src/tasks.ts:34-35`: `changeTask` rewrites all a task says, guarded only by the moves table and `from !== 'open'`. Once story 3.3 adds `in progress → open`, a `PUT` with `state: 'open'` would rewrite a claimed task. Right: one shared predicate "not on the board" (`suggested`, `draft`, `declined`) asked before the table, and used in the six places that spell `state === 'open'` (`tasks.ts:48-49`, `chapter-store.ts:589`, `board-screen.tsx:81-82`, `task-screen.tsx:53,116`, `task-form.tsx:141`).
- `packages/shared/src/tasks.test.ts:28`: self-moves in `canBecome` that nothing can ask for; keep `declined → declined` only.
- `apps/worker/src/chapter/tasks.ts:116`: a decision against a suggestion keeps neither who decided nor when. Two nullable columns now, or carried to the history change (A30).
- `apps/worker/src/api/tasks.test.ts:138`: nothing pins A34; add the member who coordinates a team: 403 on a draft, on publishing, on deciding; 201 on a suggestion.
- `apps/web/src/tasks/task-form.tsx:107-110`: every 409 reloads and drops what was typed; tell `moved` from `noTeam` and `noPlaybook`.
- `task-form.tsx:56-256`: a 200-line function; take `send` and the buttons out.
- Beyond the criteria: XP on sizes handed to every member (`settings.ts:45`, `tasks.ts:110`); the rail's mark; the tag's edge (carried from NA-18, taken).

Design:
- The title of a suggestion or draft is cut in the one-line field (26 of 80 letters at 320); show it whole or let the field wrap.
- After "Draft saved." or "Suggestion sent." on a phone, what was written is under the board and out of the window; nothing at the top says a suggestion waits.
- Forced colours: "What done looks like" loses its tint and has no edge (DESIGN line 160); give it the tag's unseen edge.
- Every chapter screen stands in the form's 440-pixel column (`chapter-shell.tsx:93`); `max-w-reading` and `max-w-board` are used by no screen. Story 3.2 needs the board's width; the task page would read better at reading width.
- A member's declined suggestion says "Not published" and no next step; a published one leaves "Your suggestions" without a word.
- Board to form or task by keyboard: the pressed control is gone and the keyboard is on nothing.
- What is typed is lost on leaving, and there is no Cancel (carried for Settings too; weighs more in 3.4).

For later stories: 3.2 cannot hold four columns in the 440 column, and rows of underlined titles will not fit a 250-pixel column; 3.5 needs a "waiting for you" place near the top, since "Drafts and suggestions" under a full board is far down and unannounced.

### Nits

Empty state "No open tasks" unreachable and undrawn; the board's skeleton is two rows where three arrive; ` · ` written three times; a schema refusal naming neither field says nothing; one query per task for the suggester's name; "oldest first" is by when written, not published (3.2 owns the order); `oneLine` imported from `teams.ts`; a film step named by the button the next step presses; no browser step opens a declined suggestion as a lead; uneven gaps on the form; "No answer. Check the board."; "Draft" as a page title; "Suggest a task" against "Suggest task"; seven hints, two restating their label; demo data has no task with a team and a due date, no draft, no suggestion; an old local store reads its examples as drafts.

Seen on the way, not this story's: under forced colours the rail's mark of the current place is gone, and an error under a field looks like a hint.

### Decided by the orchestrator for the fix round

Taken: the three must-fix; the shared predicate and its six places; self-moves; the decider on the row (two nullable columns); the A34 test; the 409 told apart; `send` and the buttons out of `TaskForm`; the cut title; the forced-colours edge on "done"; the declined suggestion's next step and a word when a suggestion is published; "Suggest a task" and the hints that restate their label; the demo data gains one task with a team and a due date. Carried to story 3.2: the shell's widths, the board's skeleton rows, the order, the place for what waits on a lead, where the keyboard lands after a row is pressed. Carried to story 3.4: what is typed being lost and no Cancel. Carried to the gate: the XP on sizes handed to members (say in the hand-over whether 3.2 needs it), the rail's mark under forced colours, the error that looks like a hint.

## Second pass (26 November 2026)

Range `6ec8898..5b023e3` on `story/na-28`, the fix round. The same code reviewer read the diff from git; the same design reviewer looked again at 320, 390 and 1280, with axe clean on every screen reopened; the orchestrator ran the five checks alone on `a01a39c` (see the ticket for the counts).

**Verdict: approved, In Review → In QA.** No must-fix from either reviewer.

What held: both design must-fix are gone (the components page shows the field of several lines and "Reading, 1.5"; the new task's form waits in its own shape, the card's height the same before and after at every size). Answer A32 is in: "why" and "done" are each needed to publish, said in the hint, marked required where the form can publish, refused with their own sentence; a draft still saves without them. Each decided item has its test, and the builder's red-before claims match the diff. Isolation held: the decider's two columns are told to nobody, `yours` is worked out in the store from the reader, the isolation suite's picture of Beta reads every table whole, and `storeWithoutMembership` is still called once. Earlier tests were adjusted, not weakened.

The builder's departures, all accepted: `draft → draft` stays in the moves table (Save draft on a kept draft asks for it; the first pass was wrong there); a member's published suggestion stays under "Your suggestions"; `aria-required` only where the form can publish; a declined suggestion says "Not published. Ask a lead or coordinator why." since no reason is kept; the title is a one-line field that grows.

### Carried

- Story 3.2: the shell's single 440 column cannot hold four columns or a reading page; the board's skeleton rows; the order; work that waits on a lead sits under the board with no cue at the top; the keyboard is on nothing after Board to form or task; field gaps uneven on phones.
- Story 3.3: a member's published suggestion stays under "Your suggestions" for good, bound the list once notifications exist; a behavioural test of `canBecome`'s "not on the board" guard when the first on-board state arrives; `task-screen.tsx:137`, a fetch outside `useAnswer` whose failure is swallowed, matters once a team or playbook can be gone.
- Story 3.4: typed text is lost without a word on leaving the form, and there is no Cancel.
- Gate: the title field shows one scrolling line where a browser lacks `field-sizing` (look in Safari and Firefox); `ui/skeleton.tsx` imports `Bar` from a screen, move it into `ui/`; `isolation.test.ts:51` should hold the title of Beta's demo task in `wordsOfBeta`; the XP on sizes handed to every member stays (the form's Size menu and the task's page read it; 3.5 wants it again); the rail's mark under forced colours; an error under a field looks like a hint.
- Product owner: whether a reason is kept with a decision against a suggestion (question in `docs/handoff/questions.md`).
