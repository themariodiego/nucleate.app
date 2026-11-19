# Review of NA-13: Run the app with one command

**Verdict: approve** (third review, 19 November 2026). No must-fix from either reviewer. The story moves to In QA for the second time.

How it got here: the first review sent the story back with three must-fix items. The second review approved. QA then failed criterion 1, because its video showed the sign-in card without the logo, and the story went back to a builder. This third review covers that fix.

Change set: `git diff f8136b8...story/na-13`, read commit by commit. Each review was done by a new `code-reviewer` and a new `design-reviewer` subagent, none of which saw the build, the fix passes or the builders' notes. Screenshots of the first two reviews are under `test-results/design/na-13/` and those of the third in the session's scratch folder. Neither is in git: they exist only on the machine that took them.

## Third review

What is new since the second review: `git diff e64756a..story/na-13`, five commits, about 120 lines in seven files. The logo is inlined in the script and decoded with the frame, the AC1 test gained two assertions, and a recording now catches up with the page before it rests on it.

The orchestrator ran the checks on head `de80346` before the move, because the code reviewer reads and does not run: `pnpm typecheck`, `pnpm lint`, `pnpm test` (28 tests), `pnpm e2e` (4 tests, 37.5 seconds) and `pnpm check` (shell 75.6 KB of 180 KB) all pass.

### Criteria to tests

| Criterion | Test in `e2e/na-13.spec.ts` | Result |
| --- | --- | --- |
| AC1 | "AC1: after app:setup and dev on a fresh clone, the sign-in screen shows the Nucleate logo" (line 16) | ok. The criterion is carried by lines 36 to 41, unchanged since the approval. Added: the logo is wholly inside the window (line 39), and it had arrived by the first frame that shows words (line 43) |
| AC2 | "AC2: app:doctor says in plain words what is missing and how to fix it" (line 51) | ok. Unchanged |
| AC3 | "AC3: the demo data has Alpha and Beta, each with a lead, a coordinator and three members" (line 86) | ok. Unchanged |
| AC4 | "AC4: test, lint and typecheck pass on a fresh clone" (line 124) | ok. Unchanged |

### What the reviewers looked for and did not find

- **A weakened test.** The spec's diff is additions only. No unit or worker test changed, the Playwright configuration is unchanged, and nothing is skipped.
- **A quiet pass in the recording.** `hold` in `e2e/support/evidence.ts` fails when no frame taken after the redraw arrives, and goes round again when an older frame lands during the wait. It runs inside the test, so a failed `hold` fails the test. Checked against the source of Playwright 1.63: the recorder keeps the frame that arrived last and writes it again at the end, which is the fault QA's video showed.
- **A change to the ordinary run.** `hold` returns at once outside the `evidence` project, and `pnpm e2e` runs the `verify` project.
- **Test code in the app.** Nothing under `apps/web` imports from `e2e`. The probe's window property is a local type.
- **A hole in the bundle budget.** `scripts/check-bundle.mjs` is unchanged and counts every script the built page names, so the inlined logo counts.
- **A card without its logo.** In every recorded cold load, at three sizes, on the dev server and on the built client, slowed and not, the logo and the card are painted in the same frame, with no layout shift. In 98 further loads the same. The same recording on the screen as approved at `385fa7b` shows the fault: the card, an empty band, half a logo, then the whole one, with the logo up to 504 milliseconds behind and late in 8 of 28 loads. So the method catches the fault when it is there.
- **A different finished screen.** At 13 sizes the branch and the screen as approved differ in 0 pixels. Over 702 window sizes the logo keeps its clear space.

### Should-fix, carried forward

Each is listed in `docs/STATE.md` under "Carried from reviews" with the story that takes it.

1. **Code.** `eslint.config.js:19` with `docs/TEST_STRATEGY.md:29`. "Take `test` from `e2e/support/`" is not enforced. A spec that imports `test` from Playwright itself gets no final hold and nothing fails, which is the quiet pass this change exists to prevent. Right: a lint rule for specs. Story 1.3.
2. **Code.** `e2e/support/evidence.ts:86-91` with `docs/TEST_STRATEGY.md:29`. "Every test that passes ends on a picture that was held" is true only for the test's own page. A page in a fresh context, which the same document asks for on signed-out screens, is not held. Right: every page of the test is held, or a helper does it, and the sentence says which. Story 1.3.
3. **Code.** `apps/web/src/sign-in-screen.tsx:2-4` with `docs/SECURITY_PRIVACY.md:49`. The logo is now a `data:` picture. The strict content security policy promised there would block it and bring the empty band back, on the preview and not locally. Right: the story that writes the headers allows `data:` for pictures or moves the logo back to a file, with a test on the preview. Story 1.5.

