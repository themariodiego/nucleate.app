# Review of NA-15: Prove a criterion in a real browser

**Verdict: send back** (first review, 19 November 2026). One must-fix, from the design reviewer: a caption filmed in a window narrower than the video cannot be read on a phone. The code reviewer and the security reviewer found nothing that blocks.

Change set: `git diff b43a2f2...story/na-15`, about 1,700 lines added in 52 files, reviewed at head `b5576d8`. Three new subagents reviewed it, none of which saw the build or the builder's notes: a `code-reviewer`, a `design-reviewer`, and a `security-reviewer`, which the orchestrator started early because this story adds the first session and the first signed-in route. The security reviewer ran the unit and Worker tests (47 pass) and about 60 read-only requests against the local app. The design reviewer recorded this story's videos and story 1.2's, and looked at their frames at full size and scaled to a phone's width. Pictures are in the session's scratch folder under `review-na-15-design/`, which is not in git.

The orchestrator looked at the frames for the must-fix before acting on it: at 390 pixels wide the caption of a 360-wide window cannot be read at all, and a full-width caption is fine print.

## Criteria to tests

All in `e2e/na-15.spec.ts`.

| Criterion | Test | Result |
| --- | --- | --- |
| AC1 | "AC1: pnpm e2e runs the smoke test quickly, and pnpm e2e:evidence plays it at human pace into a 1280 by 720 video with a title card and a caption for each step" (line 41) | ok as a test: every part is read from real runs and files. Three assertions depend on machine load (lines 50, 66, 84). What the video shows a person is must-fix 1 |
| AC2 | "AC2: a test signs in as a demo lead, coordinator or member, with no password and no real account" (line 108) | ok. Fails if the demo door, the session or the role from the chapter store breaks |
| AC3 | "AC3: the smoke test also passes on a phone-sized screen" (line 151) | ok. The window is measured inside the page by the phone run itself |
| AC4 | "AC4: signed in as a demo member, the smoke test reaches the home screen; signed out, it sees only the sign-in screen" (line 179) | ok |

The older stories' specs were changed where `say` and `beat` were replaced. No assertion was weakened, skipped or deleted. Eleven holds after captions were removed, which shortens some proofs: should-fix 9.

## Must-fix

1. **A caption in a small window cannot be read on a phone.** `e2e/support/captions.ts` sizes the caption's letters by the window under test, and the recorder puts a small window in the top-left corner of the 1280 by 720 frame. In a 360-wide window the letters are 11 to 14 frame pixels high against 26 for a full-width caption. On a phone held upright that is about 4 pixels. In story 1.2's logo video the same small letters wrap to four lines. Affected: this story's home-screen video, and story 1.2's videos for criteria 2 and 5 and for the widths and the short window. The product owner accepts every story from these videos on a phone, and criterion 1 asks for a caption for each step. Right: a caption is the same size in the frame whatever window is filmed. Pictures: `named/na14-AC5-narrow-window-caption-390.png`, `named/home-fits-phone-window-390.png`, `named/na14-AC2-360-caption-1280.png`.

## Should-fix

The orchestrator's choice of what the fix pass takes and what is carried is in the ticket's comment and in `docs/STATE.md`.

### What a person sees

