# Test strategy

The rule from the workshop: a story is proven in a real browser, criterion by criterion, not in anyone's opinion. Around that sit faster, lower tests for rules and data, and a few whole-product checks at each epic gate.

## 1. Layers

| Layer | Tool | What belongs here | Runs |
| --- | --- | --- | --- |
| Unit | Vitest | Pure logic in `packages/shared`: permissions table, state machines, XP rules, dates and time zones, the calendar file | Every round |
| Worker and store | Vitest with Cloudflare's Vitest plugin. Storage is isolated per test file, so each test makes its own chapter | Chapter object methods, migrations, sign-in, rate limits, the outbox, alarms (fired by the test helper, with the time passed in) | Every round |
| Browser, per story | Playwright, `verify` project | One test per acceptance criterion, named `AC<n>: …` | Every round |
| Browser, evidence | Playwright, `evidence` project: human pace, 1280 by 720, video, title card, captions, and an MP4 copy for phones | The same tests, recorded | QA stage |
| Browser, phone | Playwright, `phone` project: Chromium at 390 by 844 | The smoke test and any story that names phones | Regression run |
| Isolation | Vitest and Playwright | Every route and connector tool, called as an Alpha lead for Beta's records, must be refused | Every round after story 2.9 |
| Connector contract | An MCP client in tests | Tool list, input schemas, refusals without consent, results scoped to the member | From story 1.6 |
| Accessibility | axe in Playwright | Every screen a story touches | Every round for UI stories, all screens at the gate |
| Budgets | Bundle size check, Lighthouse against preview | The numbers in `docs/ENGINEERING.md` | `pnpm check`, epic gate |

## 2. Writing browser tests

- One spec per story: `e2e/<key>.spec.ts`, for example `e2e/na-30.spec.ts`.
- One test per criterion, in the story's order, named `AC1: …`, `AC2: …`.
- Use `test.step("…")` with a short caption for each visible step. The evidence videos show these.
- Sign in through the helper as a demo person: `as("alpha.lead")`, `as("alpha.member2")`, `as("beta.lead")`. The helper gets a session without a password. Never click Sign out in a spec that shares a saved session; open a fresh context to test signed-out screens.
- Find elements the way a person would: by role and name. A test id is a last resort.
- Each test sets up what it needs through the API or a seed helper, and does not depend on another test.
- Time-based behaviour (nudges, digests, the weekly reset, link expiry) is tested with a controlled clock, never by waiting. The server reads the time from one function. Lower tests pass the time in. Browser tests set it through a helper that exists only in local runs.
- A test that passes and fails by turns is a bug. Read the trace and fix the cause. Never add a retry or a sleep to hide it.
- Take `test` from `e2e/support/`, and keep anything a viewer must read on screen with `hold(page)`, never with a bare wait. A video shows the frames the recorder was handed, which is not always what the page shows: under load a frame can arrive late or not at all. `hold` makes the video catch up with the page before it waits, and every test that passes ends on a picture that was held.

- Accessibility: `expectNoAccessibilityViolations(page)` from `e2e/support/accessibility.ts` runs axe with the WCAG 2.2 A and AA rules on the screen as it is at that moment. It fails on what axe finds and on what axe could not work out, so nothing is left for a person to remember to look at. Call it for every screen a story touches, in each state worth checking. Axe waits on the page's clock, so resume a stopped clock first. It takes the caption strip of `say` off the screen, which is not part of it: say again afterwards what the viewer should read.
- What a design reviewer would measure, a test can assert: `e2e/support/measure.ts` has the colours a screen draws with, contrast, the focus ring, what sticks out of the window, what stands too close to something, and the fonts text was really drawn with.
- In a recording of a screen of the app, `say(page, words)` names what is shown in a strip along the edge of the window, and `beat(page)` is the short pause between steps a viewer follows one by one, such as presses of Tab. Like `hold`, `beat` makes the video catch up with the page before it waits. Story 1.3 replaces the strip with captions.
- A page of the suite's browser can never lose window focus: it is a headless shell with no window. A test about a window that loses focus starts Chromium whole (`playwright.chromium.launch({ channel: 'chromium' })`) and switches off Playwright's pretence of focus for its page (`Emulation.setFocusEmulationEnabled`). `e2e/na-14.spec.ts` has the one example.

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
