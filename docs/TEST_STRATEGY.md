# Test strategy

The rule from the workshop: a story is proven in a real browser, criterion by criterion, not in anyone's opinion. Around that sit faster, lower tests for rules and data, and a few whole-product checks at each epic gate.

## 1. Layers

| Layer | Tool | What belongs here | Runs |
| --- | --- | --- | --- |
| Unit | Vitest | Pure logic in `packages/shared`: permissions table, state machines, XP rules, dates and time zones, the calendar file | Every round |
| Worker and store | Vitest with Cloudflare's Vitest plugin. Storage is isolated per test file, so each test makes its own chapter | Chapter object methods, migrations, sign-in, rate limits, the outbox, alarms (fired by the test helper, with the time passed in) | Every round |
| Browser, per story | Playwright, `verify` project | One test per acceptance criterion, named `AC<n>: …` | Every round |
| Browser, evidence | Playwright, `evidence` project: human pace, and for each test a film cut into a 1280 by 720 video with a title card and captions, as WebM and as MP4 for phones | The same tests, recorded | QA stage |
| Browser, phone | Playwright, `phone` project: Chromium at 390 by 844 with touch. Chromium is the only browser installed, so this is a phone's size, not a phone's own browser | The smoke test (`e2e/smoke.spec.ts`) and any test tagged `@phone` | Every `pnpm e2e` |
| Isolation | Vitest and Playwright | Every route and connector tool, called as an Alpha lead for Beta's records, must be refused | Every round after story 2.9 |
| Connector contract | An MCP client in tests | Tool list, input schemas, refusals without consent, results scoped to the member | From story 1.6 |
| Accessibility | axe in Playwright | Every screen a story touches | Every round for UI stories, all screens at the gate |
| Budgets | Bundle size check, Lighthouse against preview | The numbers in `docs/ENGINEERING.md` | `pnpm check`, epic gate |

## 2. Writing browser tests

