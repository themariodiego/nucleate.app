# Review of the demo door's code

A small change that is not a story, on `chore/demo-door-code`, before story 2.1. The product owner asked for it by answer A18: on the preview the demo door asks for a code, typed once on each device, so that a stranger cannot go in.

## Verdict: sent back

**21 November 2026.** Change set: `git diff 07be0dd...f59d400`, 29 files, 1,173 lines added and 87 removed, of which 322 are a generated snapshot of the migration. Two new subagents who did not see the builder's notes reviewed it at `f59d400`: a code reviewer and a design reviewer. Both return it. The checks were not run by the orchestrator, because a must-fix stands.

### The sentences of A18, and the test that holds each

| A18 says | Held by | |
| --- | --- | --- |
| A code, typed once on each device | `apps/worker/src/demo/door-code.test.ts` ("takes the code once, from the app's own page alone…", "keeps a browser's proof through a deploy, and ends it when the code changes or a year has passed"); `e2e/na-17.spec.ts` ("The demo page asks for the code where the door has one…") | ok |
| Each deploy stores a code in the Cloudflare dashboard, where the product owner reads it | `scripts/lib/demo-code.test.mjs` proves which code is chosen. No test runs the hand-over in `scripts/deploy-preview.mjs` | weak: must-fix 4 |
| …and nowhere else | `scripts/lib/builds.test.mjs`, `scripts/lib/demo-code.test.mjs`, `door-code.test.ts` ("keeps of a proof neither what the browser sends nor the code"), the `DEMO_CODE` mark in `scripts/check-builds.mjs` | ok, with the same gap |
| Strangers cannot go in | `door-code.test.ts` (five tests), `apps/worker/src/demo/demo.test.ts`, the two steps on the preview in `e2e/na-17.spec.ts` | ok |
| One check in the door and one field on the demo page | `typedTheCode` on both routes; the browser test above | ok |
| The connector's registrations and approvals are cleared with it | `door-code.test.ts` ("clears what the connector kept as the door closes…") | ok; should-fix 3 |
| Production has no demo door | `demo.test.ts` ("does not exist where the environment is %j") asks five routes and not the new one | weak: must-fix 2 |

### Must-fix

1. **An error is not said to a screen reader when the form is sent with Enter**, which is the Go key of a phone's keyboard (design). The error is said only by moving focus to the field (`apps/web/src/demo-door/demo-door.tsx:53-57`), which does nothing when the keyboard is already there; the error's line has no role (`apps/web/src/ui/field.tsx:40-44`). WCAG 4.1.3. After the right code, and after a press on a person that the door refuses, focus falls to the page's body. Right: the error is said whichever way the form was sent, focus goes to the field after the error is drawn, and after the right code focus lands on the screen's heading or first person, never on nothing.
2. **`everyRoute` in `apps/worker/src/demo/demo.test.ts:169` lacks `POST /code`** (code). That the new route does not exist in production, staging or with no environment is unproven. Add it, asked from the app's own page: 404 elsewhere, 401 on the preview.
3. **Criterion 1 of the accepted story 1.5 proves less on the real preview than before** (code; `e2e/na-17.spec.ts:352`). Three steps are gone: ten demo people and nobody else, one press that lands in Alpha as a demo lead, and 404 for somebody not in the demo data. A18 forces a change, since a recording is a stranger; but the proof can stay where the code already is. Settled as question Q45: the deploy step itself types the code after the reset, checks the people and one sign-in, and fails the deploy otherwise; criterion 1 already reads that step on GitHub. `docs/TEST_STRATEGY.md:132` still says the preview is shown with "the demo people, one press to sign in".
4. **No test runs the hand-over of the code to Wrangler** (code; `scripts/deploy-preview.mjs:94`). What can be proven here: in `scripts/check-builds.mjs`, a dry run of the preview's build with `--var DEMO_CODE:<an example>` that asserts Wrangler takes it, names `DEMO_CODE` and prints no example value. The rest is named as unproven until the first real deploy (below).

### Should-fix, to be taken in the same round

