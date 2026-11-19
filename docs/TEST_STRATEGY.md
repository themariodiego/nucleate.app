# Test strategy

The rule from the workshop: a story is proven in a real browser, criterion by criterion, not in anyone's opinion. Around that sit faster, lower tests for rules and data, and a few whole-product checks at each epic gate.

## 1. Layers

| Layer | Tool | What belongs here | Runs |
| --- | --- | --- | --- |
| Unit | Vitest | Pure logic in `packages/shared`: permissions table, state machines, XP rules, dates and time zones, the calendar file | Every round |
| Worker and store | Vitest with Cloudflare's Vitest plugin. Storage is isolated per test file, so each test makes its own chapter | Chapter object methods, migrations, sign-in, rate limits, the outbox, alarms (fired by the test helper, with the time passed in) | Every round |
| Browser, per story | Playwright, `verify` project | One test per acceptance criterion, named `AC<n>: …` | Every round |
| Browser, evidence | Playwright, `evidence` project: human pace, 1280 by 720, video, title card, captions, and an MP4 copy for phones | The same tests, recorded | QA stage |
| Browser, phone | Playwright, `phone` project: Chromium at 390 by 844 with touch. Chromium is the only browser installed, so this is a phone's size, not a phone's own browser | The smoke test (`e2e/smoke.spec.ts`) and any test tagged `@phone` | Every `pnpm e2e` |
| Isolation | Vitest and Playwright | Every route and connector tool, called as an Alpha lead for Beta's records, must be refused | Every round after story 2.9 |
| Connector contract | An MCP client in tests | Tool list, input schemas, refusals without consent, results scoped to the member | From story 1.6 |
| Accessibility | axe in Playwright | Every screen a story touches | Every round for UI stories, all screens at the gate |
| Budgets | Bundle size check, Lighthouse against preview | The numbers in `docs/ENGINEERING.md` | `pnpm check`, epic gate |

## 2. Writing browser tests

