# The factory loop (self-verification)

Run every command from the repository root. Before the first round, check that the local app answers (`pnpm dev` is running, or start it in the background) and that the demo data is loaded (`pnpm seed` resets it). Tests sign in as demo people through the test helper. Never sign in as a real person and never handle a password.

## Each round
1. `pnpm typecheck`: types for the app, the worker and the specs
2. `pnpm lint`: lint and format
3. `pnpm test:related <the files you changed>`: unit and worker tests for what you touched
4. `pnpm e2e e2e/<key>.spec.ts`: the story's own browser tests

Something red: read the output (and the screenshot or `error-context.md` a failed Playwright test points to), fix the **code**, and start the next round. A test that passes and fails by turns is flaky, not fixed: read its trace (`pnpm exec playwright show-trace <trace.zip>`) instead of running it again.

## When the story's tests are green: the regression run
5. `pnpm test`: every unit and worker test
6. `pnpm e2e`: the **whole** browser suite, meaning every earlier story's spec plus the smoke test
7. `pnpm check`: the backlog check, the isolation check and the bundle budget, as far as they exist yet

Something red here means you broke something that worked. Fix it and go back to step 1. The story is green only when steps 1 to 7 all pass in the same round.

## For anything a person sees
After the story is green, look at it. Take a screenshot of each screen you changed at 390 and 1440 pixels wide, with `pnpm look <path>`, signed in as a demo person where the screen needs it (`--as alpha.member1`; the pictures land in `look/`). Open the image files and compare them with `docs/DESIGN.md`: spacing, type, colour, the states, the wording. Fix what is off before you hand over. The reviewer will look too, with fresh eyes.

Then record the story's spec once, with nothing else using the local app: `pnpm e2e:evidence e2e/<key>.spec.ts`. A fast run films nothing, so only a recording shows what QA will see. Read its output for lines that say a step stayed on the whole screen (the notes of the type `no close-up`): name less in that step, make two steps of it, or scroll to the thing. A recording that stops with "stands at the edge of the window where its caption lies" has a named thing under its caption that nothing shows clear: at the window's edge, or too large for a close-up and under the caption on the whole screen. Say the caption along the other edge as the step's last act, `caption(page, words, 'bottom')`, or name something further from that edge. Cut a few frames from one video, scale them to 390 pixels wide, and check that the words that prove the criterion can be read.

## Stop
- After **5 rounds** without progress, stop and report. Progress means fewer failing checks than in the round before.
- Stop at once, and report, if the local app does not start, a tool the story needs is missing, or the story needs something outside the repository (an account, a key, a setting only a person can change). Do not work around a blocker.

Report each round in one line: the round number, then each check as pass or fail.