1. **The limit on tries** (code should-fix 1 and 2, design nit). Ten tries in ten minutes are counted for everybody together, so ten requests every ten minutes from anybody keep every new device out for as long as they go on, and nothing resets it; and every try writes to the directory, also past the limit, so a stranger can spend the preview's database writes for a day. The code has 60 bits, so the limit guards only a code somebody made by hand. Settled as question Q44: no limit; the door takes only a code of the form a deploy makes.
2. **A code made by hand can reach GitHub's log** (code; `scripts/lib/demo-code.mjs:33`, `scripts/deploy-preview.mjs:98-100`). Any text of twelve characters is kept, and after an edit in the dashboard Wrangler prints a diff of the remote configuration with plain variables in it; the masking does not cover a value JSON escapes. Keep only codes of the form a deploy makes (Q44), mask the escaped form too, and correct the comment.
3. **The clearing of the connector's records runs before the new Worker answers** (code; `scripts/deploy-preview.mjs:85`), while the old one, with the open door, still does. An approval given in those seconds outlives the clearing. Clear once more after the new version answers, or, if that costs more than a few lines, say in `docs/PREVIEW.md` that it is a window of seconds on the first deploy.
4. **The people's skeleton before the field** (design). A browser without the code first sees "Choose who to be." and ten grey bars, which then collapse into the form: the card goes from 852 to 366 pixels at 390 wide. `docs/DESIGN.md`, section 4: where it is not yet known which screen follows, the logo stands with an empty card.
5. **A press refused because the code changed** shows the empty form with no word of why (design). A sentence in the error's place, such as "The code has changed. Enter the new one.", and the keyboard in the field.
6. **The button moves between states on a phone** (design). The line under the field is one or two lines by state, and is taken away while a try is sent. It keeps the room of two lines on a phone.
7. **The field does not forgive, and the page does not say what a code looks like** (design). A capital from a phone's shift key or a space is answered "That is not the code." The hint says the shape; the page makes small letters of what was typed and drops spaces before it sends.
8. **The gate's look at the preview** (code). `.claude/skills/epic-gate/SKILL.md:20` runs the smoke test against the preview, and the smoke test signs in through the demo door (`e2e/support/smoke.ts:38`), which now answers 401 there. `docs/TEST_STRATEGY.md:17` and `:154` (budgets and Lighthouse against the preview) need the same look. With Q45 the deploy step is where a sign-in on the preview is proven; the documents say what the gate does now.

### Nits