The two design items carried to story 1.2 by the second review are unchanged by this change.

### Nits

- `e2e/na-13.spec.ts:42`. The comment says "drawn with the card", but the probe measures "had arrived by the first frame with words". No test fails if `decoding="sync"` is removed.
- `e2e/na-13.spec.ts:43`. Against a return to a separate request for the logo the probe is a race, so it would fail by turns and not every time. A certain check beside it: the logo's source starts with `data:`, or the page makes no request for a picture.
- `e2e/support/evidence.ts:66`. The logic rests on Chromium stamping a frame when it is taken, not when it is sent. The spike's numbers fit that. A reference in the spike note would close it.
- `e2e/support/evidence.ts:74`. The wait has the default 5 seconds, under the same load that puts frames out of order. It fails loudly, so the risk is a false alarm, not a quiet pass.
- `apps/web/src/sign-in-screen.tsx:2-3`. Two smaller costs are unsaid. The logo is downloaded again with every release of the shell. And a second import without `?inline` would bring back the request and a second copy: one `Logo` component in story 1.2 avoids that.
- `docs/spikes/na-13-foundations.md:80`. "4 of 45 recordings" is the count before the fix. No count after it is written down.
- Sign-in screen, as it loads: the page is still an empty canvas until the script has run, and the logo now travels in that script, which adds about 0.15 seconds of empty canvas on a slow line. The logotype in `apps/web/index.html` would end the wait.
- `docs/STATE.md` did not record the QA send-back. Done with this review.

## Second review

### Criteria to tests

| Criterion | Test in `e2e/na-13.spec.ts` | Result |
| --- | --- | --- |
| AC1 | "AC1: after app:setup and dev on a fresh clone, the sign-in screen shows the Nucleate logo" (line 15) | ok. The fix pass now finds the notice as visible text, because it is no longer the status line. That follows the screen and is not a weakening: the criterion is carried by lines 34 to 38, which did not change |
| AC2 | "AC2: app:doctor says in plain words what is missing and how to fix it" (line 46) | ok. Only the call form of `run` changed |
| AC3 | "AC3: the demo data has Alpha and Beta, each with a lead, a coordinator and three members" (line 81) | ok. The fix pass follows the route change: one list request, then one roster request per chapter. It still asserts the exact chapter names and the exact five roles per chapter, and adds a check on the list. Not a weakening |
| AC4 | "AC4: test, lint and typecheck pass on a fresh clone" (line 119) | ok. Only the call form of `run` changed |

### The first review's must-fix items

1. **The demo routes: done.** Q26 in `docs/handoff/questions.md` names the three routes, the guard, the choice made meanwhile and what story 1.5 must decide. `docs/ARCHITECTURE.md`, section 4, names them as the one exception, with the conditions. `apps/worker/src/demo/demo.ts:52` reads one chapter per request, and `apps/worker/src/demo/demo.test.ts:64` counts the stores reached.
2. **The broken word: done.** At every width from 360 to 1440 "Sign-in" sits on one line in both places it appears, each sentence is on one line, and nothing overflows sideways. Screenshots: `review-2/extra-360x640-pressed.png`, `review-2/390-05-pressed-empty.png`.
3. **The logo's clear space: done.** Across 357 window sizes the 32 pixel logotype never has less than 32 pixels of canvas above it, 64 beside it and 48 below it. At 844 by 390 it sits exactly 32 from the top and the page scrolls. Screenshot: `review-2/844x390-02-rest.png`.

### Should-fix, carried forward

Each is listed in `docs/STATE.md` under "Carried from reviews" with the story that takes it.