2. **A full-width caption is fine print on a phone.** 28 pixels in the frame is 8.5 at 390 wide, below the app's own smallest text. About 40 would read upright. Picture: `named/caption-AC4-390.png`.
3. **The proof on an evidence page is unreadable upright.** Terminal output and measured numbers are 15 pixel text: 4.6 at 390 wide. It carries criteria 1 and 3. Right: larger type and less output per screen. Picture: `named/evidence-page-AC1-390.png`.
4. **The title card stays about 3.3 seconds whatever its length.** AC1's title is 157 characters and needs 6 seconds by the recording's own rule.
5. **The home-screen video shows its states too briefly.** The loading skeleton is on screen 0.2 seconds and the "could not be loaded" card 0.4, with no caption; the caption arrives afterwards, over the recovered screen. Right: two seconds on each state with its caption. Frames: `sheets/v5fine.png`.
6. **Home jumps when it loads.** The skeleton is shorter than what replaces it: the card grows 13 to 31 pixels and the logo moves 7 to 16. The code comment and the caption say the card keeps its place. Picture: `named/home-360-loading-vs-loaded.png`.
7. **Nothing at all is drawn while the session is being asked for.** No logo, no main content, nothing for a screen reader. A signed-in person gets blank, then skeleton, then Home. Right: the logo at least. Picture: `shots/start-w390-loading.png`.
8. **Videos with no caption.** A test with no step gets none: this story's `pnpm look` video and four of story 1.2's run their whole length without words. Sheets: `sheets/v6.png`, `sheets/na14-nocaption.png`.
9. **Short captions rest too briefly.** A caption rests for its reading time with a floor of 1.2 seconds, and the removed holds mean some proofs of story 1.2 are on screen 1.8 and 2.7 seconds where they had 3 (`e2e/na-14.spec.ts:742`, `:645`). Right: a caption's floor is the hold time, with an explicit short form for runs such as the Tab presses.
10. **AC2 proves "no password" and "no real account" only in caption words.** The 404, the 401 and the cookie's flags are never on screen. Right: an evidence page with the real answers.
11. **The title card and the strip do not look like Nucleate.** Dark blue across the whole frame, no logotype, sizes off the type scale. Black with the white logotype would. Taste. Picture: `named/title-card-AC4-1280.png`.
12. **`pnpm look`.** Pictures are named by path only, so three different people overwrite one file. An unknown person gives a stack trace and wrong advice. Pictures land where the next test run clears them.
13. **A video shows the checkout's path.** Harmless here; on a laptop it would put an account name in a video.

### Code and tests

14. `e2e/support/evidence.ts:21-25`. `openEvidencePage` rewrites the document in place, which removes the element Playwright keeps the caption strip in. Called after a step has started, as at `e2e/na-14.spec.ts:543`, later captions on that page may be invisible. Reasoned, about two in three.
15. `scripts/lib/doctor-checks.mjs:38`. `pnpm e2e` now needs `ffprobe` and `ffmpeg`, and `pnpm app:doctor` knows neither.
16. `apps/worker/src/auth/session.ts:32`, `:63`, `:74`. The session reads the clock in three places. `docs/TEST_STRATEGY.md` says the server reads the time from one function, which does not exist yet.
17. `apps/worker/src/auth/session.ts:58-68`. A made-up cookie costs a select and a delete. Right: refuse a value that is not 64 hex characters before asking, and delete only when a row was found.
18. `e2e/support/fresh-clone.ts:57` with `e2e/support/evidence.ts:121-140`. Captions and pace are patched onto `test.step`, and a spec that extends `test` and forgets the wrapper records with neither, and nothing fails.
19. `e2e/na-15.spec.ts:50`, `:66`, `:84`. Three assertions depend on machine load while two nested runs and fresh clones go on beside them.
20. `apps/worker/package.json:5`. `"sideEffects": false` covers the whole Worker and is what lets the build drop the demo module. A future module imported only for its effect would vanish from the production build silently, and the Worker tests run unbundled.
21. `apps/worker/src/auth/session.ts:63-69`. An expired session is deleted only when its cookie is shown again, while `docs/SECURITY_PRIVACY.md:42` promises deletion after 30 idle days. A new sign-in does not end the session the browser already carries.
22. `scripts/lib/demo-sign-in.mjs:11-12` with `playwright.config.ts:21`. Every signed-in test sends the seed token and receives a session cookie, so the trace kept on any failure holds both. `e2e/na-15.spec.ts:128` would print a cookie's value on failure.
23. Size: 1,700 lines against a guide of 600. It would have been two stories: the session with the home screen, and the recording mode with the phone run.

### Security, for later stories