- One spec per story: `e2e/<key>.spec.ts`, for example `e2e/na-30.spec.ts`.
- One test per criterion, in the story's order, named `AC1: …`, `AC2: …`.
- Use `test.step("…")` with a short caption for each visible step. The evidence videos show these.
- Sign in through the `as` fixture as a demo person: `await as('alpha.lead')`, `as('alpha.member2')`, `as('beta.lead')`. It asks the app's demo door for a session, with the seed token of this machine and no password, and the test's browser is signed in from then on. Each call starts a session of its own and none is saved or shared, so a test may press Sign out. A test starts signed out. Calling `as` again signs the same browser in as someone else.
- No spec needs the demo data reset. If one resets it all the same (`pnpm seed`, as story 1.1's does), nobody is signed out and no id changes: demo people keep their ids and their sessions through a reset.
- Find elements the way a person would: by role and name. A test id is a last resort.
- Each test sets up what it needs through the API or a seed helper, and does not depend on another test.
- Time-based behaviour (nudges, digests, the weekly reset, link expiry) is tested with a controlled clock, never by waiting. The server reads the time from one function. Lower tests pass the time in. Browser tests set it through a helper that exists only in local runs.
- A test that passes and fails by turns is a bug. Read the trace and fix the cause. Never add a retry or a sleep to hide it.
- Take `test` from `e2e/support/`, and keep anything a viewer must read on screen with `hold(page)`, never with a bare wait. A video shows the frames the recorder was handed, which is not always what the page shows: under load a frame can arrive late or not at all. `hold` makes the video catch up with the page before it waits. Every rest in a recording goes through that catch-up: the title card, the end of each step, `caption` and `hold`. A test that passes ends with every page of its browser context held, the pages it opened itself included. A page in a context the test made for itself (`browser.newContext()`) is the test's own to `hold`.

- Accessibility: `expectNoAccessibilityViolations(page)` from `e2e/support/accessibility.ts` runs axe with the WCAG 2.2 A and AA rules on the screen as it is at that moment. It fails on what axe finds and on what axe could not work out, so nothing is left for a person to remember to look at. Call it for every screen a story touches, in each state worth checking. Axe waits on the page's clock, so resume a stopped clock first. The caption strip of a recording is not part of the screen: the check hides it while it looks and puts it back.
- What a design reviewer would measure, a test can assert: `e2e/support/measure.ts` has the colours a screen draws with, contrast, the focus ring, what sticks out of the window, what stands too close to something, and the fonts text was really drawn with.
- `caption(page, words)` says in the test's own words what the page shows now, such as a number that was just measured, and rests while a viewer reads it. The words take the place of the step's name in the caption strip. The strip is along the top of the window: pass `'bottom'` when the proof is at the top. In a sequence a viewer follows one by one, such as presses of Tab, a short caption for each (`Tab 3 of 15.`) is the pause between them.
- A page of the suite's browser can never lose window focus: it is a headless shell with no window. A test about a window that loses focus starts Chromium whole (`playwright.chromium.launch({ channel: 'chromium' })`) and switches off Playwright's pretence of focus for its page (`Emulation.setFocusEmulationEnabled`). `e2e/na-14.spec.ts` has the one example.

### What a recording adds

`pnpm e2e:evidence <spec>` runs the same tests in the `evidence` project. Nothing in a spec is written for it: `e2e/support/evidence.ts` does this for every test.

- **A title card** first, for three seconds: the story's key, from the name of the spec, and the name of the test.
- **A caption for each step.** A `test.step` writes its name in a strip along the top of every page of the test when it starts. So a step's name is a sentence a viewer can read, and says what will be seen.
- **Human pace.** When a step is done, the recording rests on what it led to for two seconds, or longer if its name takes longer to read. Inside a step things happen at the machine's speed, so a step is one thing a viewer can take in.
- **1280 by 720**, as `video.webm` in the test's folder under `test-results/`, and beside it **`video.mp4`** (H.264), which every phone plays. The copy is made by a reporter (`e2e/support/mp4-copies.ts`) with the machine's `ffmpeg`. A run that cannot make a copy fails and says why.

The title card and the strip are drawn by Playwright over the page (`page.screencast.showOverlay`), not in it: they take no click, a test does not measure them, and they stay when the page goes elsewhere. Two things to know. The strip is off the screen for a moment while a new page loads. And it covers its edge of the window, 59 pixels of it or 94 with two lines, so a test whose proof is at that edge names the other.

`e2e/support/video.ts` reads a video file back: its size and length (`probe`), what it says along its top edge and for how long (`scenesOf`), and single frames (`frameOf`). Story 1.3's first criterion is proven with these, from the file a real run saved.

A test that starts a run of its own, as that one does with `pnpm e2e e2e/smoke.spec.ts`, gives the run a folder of its own through `E2E_OUTPUT`. Without it the inner run clears the results of the run it was started from.

### Criteria that are not about the app

Some criteria are about a terminal or GitHub: `pnpm app:doctor`, the checks on a pull request, a merge that marks stories Done. A browser cannot film a terminal. For those, the test runs the real command or reads the real state, and shows the real output on a plain evidence page, which is what gets recorded. The assertion is on the real result, never on the page. Where even that is impossible, because only the product owner can do the thing, the evidence is a link to the real thing on GitHub, recorded on the ticket with `--url`.

## 3. Demo data

`pnpm seed` creates two chapters that never change shape:

- **Alpha:** a lead, a coordinator, three members, two teams, a handful of tasks in every state, two playbooks, one upcoming and one past event.
- **Beta:** the same shape with different names, used to prove isolation.

The two chapters and their five people each exist from story 1.1. The rest of this shape arrives with the story that builds each area: a story that adds a table extends `pnpm seed`.

All names are invented and obviously so. No real person, email or organisation ever appears in seed data, tests, screenshots or videos.

## 4. What every story's tests must cover

Beyond its criteria, a story's lower tests cover:

- each role that may and may not do the thing
- the other chapter (isolation)
- empty input, too-long input and the wrong type
- doing it twice, and two people doing it at once where that can happen
- what the person sees when it fails

## 5. The regression suite

Every accepted story's spec stays in the suite and runs in the regression step of every later story. The suite must stay fast enough to run in full on every round: aim for under ten minutes on a laptop, run in parallel, and split slow specs before they slow everyone down.

## 6. Checks on every pull request (CI)

The same commands as the factory loop, from a clean install: typecheck, lint, unit and worker tests, the whole browser suite on desktop and phone, `pnpm check`. Failed browser tests upload their trace and screenshots. CI never has production credentials.

## 7. At each epic gate

`/epic-gate` adds: the whole suite from a clean install, accessibility on every screen the epic touched, budgets against the preview, the design reviewer across the epic, and the security reviewer where `docs/SECURITY_PRIVACY.md` says so.

## 8. Before real members use it

- Story 12.8: an independent security review of the whole app.
- Story 12.10: the walk-through in `docs/UAT_SCRIPT.md`, by a lead, a coordinator and a member, on the preview environment.
- Then a four-week pilot with Nucleate Denmark, with feedback coming in through the app's own feedback button.

## 9. What is not tested by machines

Whether the app is pleasant, whether the words are right and whether a volunteer wants to open it. That is what the design reviewer, the evidence videos, the product owner's acceptance and the pilot are for.