- One spec per story: `e2e/<key>.spec.ts`, for example `e2e/na-30.spec.ts`.
- One test per criterion, in the story's order, named `AC1: …`, `AC2: …`.
- Use `test.step("…")` with a short caption for each visible step. The evidence videos show these.
- Sign in through the `as` fixture as a demo person: `await as('alpha.lead')`, `as('alpha.member2')`, `as('beta.lead')`. It asks the app's demo door for a session, as a page of the app itself would, with no password and no token, and the test's browser is signed in from then on. Each call starts a session of its own and none is saved or shared, so a test may press Sign out. A test starts signed out. Calling `as` again signs the same browser in as someone else.
- No spec needs the demo data reset. If one resets it all the same (`pnpm seed`, as story 1.1's does), nobody is signed out and no id changes: demo people keep their ids and their sessions through a reset.
- Find elements the way a person would: by role and name. A test id is a last resort.
- Each test sets up what it needs through the API or a seed helper, and does not depend on another test.
- Time-based behaviour (nudges, digests, the weekly reset, link expiry) is tested with a controlled clock, never by waiting. The server reads the time from one function, `clock.now()` in `apps/worker/src/clock.ts`. Lower tests pass the time in, or say what `clock.now()` answers. Browser tests set it through a helper that exists only in local runs.
- A test that passes and fails by turns is a bug. Read the trace and fix the cause. Never add a retry or a sleep to hide it.
- Take `test` from `e2e/support/`, and make a `test` with fixtures of your own from that one with `test.extend`: it carries the captions and the pace with it, and there is no other way to get them. Keep anything a viewer must read on screen with `hold(page)`, never with a bare wait. A film shows the pictures the browser handed over, which is not always what the page shows: under load a picture can arrive late or not at all. `hold` makes the film catch up with the page before it waits. Every rest in a recording goes through that catch-up: the end of each step, `caption`, `captionBriefly` and `hold`. A test that passes ends with every page of its browser context held, the pages it opened itself included. A page in a context the test made for itself (`browser.newContext()`) is not filmed.

- Accessibility: `expectNoAccessibilityViolations(page)` from `e2e/support/accessibility.ts` runs axe with the WCAG 2.2 A and AA rules on the screen as it is at that moment. It fails on what axe finds and on what axe could not work out, so nothing is left for a person to remember to look at. Call it for every screen a story touches, in each state worth checking. Axe waits on the page's clock, so resume a stopped clock first.
- What a design reviewer would measure, a test can assert: `e2e/support/measure.ts` has the colours a screen draws with, contrast, the focus ring, what sticks out of the window, what stands too close to something, and the fonts text was really drawn with.
- `caption(page, words)` says in the test's own words what the page shows now, such as a number that was just measured, and rests while a viewer reads it: three seconds, or longer for a long sentence. The words take the place of the step's name as the caption. A caption lies along the top of the video's frame: pass `'bottom'` when the proof is at the top. In a run of things a viewer follows one by one, such as presses of Tab, `captionBriefly(page, 'Tab 3 of 15.')` is a few words and the pause between two of them.
- A page of the suite's browser can never lose window focus: it is a headless shell with no window. A test about a window that loses focus starts Chromium whole (`playwright.chromium.launch({ channel: 'chromium' })`) and switches off Playwright's pretence of focus for its page (`Emulation.setFocusEmulationEnabled`). `e2e/na-14.spec.ts` has the one example.

### What a recording adds

`pnpm e2e:evidence <spec>` runs the same tests in the `evidence` project. Nothing in a spec is written for it, and nothing is put into the page under test: `e2e/support/evidence.ts` films every page of a test, and `e2e/support/film.ts` cuts each film into a video when the test is over.

- **A title card** first: black, with the white Nucleate logotype, the story's key (from the name of the spec) and the name of the test. It stays for its reading time, three to six seconds.
- **A caption for each step.** A `test.step` makes its name the caption of every page of the test when it starts. So a step's name is a sentence a viewer can read, and says what will be seen. Keep it to two lines, about a hundred letters: a third line covers more of the screen than most screens can spare. A test with no step and no `caption` has its own name as the caption, so no video is without words.
- **Human pace.** When a step is done, the recording rests on what it led to for two seconds, or longer if its name takes longer to read. Inside a step things happen at the machine's speed, so a step is one thing a viewer can take in. A rest is the viewer's time and not the test's: what each rest takes is added to the test's timeout, so a test may take in a recording what it may take in a fast run, whatever timeout it has. Do not give a test more time because it is recorded.
- **1280 by 720**, as `video.webm` (VP9) in the test's folder under `test-results/`, and beside it **`video.mp4`** (H.264), which every phone plays. Both are cut with the machine's `ffmpeg`, which `pnpm app:doctor` checks for. A test whose film cannot be cut fails and says why.
- **One test at a time.** The `evidence` project has one worker. A recording is made once for a story, and that it comes out right matters more than how soon: with nothing played beside it, a film gets its pictures when they are drawn, and the cut that follows has the machine to itself and is made at the priority of everything else. A recording of story 1.3's spec takes about six minutes this way, where two at a time took three.

**A caption belongs to the frame, not to the window.** The product owner accepts a story by watching these videos on a phone held upright, where the frame is 390 pixels wide and everything is 30% of its size. So what a viewer must read is at least 40 pixels high in the frame: the title card and the captions are set in 44 and 64 pixels, the design guide's display sizes, whatever window the test is filming. A window that does not fill the frame is drawn as large as fits, in the middle, on a dark grey stage: one smaller than the frame is made larger, one larger is made smaller. The caption is a black strip laid over an edge of the frame, 72 pixels of it for one line, 121 for two and 169 for three, so a test whose proof is at that edge names the other. A caption of two lines along the top keeps clear of the logo of a screen that is one card. Story 1.3 holds this with a test that films a window 360 pixels wide and one 1280 wide and reads the letters of both captions from the video. The same test films a short caption and a step that opens an evidence page when it has already started, and reads from the video that the first stays three seconds and the second keeps its caption over the new page.

How it is done: while the test runs, the film keeps the pictures the browser draws of the page (`page.screencast`, 25 a second at most) and the moment each caption was said. When the test is over, the test's own browser draws the title card and each caption as a picture the size of the frame, and `ffmpeg` fits the page's pictures to the frame and lays the words over them. Two things follow. A trace takes no screenshots in the `evidence` project, because the browser makes its pictures in one size for everybody and the trace would choose a smaller one; a film that gets small pictures fails and says so. A picture of other proportions than the window is left out of the film: the browser makes the window larger for a moment to take a screenshot of something larger than it, and nobody would have seen that. And the last rest and the cutting have five minutes of their own after each test, outside the test's time.

**A film has started when it has its first picture, not when it was told so.** The browser refuses to start handing over pictures of a page that is between two documents, on its way to an address. Playwright does not pass the refusal on: `page.screencast.start` comes back as if all were well, and no picture ever follows, whatever the page goes on to show. A start that the browser took sends a picture of the page as it stands within a fiftieth of a second. So `Film.start` waits for that picture, and ends a start that has sent none and makes it again, six times with more patience each time, before it gives up and says so. And a test gets its page when the page is being filmed (the `page` fixture in `e2e/support/evidence.ts` waits for the film), so the film has all the test does and the test's first visit cannot come while filming starts; starting again is for the pages a test opens itself. Story 1.3 found this: the recording of its third criterion, which opens an evidence page as its first act, failed in QA at its first rest with "The video shows the page as it is now", having passed in the three recordings before it. It holds it with a test that films pages a few milliseconds after they set off for another document. That test proves something only in a recording, where no trace is taking pictures already, so a second test runs it as one.

`e2e/support/video.ts` reads a video file back: its size and length (`probe`), what it says along its top edge and for how long (`scenesOf`), how tall the letters of a caption are (`captionLettersOf`), and single frames (`frameOf`). Story 1.3's first criterion is proven with these, from the file a real run saved.

A test that starts a run of its own, as that one does with `pnpm e2e e2e/smoke.spec.ts`, gives the run a folder of its own through `E2E_OUTPUT`. Without it the inner run clears the results of the run it was started from.

### Criteria that are not about the app

Some criteria are about a terminal or GitHub: `pnpm app:doctor`, the checks on a pull request, a merge that marks stories Done. A browser cannot film a terminal. For those, the test runs the real command or reads the real state, and shows the real output on a plain evidence page, which is what gets recorded (`openEvidencePage`, `run`, `show` and `showPicture` in `e2e/support/evidence.ts`). The assertion is on the real result, never on the page. An evidence page is a page of its own: opening one leaves the screen before it behind, so nothing that screen had under way goes on under the evidence (the page of a stopped `pnpm dev` would load itself anew when the app answers again). An evidence page is set in 44 pixels, as a caption is, so a screen of it holds ten lines of about forty letters and shows the end of what was put on it last. When the line that proves the step is not among them, show it again by itself with `show`, as story 1.1 does with what the doctor says is missing. A path into the checkout or the home folder is shown from the checkout's own name or from `~`: a video does not say where on a machine somebody keeps their work. Where even that is impossible, because only the product owner can do the thing, the evidence is a link to the real thing on GitHub, recorded on the ticket with `--url`.

### Tests that ask what is published

Story 1.5's criteria are about things outside this machine, so `e2e/na-17.spec.ts` asks them: the preview and the gallery by their addresses (`scripts/lib/published.mjs`), and GitHub's API for the epic's pull request and for the runs of the two workflows, the one that deploys the preview and the one that accepts and returns stories. On the gallery it presses play on a video and moves it near its end, in a browser, so that what passes is a video that plays and seeks from that address, not a file with the right name. A cloud session reaches the internet through a proxy, which `playwright.config.ts` hands to the browser and to `request` when one is set; the app under test is still asked directly. Such a test fails when what it asks is not there, and says what it found: it is never made to pass on a stand-in. A check that leans on somebody else's act, such as a line in the pull request, is a soft one where the rest of the test is still worth showing.

Two things of story 1.5 have lower tests of their own, in Node. The gallery's function (`apps/gallery/worker.test.mjs`) is tried against a stand-in for its bucket that answers as Cloudflare's R2 is documented to; that the real bucket answers so is what the browser test asks of the gallery. And the workflow files are read as text (`scripts/lib/workflows.test.mjs`), to hold what must stay true of them whoever changes them: actions named by full commits, no trigger that serves a fork, the Cloudflare token in the deploy step alone.

A test never changes the real board. What changes a board is tried on a demo board in a folder of its own (`copyWithDemoBoard` in `scripts/lib/demo-board.mjs`): invented stories, each in a known column.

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