- `apps/worker/src/demo/demo.ts:22`: "the demo door makes one for whoever asks" is no longer true of the preview.
- No `enterKeyHint` on the field: "go" would say that the key sends.
- The shortest code is written twice (`door-code.ts:20`, `demo-code.mjs:11`); `interface Demo` in `door-code.ts:10` repeats `demo.ts`.
- Rows of `demo_devices` made for an earlier code stay up to a year; a new code could delete them.
- The preview is never asked `POST /api/demo/code` without an `Origin` (403, which costs nothing).
- The hint tells every stranger where the code is kept (code reviewer); the design reviewer wants the hint to say more. Kept: on his phone the product owner needs the place, and it tells a stranger nothing of use.
- The heading still invites, "Try it with demo data", over a sentence that says the page is closed. Taste.
- When the server fails as the page opens, the shared "could not be loaded" card has no way back to sign-in.
- Not from this change: at 320 the people's buttons push the card's content 9 pixels into its right padding.
- Commit `597e5d2` (story 1.5's excuse names criterion 5 alone) is not A18's. It was carried to this change on purpose (`docs/STATE.md`).

### Held, no finding

The form is the sign-in screen's own card, logo, type and one black button. Tokens only. The error is 7.1 to 1 and told by words under forced colours. Tab order is field, button, way back. Nothing is cut or scrolls sideways at 320, 390, 1440 or 568 by 320. The field is set up against a phone's autocorrect and capitals, at 17 pixels, so an iPhone does not zoom. The comparison is of hashes in constant time. Every environment but the local one fails closed. The proof is random, and kept as a hash of proof and code together.

### Unproven until the first real deploy

A session cannot deploy. Whoever reads the first Preview run after this is merged looks for:

- GitHub's token may read the Worker's settings, and the answer carries `DEMO_CODE` as `plain_text` with `text`. If not, every deploy makes a new code and says so, and "once" is lost.
- `--var` arrives as a plain variable whose value the dashboard shows.
- Wrangler's output carries no code.
- Migration 0004 applies to the preview's database.
- The cookie `__Host-demo-door` lasts on a phone's browser.
- The steps of `e2e/na-17.spec.ts` on the real preview pass; they cannot before that deploy.

The design reviewer had no real phone and no screen reader: what a reader hears is read from focus events, roles and the accessibility tree.

## Second review: sent back once more, for one small must-fix

**21 November 2026.** The builder took all four must-fix and all eight should-fix in `f59d400..dc4c831`. The round roughly doubled the change: 1,943 lines added against `07be0dd`, about 1,500 of them code and tests, most of it the deploy's look through the door (question Q45), its stand-in and the reading from GitHub. The orchestrator ran on `dc4c831`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (535 tests in 32 files), `pnpm check` (five lines "ok", the new one "Wrangler takes the demo door's code as a deploy hands it over, names DEMO_CODE and prints no value") and `pnpm e2e` (71 of 71), all passing. A new code reviewer, who saw neither the builder's notes nor the first reviewer's, read the whole change and the round as new code.

### The first review's items

All twelve are taken, each held by a test the reviewer read as failing without its fix: the error as an alert by Enter and by the button, focus on the field or the heading (`e2e/na-17.spec.ts:540-628`); `POST /code` in `everyRoute` (`apps/worker/src/demo/demo.test.ts:175-199`); the deploy's look (`scripts/lib/door-proof.test.mjs`, `scripts/lib/outside.test.mjs:233-324`); the dry run of the hand-over (`scripts/check-builds.mjs:195-205`); no limit, thirty wrong tries without a write (`apps/worker/src/demo/door-code.test.ts:105`, `:141`); a code of another form replaced and blanked (`scripts/lib/demo-code.test.mjs`); the connector forgotten once more after the new version answers (`door-code.test.ts:160`); the empty card, "The code has changed", the button standing still, the forgiving field (`na-17.spec.ts:514-628`). Should-fix 8 was taken in `docs/TEST_STRATEGY.md`; the gate's own skill, which agents of a build do not edit, was changed by the orchestrator in this round (`.claude/skills/epic-gate/SKILL.md`, step 5).

### Asked, and no finding

- **The lock.** The door opens for the exact text of a `DEMO_CODE` that has the form, or for a proof whose hash with the current code is kept and under a year old. A wrong try writes nothing. Every environment but the local one is 404 or asks.
- **`POST /api/demo/reset?connector=forget`** is behind the same environments and seed token as the reset, is 404 in production, and deletes the connector's records in the reset's own batch and nothing more. Only the deploy that made the token can call it.
- **Leaks.** The look's messages carry statuses and names, never the code, a proof or a session, and are blanked again before they are printed. The notice is a constant sentence. The look signs out, also when it fails.
- **No test was skipped.** The tests removed are those of the limit (Q44).
- **The migration**, rewritten in place: its snapshot differs from 0003 by `demo_devices` alone and matches the schema.

### Must-fix

1. **The reader of the deploy's line can show an older deploy's line as the newest deploy's** (`scripts/lib/outside.mjs:258-262`, `:292-293`). When GitHub refuses or fails the listing of a run's jobs, `stepOfJob` answers nothing, and the caller reads that as "did not reach the step" and goes on to the run before. One failed answer for the newest run, and criterion 1 of story 1.5 passes on a deploy that is no longer the preview's. Right: a listing that is not a list ends the search as missing, in GitHub's words, with a case in `outside.test.mjs`; the same for a refused read of the notes (`:263-267`), which today says "left no word".

### Should-fix, to be taken in the same round

1. **The deploy's look never asks as a stranger** (`scripts/lib/door-proof.mjs:43`), so it passes on a preview whose door is open to everybody. Before the code is typed, `GET /api/demo/people` without a cookie must answer 401, with one more fault in the stand-in.
2. **The reading is bound to no branch** (`outside.mjs:283-294`). A run of the workflow from any branch whose copy has a job and step of those names is taken. Take only a run whose branch begins `epic/`, with a case, and make `docs/TEST_STRATEGY.md:156` say what is bound.
3. **The deploy's tail is held by three substrings of its source** (`scripts/deploy-preview.mjs:123-149`, `scripts/workflows.test.mjs:332-335`): that a failed look fails the deploy, that the notice is written only after it, that a new code asks the reset to forget the connector. Right: the tail (reset, look, line) as one function in `scripts/lib/` that takes `fetch` and `say`, tried against the stand-in.
4. **The look does not ask again** (`door-proof.mjs:43-48`), while the reset before it is retried for two minutes because the version before may still answer. Retry the first request briefly.
5. **Criterion 1 lost one more thing than Q45 names**: at `07be0dd` the recording drew the people's page and Alpha's home on the preview under the headers as served, and held that the policy refused nothing there. No signed-in screen is drawn under the served headers anywhere now. Said in the row of `docs/TEST_STRATEGY.md` and in Q45's record; drawing one in `pnpm check` is carried to story 2.1, whose screens are the first that need it.
6. **The documents claim more than the code does** (`docs/ARCHITECTURE.md:88`, `docs/PREVIEW.md:61`): a code of the form typed into the dashboard by hand, such as `0000-0000-0000`, opens the door and is kept. They say that only the form is checked, and that a code written by hand is as weak as it was made.
7. **After the code is deleted in the dashboard**, the sessions and approvals of whoever had the old one live until the next deploy's reset. `docs/PREVIEW.md` says to start the deploy at once, and why.
8. **A new code is said in a log line only**, though it asks every device again and forgets the connector. On GitHub it is a `::warning`, so the run's page shows why.
9. **The components page shows no field with the new `steady` prop** (`apps/web/src/components-page/components-page.tsx:216-227`).

### Nits

- `apps/web/src/ui/field.tsx:46-50`: the key is constant, so two refusals with nothing sent between are said once; the comment says otherwise.
- `door-code.test.ts:107-112`: assert that the directory was written for the right code, so "writes nothing" cannot pass empty.
- `door-proof.test.mjs`: no case for the lead refused, or for 204 without a cookie.
- `demo-code.test.mjs`: the cases of a settings answer that is `null`, `{}` or has a null binding are gone.
- `demo-code.mjs:84-90`: a replaced value of one character blanks every such character in Wrangler's output.
- The grouping in fours is written twice more beside the shared form (`demo-code.mjs:20`, `demo-door.tsx:114`).
- Size: it should have been three changes (the lock; the deploy's look and its reader; the form's screen). What could go: `doorOpenedOnGitHub` folded into `stepOnGitHub`, and the blanking of a replaced value's JSON form.

### Unproven until the first real deploy, added to the list above

- Node's `fetch` on GitHub's machine sends the `Origin` and `Cookie` the look sets, and the real Worker answers in the shapes the stand-in assumes. The stand-in and the look are by one hand.
- GitHub turns the `::notice` line into a note on the job that the test's token may read.
- The deploy command now imports a TypeScript file (`scripts/lib/demo-code.mjs:2`) and needs Node 22.18 or later on GitHub's machine.
- The reset with `?connector=forget` on the real preview.
- What Wrangler writes to its own log file on a failed deploy.

### The design reviewer's second look: approve

A new design reviewer drove the local app at `dc4c831` as the preview would answer it, at 320, 390 and 1440, at 13 widths for the button's place, at 568 by 320, with forced colours and with reduced motion. No real phone and no screen reader: "said" means an alert drawn, read from the page's changes, its focus events and the accessibility tree.

**The first review's design items are fixed as a person meets them.** By Enter and by the button the error is a new alert each try, with focus on the field. After the right code focus is on the title; after a refused press the alert says "The code has changed. Enter the new one." with focus on the field. The empty card has exactly the form's room, so nothing shifts as the form arrives. The button's top is the same pixel in all 13 states of the form at each size. Capitals, missing hyphens, spaces, dashes, quotation marks and a full stop all send the same code.

**Should-fix, to be taken in the same round**

1. **With the door open the page now jumps where it did not before**, which is the local app and every device that has typed the code: the product owner's phone on each visit after the first. The empty card is the form's size; then the people come, the logo moves from 158 to 32 and the card grows from 384 to 852 at 390. Measured shift 0.147 at 390. Right: the browser remembers that it last saw the people (a mark that says nothing of the code) and draws their skeleton then, or the empty card starts at the top so the logo never moves (`apps/web/src/demo-door/demo-door.tsx:203-209`).
2. **A second press where "Open the preview" stood signs the person in as a demo member.** When the people arrive, one person's button is exactly under the finger; a second press 350 ms after the first signed in. Right: the people's buttons take no press for a moment after they are drawn in the form's place, or nothing pressable lands where the button was.
3. **After the right code the keyboard is on the title and nothing shows it** (`demo-door.tsx:50-54`). The app's other place that gives the keyboard to something that is no control, `main` through `giveKeyboardTo`, draws the ring. One way: the title shows the ring while the keyboard is in use, or `docs/DESIGN.md`, section 8, says a title given the keyboard shows none.
4. **The hint is two lines from 320 to 412 where the guide gives a field one, in words that say half** (`apps/web/src/demo-door/words.ts:19`). "Three groups of four, as in the Cloudflare dashboard." does not say four of what, nor what to look for there. Right: one line at 320 (about 35 letters) that shows the shape and names the variable, `DEMO_CODE`.
5. **The guide and the components page did not follow the shared `Field`.** The components page shows no field with `steady`; `docs/DESIGN.md`, section 4, does not say that an error is read out as an alert or that a field can keep two lines of room on a phone.

**Nits.** Enter twice on an empty field says its error once, because the error's key is constant (`apps/web/src/ui/field.tsx:46-52`). The components page now speaks as it opens. From 480 wide nothing keeps the room under the field; with Roobert the hint may wrap. A typed o, i or l, which no code holds, is not read as 0 or 1. `---` is answered "Enter the code first." Unproven without a phone: after a refusal sent by a tap, an iPhone may not raise its keyboard for focus set from script.

## Third review, of the second round alone: four tests are missing

**21 November 2026.** The builder took the must-fix and the should-fix items of the second review in `2eb465c..06dc58b`. The orchestrator ran on `06dc58b`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (546 tests in 32 files), `pnpm check` (five lines "ok") and `pnpm e2e` (71 of 71), all passing, and read the must-fix's diff. A new code reviewer read `git diff dc4c831..06dc58b` and nothing else.

**What it found right.** Nothing is wrong in the product's code. The lock is right, no proof is lost and no code leaks.

- The must-fix is fixed: a jobs listing that is refused or is not a list, and a refused read of the notes, end the search as missing at the newest run's address (`scripts/lib/outside.mjs:214-223`), and the case at `scripts/lib/outside.test.mjs:300-314` fails on the old logic in both halves. The other caller of `stepOnGitHub` proves what it did.
- A failed look fails the deploy, and the notice is written only after the look returned (`scripts/lib/door-proof.mjs:163-164`). No code, proof or session reaches a message, the notice or the warning.
- The mark in the browser's storage is the constant `people` and holds nothing of the code; a stale one shows constants of the bundle and is cleared by the door's 401. The 700 ms are tied to having just typed the code, with no timer. A typed o, i or l is read only in what is sent.
- The documents the round touched say what the code does.

### Must-fix: four behaviours of the round without a test that fails without them

1. **The retry of the code's own request** (`scripts/lib/door-proof.mjs:65-66`). With the retry cut to the stranger's question alone, every case passes: the stand-in's version before is only ever the open one. Right: a fault where the version before answers the stranger 401 and the code 401 twice, then takes it; the pass and the number of waits asserted.
2. **That the deploy command makes the look at all** (`scripts/deploy-preview.mjs:116-124`). The three substring tests went, and what replaced them tries the function, not its call: the lines can be deleted and `pnpm test` passes. Right: the call held in the commit, by one assertion on the command's source or by moving the catch into a function that is tried.
3. **A typed i read as 1** (`apps/web/src/demo-door/demo-door.tsx:120`). The test types o and l only.
4. **A browser that keeps no marks gets the form's room** (`demo-door.tsx:46-60`). Without the two guards a refusing browser throws as it draws, and no test notices. Right: a step whose storage throws, which gets the form and then the people.

### Should-fix, taken with them

- The round removed all blanking of a value that stood in the code's place, where the nit named its JSON form only. It opens nothing; but what a person typed there by hand can be read in the run's log. Blank it as it is (`scripts/lib/demo-code.mjs:82-83`, `scripts/deploy-preview.mjs:109-113`).
- The stand-in's reset takes any request, so nothing holds that the seed token is sent, and to the reset alone (`scripts/lib/door-proof.test.mjs:53-54`).
- Up to five answers of 200 to a stranger are forgiven on every deploy, and the stranger's question is never asked after the code is taken. One more ask as a stranger at the end makes the newest version's answer the last word (`door-proof.mjs:61-69`).
- The test of the second press asserts nothing about what is under the point, so a changed layout passes empty (`e2e/na-17.spec.ts:629-632`).

### Carried, not fixed now

- The two presses of that test must land within 700 ms of real time, so a very slow run fails it for the machine and not for the page.
- A 500 to the stranger is reported as "names its demo people" (`door-proof.mjs:70-73`).
- "Loading the demo data afresh" is said after the wait of up to five minutes, where `docs/PREVIEW.md:134` files that wait under the line.
- Cloudflare's words go into a workflow command unescaped (`door-proof.mjs:159-160`).
- The door's line is found by the step's name in any job, and the first page of notes alone is read (`outside.mjs:217`, `:220`).
- `docs/DESIGN.md:119` and `:130`: "again for the next error" holds only with a new sentence or number; a page may draw the room it remembers.
- Any refusal, offline or a 500 among them, clears the mark; a press in the 700 ms is dropped with no sign.
- When the settings cannot be read, the live code is unknown to the deploy and so never blanked, as before this round. It shows only if Wrangler prints it and then fails.

**The orchestrator's decision.** This is a third return, one more than a story is allowed (`docs/ORCHESTRATION.md`, section 6). The change is not a story, nothing can be built past it (answer A18: the door is shut before story 2.1 lets anybody write), and what is asked is tests for code that three reviews found right. So the builder makes one short pass for these items alone, and the orchestrator reads it, runs the checks and breaks each of the four behaviours to see its test fail. No fourth review.

## Verdict: approve, after three rounds

**22 November 2026.** The builder's short pass is `84731d8..da8f868`: 128 lines added and 32 removed in 7 files, tests and the four small items, no document. The orchestrator read it and ran on `da8f868`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (548 tests in 32 files), `pnpm check` (five lines "ok") and `pnpm e2e` (72 of 72), all passing. No fourth review was made, as decided above.

**The four behaviours, broken by the orchestrator one at a time, and the test that failed for each:**

| Broken | Failed |
| --- | --- |
| The code is typed once only (`scripts/lib/door-proof.mjs`) | `door-proof.test.mjs`, "the look types the code again while the version before, which has another code, still refuses it" |
| The deploy command no longer calls the reset and the look (`scripts/deploy-preview.mjs`) | `workflows.test.mjs`, "gives the token to nothing that installs or builds: one step gets it, the last, and that step is the deploy command and nothing around it" |
| A typed i is not read as 1 (`apps/web/src/demo-door/demo-door.tsx`) | `e2e/na-17.spec.ts`, "The demo page asks for the code where the door has one, and says what is wrong with a try" |
| The browser's storage is read without its guard | `e2e/na-17.spec.ts`, "The demo page opens in a browser that keeps nothing for it: the form's room, then the people" |

Each was put back, and the tree was as the head has it afterwards.

**Taken with them:** what stood in the code's place is blanked again as it is; the stand-in's reset takes the seed token alone, and a case holds that the token goes to the reset and to no other request; the look asks once more as a stranger after it has signed out, and a door that opens to everybody once the code is taken fails the deploy; the test of the second press asserts that a person's button is under the point.

**The whole change** is `git diff 07be0dd...da8f868`: about 1,800 lines of code and tests, three times the guide. Most of it is not the lock but what proves it from GitHub: the deploy's own look through the door (question Q45), its stand-in and the reading of its line. What is carried is under "Carried, not fixed now" above and in `docs/STATE.md`. What only the first real deploy can show is listed twice above; the first Preview run after the merge is read against that list.