24. **A build for the preview says its environment is `local`.** `apps/worker/wrangler.jsonc:15` has no section for the preview, so a build named `preview` takes the top-level value, and the demo routes would answer with only the seed token in front of them. `docs/ARCHITECTURE.md:216` says they answer 404 there, which is not true. Nothing is deployed today. Right, in story 1.5: the preview gets its own section and values, the guard names the environments it serves, and the build check asserts the environment written into each build.
25. **`SameSite=Lax` is the only defence against requests from other origins.** It is enough today: the only signed-in route that changes state is a DELETE, which a form cannot send. It is not enough for the first signed-in POST, because the preview and the link hub are on the same site as production. Right: one middleware that refuses any request other than GET or HEAD whose origin is not the app's own, the same on the websocket, a row in the threat table, and a question to the product owner whether the preview should live under the production domain.
26. **A failed query would be logged with its values.** No error handler is set, so the default one logs the database error, whose message carries the bound values. Today those are ids. From story 2.1 they include email addresses.
27. Notes: the chapter slug accepts any string and is used in an address; `replaceMembers` and `listMembers` stay in the production bundle unused; no test pins the cookie's exact name; the architecture lost the word "active" before "member".

## Nits

- `e2e/support/evidence.ts:128`: every step's location in a report is the wrapper's line, not the spec's.
- `docs/TEST_STRATEGY.md:46`: the title card is not an overlay, and the strip is not outside the document.
- `e2e/support/evidence.ts:13`: a dead rule. `apps/web/src/api.ts:39`: a local name shadows the module's.
- Two sizes are called "desktop": 1280 by 720 for the suite and 1440 by 900 for `pnpm look`.
- `e2e/support/mp4-copies.ts:25`: one ffmpeg per video starts while other tests record, with no limit.
- The home screen is measured at 390 and 1440 only; the standards list 360, 390, 768 and 1440.
- Every signed-out visit logs a 401 in the browser's console.
- AC1's last step stacks two caption strips. The strip blinks off for a moment at each page load. AC2's captions carry code.
- A session that ended elsewhere lands on the sign-in screen with no word about why.
- At 844 by 390 the failed-sign-out toast touches the card's lower edge.
- The document title is "nucleate.app" on every screen.
- `docs/handoff/questions.md` still said story 1.5 builds the Worker's switch (corrected by the orchestrator with this review).

## What holds

- **The session.** 32 random bytes, stored only as a SHA-256 hash, looked up by that hash. A stolen hash offered as a cookie is refused. A new id is always made, so there is no fixation. After sign-out and after expiry the answer is 401 and the row is gone. One cookie for every environment: `__Host-session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, no domain. A sibling subdomain can neither read it nor set one under the same name; nine look-alike names were refused.
- **One way to be signed in.** One function starts a session and one checks it.
- **Each chapter on its own.** The session is checked, then the membership, then only the store the directory confirmed for that person is opened. Nothing from the request names a store. "Not yours" and "no such chapter" give the same 404, and the other chapter's store is never opened; tests prove it with a spy that is shown to see a real open. Twelve odd path forms gave nothing but 401.
- **What ships.** The switch is an allow-list and fails closed. The production bundle has no demo module, no demo address, no token check and no way to start a session. The check reads the Worker's bundle, and its control build keeps it from going blind.
- **The demo doors.** The token is compared in constant time. Unset, empty or misspelt settings give 404. No other site can use a visitor's browser to open them, because they take a header and not a cookie.
- **Nothing leaks.** No secret in the change set. No token, cookie value or real name in any video. The API returns a person's name, role and own chapters, and no email or ids.
- **The home screen.** Built from the shared components with tokens only, right at every size from 320 to 1440 and in a short window, every state as the guide says, honest words, nobody left stuck. The accessibility check finds nothing.
- **The sign-in screen and the components page** are unchanged; the components page is pixel-identical to the pictures sent with story 1.2.
- **The catch-up** that makes a video show what the page showed is unchanged, and every wait in a recording goes through it. Every page a test opens is held at the end.