1. **Design.** Sign-in screen, after pressing the button, at 844 by 390 and in every window less than 418 pixels high. The answer "Nothing was sent." lands below the bottom edge and the page does not move, so after a tap the screen looks the same as before it. Right: after a press the answer is inside the window at every size. Screenshots: `review-2/844x390-11-after-tap.png`, `review-2/extra-667x375-pressed.png`.
2. **Design.** Sign-in screen, at rest. The line reserved for the answer leaves 54 pixels under the button on a phone against 20 on the card's other sides (66 against 32 on desktop). Nothing jumps, which was the point, but on a phone the band reads as something that failed to load. Right, with no jump: even padding in the card, and the answer either on the canvas under the card or as the design guide's toast, which is story 1.2's component. Screenshots: `review-2/390-02-rest.png`, `review-2/1440-02-rest.png`.
3. **Code.** `apps/worker/wrangler.jsonc:14`. `ENVIRONMENT` is `local` in the top-level configuration, which is the one a deploy without an environment would ship. Right: once any deploy target exists, `local` comes from somewhere a deploy cannot carry, or the top level stops saying it, with a test. Added to Q26 for story 1.5.
4. **Code.** `scripts/setup.mjs:26-32`. "Safe to run again" and "never over a value already there" are not tested anywhere. Right: the settings rule as a pure function in `scripts/lib/`, with tests for a second run keeping its secrets and for an empty existing value.
5. **Code.** `e2e/na-13.spec.ts:88`. AC3 resets the demo data of the shared app while the file runs in parallel, and each reset gives every member a new id. Nothing breaks today. From story 1.3 on, a signed-in test in another worker would lose its data mid-run. Right: stable member ids, or no spec resets the shared app once other specs sign in.
6. **Code.** `docs/STATE.md` did not say where NA-13 stood. Done with this review.

### Nits

- `scripts/lib/dev-server.mjs:35`. No `error` listener on the child, so when `pnpm` cannot be started `pnpm seed` still ends in a raw stack trace. The same holds for a failed `fetch` at `scripts/seed.mjs:31`.
- `apps/worker/src/demo/demo.ts:12`, `:44` and `:53`. `drizzle(env.DIRECTORY, { casing: 'snake_case' })` is written three times. One `directory(env)` helper would be the one way to reach the directory.
- `apps/worker/src/demo/demo.ts:81`. The slug goes to the query unvalidated. Harmless, but a zod check at the edge is the house rule.
- `apps/worker/src/demo/demo.test.ts:100`. `it.each` without a placeholder gives two tests the same name.
- `playwright.config.ts:12`. A trace kept on failure records the `Authorization` header that the spec sends. A throwaway local token today; worth settling before the preview has a real one and CI uploads traces.
- `docs/spikes/na-13-foundations.md:58`. "Both on the address in the local settings" is not exact.
- `docs/ARCHITECTURE.md:46`. The layout line for `apps/worker/` does not list `demo/`.
- Sign-in screen, pressing the button a second time: nothing changes on screen, so a second press has no answer at all. For story 2.1's real answer: each press is answered afresh.
- Sign-in screen, as it loads: the canvas colour is there from the first paint, but until the script has run the page is empty. The logotype could be in `apps/web/index.html`.
- Sign-in screen, 400 by 400 with a classic scrollbar: the card's width is worked out from `100vw`, which counts the scrollbar, so the gap beside the card shrinks from 16 to 8.5 pixels.

## First review: send back

Three must-fix items: one from the code review, two from the design review.

### Criteria to tests

| Criterion | Test in `e2e/na-13.spec.ts` | Result |
| --- | --- | --- |
| AC1 | "AC1: after app:setup and dev on a fresh clone, the sign-in screen shows the Nucleate logo" | ok. Clones HEAD, runs the real commands on its own address, checks that the logo's picture arrived |
| AC2 | "AC2: app:doctor says in plain words what is missing and how to fix it" | ok. Proves a missing browser and a missing pnpm in the real command. The "Node too old" wording is proven only by the unit test |
| AC3 | "AC3: the demo data has Alpha and Beta, each with a lead, a coordinator and three members" | ok. Runs `pnpm seed`, reads back from each chapter's store, asserts names and roles exactly |
| AC4 | "AC4: test, lint and typecheck pass on a fresh clone" | ok. Clones, installs, asserts exit code 0 for each of the three |

### Must-fix

