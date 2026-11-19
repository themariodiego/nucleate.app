# Review of NA-13: Run the app with one command

**Verdict: send back** (first review, 19 November 2026). Three must-fix items: one from the code review, two from the design review.

Change set: `git diff f8136b8...story/na-13`, read commit by commit. Reviewed by the `code-reviewer` and `design-reviewer` subagents, neither of which saw the build or the builder's notes. Screenshots are under `test-results/design/na-13/`, which is not in git: they exist only on the machine that took them.

## Criteria to tests

| Criterion | Test in `e2e/na-13.spec.ts` | Result |
| --- | --- | --- |
| AC1 | "AC1: after app:setup and dev on a fresh clone, the sign-in screen shows the Nucleate logo" | ok. Clones HEAD, runs the real commands on its own address, checks that the logo's picture arrived |
| AC2 | "AC2: app:doctor says in plain words what is missing and how to fix it" | ok. Proves a missing browser and a missing pnpm in the real command. The "Node too old" wording is proven only by the unit test |
| AC3 | "AC3: the demo data has Alpha and Beta, each with a lead, a coordinator and three members" | ok. Runs `pnpm seed`, reads back from each chapter's store, asserts names and roles exactly |
| AC4 | "AC4: test, lint and typecheck pass on a fresh clone" | ok. Clones, installs, asserts exit code 0 for each of the three |

## Must-fix

1. **Code.** `apps/worker/src/demo/demo.ts:42` (routes at lines 61 to 70). `GET /api/demo/roster` and `POST /api/demo/reset` touch chapter data with no membership check, and one request reaches both chapters' stores. That is an exception to rule 1 of `CLAUDE.md`, and it makes `docs/ARCHITECTURE.md`, section 4, untrue ("A handler never talks to two chapters"). It is written down only in a code comment and in the spike note, which also says story 1.5 will open these routes on the public preview. The guard itself (local environment plus the seed token, tested in `demo.test.ts:49-63`) is not what is wrong. Right looks like all three: (a) a question in `docs/handoff/questions.md` naming both routes, their guard and what story 1.5 changes, with the choice made meanwhile; (b) `docs/ARCHITECTURE.md`, section 4, names these routes as the only code that walks over chapters, and under which conditions; (c) the roster read reaches one chapter's store per request, so that only the reset reaches more than one, or the question says why it cannot.
2. **Design.** Sign-in screen, after pressing the button, at 390 by 844 and every width from 375 to 430. The status line splits the word "Sign-in" across two lines: "Nothing was sent. Sign-" then "in links are not switched on yet.", with half of the first line empty. Right: "Sign-in" stays whole on one line, for example "Nothing was sent." on the first line and "Sign-in links are not switched on yet." on the second. The cause is `text-balance` on the status line in `apps/web/src/sign-in-screen.tsx` together with the breakable hyphen in `nothingSent` in `apps/web/src/text.ts`. Screenshots: `390-08-pressed-empty.png`, close-up `390-25-keyboard-pressed-3x.png`.
3. **Design.** Sign-in screen, at rest, at 844 by 390 and in any window less than 473 pixels high (every phone on its side). The logotype is 32 pixels high and sits 16 pixels from the top edge, half the clear space the brand rule asks for (`docs/DESIGN.md`, section 2: at least the logotype's height on every side). Right: at least 32 pixels of canvas above and beside the logotype at every window size, as there already is at 390 by 844 and 1440 by 900. Screenshot: `extra-844x390-rest.png`.

## Should-fix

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

## Nits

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

## What the orchestrator asked the builder to take in the same pass

The must-fix items are the to-do list. These should-fix items are defects in what this story built and are cheap, so they are taken now too: 1, 3, 5, 7, 9, 13, 14 and 15, and the README and plan lines on the Node version. Items 2, 6 and 12 belong to story 1.2, which builds the tokens, the shared button and field with all their states, and the accessibility check; the builder leaves one line in the ticket saying so. Item 8 is passed to QA. Item 10 is said in the pull request. Items 4 and 16 and the remaining nits are left.