1. **Code.** `apps/worker/src/demo/demo.ts:42` (routes at lines 61 to 70). `GET /api/demo/roster` and `POST /api/demo/reset` touch chapter data with no membership check, and one request reaches both chapters' stores. That is an exception to rule 1 of `CLAUDE.md`, and it makes `docs/ARCHITECTURE.md`, section 4, untrue ("A handler never talks to two chapters"). It is written down only in a code comment and in the spike note, which also says story 1.5 will open these routes on the public preview. The guard itself (local environment plus the seed token, tested in `demo.test.ts:49-63`) is not what is wrong. Right looks like all three: (a) a question in `docs/handoff/questions.md` naming both routes, their guard and what story 1.5 changes, with the choice made meanwhile; (b) `docs/ARCHITECTURE.md`, section 4, names these routes as the only code that walks over chapters, and under which conditions; (c) the roster read reaches one chapter's store per request, so that only the reset reaches more than one, or the question says why it cannot.
2. **Design.** Sign-in screen, after pressing the button, at 390 by 844 and every width from 375 to 430. The status line splits the word "Sign-in" across two lines: "Nothing was sent. Sign-" then "in links are not switched on yet.", with half of the first line empty. Right: "Sign-in" stays whole on one line, for example "Nothing was sent." on the first line and "Sign-in links are not switched on yet." on the second. The cause is `text-balance` on the status line in `apps/web/src/sign-in-screen.tsx` together with the breakable hyphen in `nothingSent` in `apps/web/src/text.ts`. Screenshots: `390-08-pressed-empty.png`, close-up `390-25-keyboard-pressed-3x.png`.
3. **Design.** Sign-in screen, at rest, at 844 by 390 and in any window less than 473 pixels high (every phone on its side). The logotype is 32 pixels high and sits 16 pixels from the top edge, half the clear space the brand rule asks for (`docs/DESIGN.md`, section 2: at least the logotype's height on every side). Right: at least 32 pixels of canvas above and beside the logotype at every window size, as there already is at 390 by 844 and 1440 by 900. Screenshot: `extra-844x390-rest.png`.

### Should-fix

From the code review:

1. `apps/web/src/sign-in-screen.tsx:32`. `duration-fast` names a token that does not exist. Tailwind 4.3.5 resolves `duration-*` from `--transition-duration-*`, and `apps/web/src/styles.css:37-38` defines only the easing. The class generates nothing; the button runs at Tailwind's default 150 ms, which equals `--fast` by coincidence. Right: `--transition-duration-*: initial` and `--transition-duration-fast: 150ms` in `@theme`.
2. `apps/web/src/sign-in-screen.tsx:18`. Raw sizes in a component: `w-[min(100vw-2rem,27.5rem)]`, `scale-[0.98]` (line 32), `min-h-[2lh]` (line 36). Tailwind's default spacing scale is also still on, so the stylesheet's claim that "a component cannot reach past the tokens" does not hold for sizes. Right: the form width and pressed scale as named tokens, and spacing limited to the design guide's steps.
3. `e2e/na-13.spec.ts:28`. The evidence page shows "The app answers at …" under the heading `$ pnpm dev`, in the same block style as real command output. The test wrote that sentence; `pnpm dev` did not print it. Right: show the dev server's real output, or show the line as the test's own caption without a `$` heading.
4. `e2e/na-13.spec.ts:46`. No step shows the doctor reporting a Node that is too old. `scripts/doctor.mjs:2` claims it runs back to Node 18.20, and nothing proves that.
5. `scripts/setup.mjs:35`. The bare `catch` assumes the step that failed has already said why. That is false for errors thrown outside a step: the person sees only "Setup stopped". It also points to `pnpm app:doctor` for failures the doctor cannot see, such as a taken port. In `scripts/seed.mjs:13` a dev server that fails to start ends in a raw stack trace. Right: print the error's message when no step printed one, and catch the start failure in seed with a plain sentence.
6. `e2e/na-13.spec.ts:32`. No accessibility check on the sign-in screen, though `docs/TEST_STRATEGY.md` asks for axe on every screen a story touches. Right: an axe run here, or a line saying which story brings axe.
7. `e2e/support/evidence.ts:59` and `e2e/support/fresh-clone.ts:41`. `run` splits the command on spaces and the clone command carries two paths. A checkout or temporary folder with a space in its path fails AC1 and AC4. Right: `run` takes the arguments as an array.
8. `e2e/support/evidence.ts:24`. Commit `fea0468` lengthened the hold and split the AC3 block because the video was close to the 200 KB below which QA does not count a video as evidence. The assertions are unchanged, but the recording was tuned to a QA proxy. Right: tell QA, so QA judges the AC3 video by what it shows.
9. `docs/PLAN.md:115` and `:144`. Line 115 still says all five spikes are tests that stay in the suite, but hot reload was proven by hand (Q24). Line 144 says Wrangler 4.165; 4.164.0 is installed. Right: both lines say what is true.
10. The message of commit `fbde2e1` says "The product owner decided (question Q25)". Q25 says the orchestrator chose, and the question is still open. A pushed commit message is not rewritten. Right: the pull request says the border token is the orchestrator's interim choice.
11. Size: about 1,500 hand-written lines, some 1,370 of them code, configuration and tests, against a limit of about 600. It was readable only commit by commit, and commit `4d88aa1` alone mixes the Worker, the directory, the chapter store, the demo routes and three spikes. It should have been three stories: the workspace, tooling and the doctor; the Worker, stores, demo data and spikes 1 to 4; the web app, sign-in screen, the commands, Playwright and the spec.

From the design review:

12. Sign-in screen, hover on the button and on the field, 1440 by 900. Nothing changes except the cursor. `docs/DESIGN.md`, section 4, asks for a hover state on every component. Right: a quiet, token-only hover, or a note that the shared button and field of story 1.2 bring it. Screenshot: `1440-06-hover-button.png`.
13. Sign-in screen, at rest and after pressing, both sizes (how Q2 was carried out). The line that says sign-in links are off sits under the button in 15 pixel soft grey, so a person reads it after typing and pressing. At 1440 the only response to a press is two words added to the front of that grey line. Right: the line sits between the heading and the field so that it is read first, and the response to a press is clearly visible next to the button. Screenshots: `1440-02-rest.png`, `1440-08-pressed-empty.png`.
14. Sign-in screen, every state at 1440 by 900 and at rest at 390 by 844. The status line always reserves two lines. From 440 wide upward the message never needs the second, so the card has 50 pixels under its last line against 32 on the other three sides. Right: reserve the second line only where the message wraps. Screenshots: `1440-02-rest.png`, `390-02-rest.png`.
15. Sign-in screen, as it loads, both sizes. The page is plain white until the script has run, because the canvas colour is set on `main` only. Right: the canvas colour on the page itself, so that the first paint and the area shown when a phone overscrolls are the light grey canvas. Screenshots: `390-20-slow-load-step0.png`, `390-20-slow-load-step1.png`.
16. Sign-in screen, at rest and pressed, 320 by 568. The field and the button are 255 pixels wide in a 248 pixel space. Right: field and button shrink with the card and keep 20 pixels on both sides. Correct from 360 upward, which is the narrowest width the product promises. Screenshot: `extra-320-pressed.png`.

### Nits

- `scripts/lib/doctor-checks.mjs:15`. The fix says "Install Node 22" as a fixed string while the needed version is read from `package.json`.
- `scripts/lib/doctor-checks.mjs:48`. The fix "Run `pnpm exec playwright install chromium`" is what `docs/STATE.md` forbids on cloud machines. One sentence should say the fix is for a person's own machine.
- `.claude/hooks/guard-bash.mjs:71` still says "generated by pnpm setup". Hooks are for a person to change.
- `README.md:8` says Node 22.13 or newer; `docs/PLAN.md:27` and `:133` say 22.12.
- `e2e/na-13.spec.ts:24`. The whole `FreshClone`, including its `startApp` function, is passed to `spawn` as options (also lines 118 and 122). Pass `cwd` and `env` only.
- `apps/worker/src/chapter/chapter-store.ts:21`. The 20-row limit of `replaceMembers` lives only in a comment. Chunk or refuse above it.
- `packages/shared/src/index.ts:4`. No `Role` type is exported, so `apps/worker/src/demo/demo-data.ts:6` spells `(typeof roles)[number]`.
- `scripts/lib/dev-server.mjs:44`. `process.kill(-child.pid)` does not work on Windows. Say in the README which systems are supported.
- `e2e/support/fresh-clone.ts:14`. An `as AddressInfo` cast without a comment saying why it is safe.
- Sign-in screen, long email after leaving the field: the address is cut off mid-letter at the field's inner edge with no ellipsis.
- Sign-in screen, 480 to 639 wide: the card has the 32 pixel radius but still the phone's 20 pixel padding and 24 pixel title, because the radius changes at 480 and the padding at 640. One breakpoint for both would be calmer.
- Sign-in screen, button held down with reduced motion on: the 0.98 scale is rightly off, but nothing replaces it, so a press has no visible response.
- Browser tab: there is no icon. `docs/DESIGN.md`, section 10, names the interim one. No story in Epic 1 asks for it.
- `apps/web/src/styles.css`: the page's base text is the browser's 16 pixels at line height 1.5, which is not on the type scale.

### What the orchestrator asked the builder to take in the same pass

The must-fix items are the to-do list. These should-fix items are defects in what this story built and are cheap, so they are taken now too: 1, 3, 5, 7, 9, 13, 14 and 15, and the README and plan lines on the Node version. Items 2, 6 and 12 belong to story 1.2, which builds the tokens, the shared button and field with all their states, and the accessibility check; the builder leaves one line in the ticket saying so. Item 8 is passed to QA. Item 10 is said in the pull request. Items 4 and 16 and the remaining nits are left.
