# Review: NA-19, story 2.1, sign in with an email link

Base `735aee5`, branch `story/na-19`, head `d6dc196` (code) and `f1a4670` (the hand-over comment). About 857 handwritten lines and 402 generated (migration `0005_sign_in_links` and its snapshot). Reviewed by a code reviewer and a design reviewer who did not see the build.

## First review

**Verdict: sent back.** Two must-fix: one in the code, one on a screen. All four criteria have a real test, and none of the seven earlier tests the change touched was weakened.

### Criteria → tests (`e2e/na-19.spec.ts`)

- AC1: ok — "AC1: I ask for a sign-in link with my email, and opening the link signs me in" (:48). Both steps name their proof with `closeUp`.
- AC2: ok — "AC2: an email with no invitation gets the same neutral message, and no link is sent" (:67). One template for the stranger's and the invited email's sentence; the outbox holds a link for the invited one only. Status, body and headers are compared in `apps/worker/src/auth/sign-in.test.ts:41`, and the answer is given before the directory is asked (`sign-in.ts:64`). The reviewer found nothing a stranger can see that tells the two apart.
- AC3: ok — "AC3: a link works once and for 15 minutes; an old link says so and offers a new one" (:91). Opens at 14 minutes, refused on the second open, refused at 16; the exact boundary by the clock is `sign-in.test.ts:73`.
- AC4: ok — "AC4: I stay signed in when I close and reopen the app, and I can sign out" (:126). The cookie `__Host-session` is kept 29 to 30 days and survives a dropped browser session; after sign-out the session answers 401.

**Earlier tests changed, none weakened:** `e2e/na-13.spec.ts:49` reads the screen's new sentence; `e2e/na-14.spec.ts` (two tests) and `e2e/na-15.spec.ts:383` now get their toast from a send that fails, with every assertion on the toast as it was; `e2e/na-18.spec.ts:996` and `apps/worker/src/api/api.test.ts:101,122,129` add the `Origin` a page sends.

**Carried items taken, each with a test that fails without it:** the own-page rule on every request that changes something (`api.test.ts:132` reads the Worker's own route list; `/api/demo/*` is excepted and keeps its own checks); the old session ended at a new sign-in and the sweep (`api.test.ts:155`); the error report without a query's values (`sign-in.test.ts:127`); the busy button (`na-19.spec.ts:162`); a link is never plain http outside the local app (`sign-in.test.ts:99`); question Q45, a signed-in home drawn under the served headers (`scripts/check-builds.mjs:163`).

### Must-fix

1. `apps/worker/src/auth/sign-in.ts:38-43` — every link is written to `outbox` in plain text, token included, wherever the route answers, so also on the preview, where the route that reads the outbox does not exist (`demo/demo.ts:162`). The token is kept unhashed beside its hash until some later request sweeps it; opening the link does not delete it and neither does a reset. This contradicts "Tokens are random, stored hashed" (`docs/ARCHITECTURE.md:160`), "Only a hash of its token is kept" (`directory/schema.ts:44`) and "Nothing a browser could send is stored" (`auth/session.ts:23`). The test that claims the property looks at `login_tokens` only (`sign-in.test.ts:51`), and `:107` pins the preview's write. Today the tokens are demo people's; the hazard is `docs/handoff/questions.md` (Q48), "Naming production is one word in `servedIn`": with this code that word keeps every member's working link in plain text and sends nothing. Right: how a link is delivered is chosen by environment, the outbox row is written only where a test reads it, a Worker test holds that no other environment keeps a token, and the three statements and Q48 are made true.
2. "Check your email" at 390 by 844 with a long address — the card's content leaves the card. With an address of 51 letters, an ordinary length for a university address, the title, the sentence and "Use another email" are 360 wide in a card with 318 of room: the address is cut by the window's edge, the button runs 22 pixels past the card and the window, and the page scrolls sideways. At 1440 a longer run without a hyphen does the same (the button 760 wide in a card of 440). `break-words` on the sentence does not hold, because the column of `Notice` (`apps/web/src/home-screen.tsx`) grows to its longest word. Right: the card and its button keep their width for any address, and the address breaks wherever it must. The orchestrator looked at the picture: it shows what the reviewer says.

### Should-fix (code)

- `sign-in.ts:55` — on the preview both routes answer any stranger, with no limit and no door code; each ask for a demo email writes rows to the preview's database, and no link can ever be read there.
- `sign-in-screen.tsx:107` with `text.ts:9` — where the routes do not answer, the screen promises an email and answers every press "Nothing was sent. Try again."; on the preview it says a link is on its way that nobody can read.
- `sign-in.test.ts:57` — two opens at once are not tested. The code is right (one `DELETE … RETURNING`), but a later select-then-delete would pass every test.
- `sign-in-link-screen.tsx:25` — the token is posted as the page loads, with no press: a mail scanner that runs scripts uses the link up, and anyone who gets a person to open `/sign-in#<their own token>` replaces that person's session with their own. Before real email is sent: a press, or a link tied to the browser that asked.
- `sign-in.ts:61` — the link's origin is read from the request; before production it should come from configuration.
- No test holds the field's error (empty, malformed, or a 400), "Use another email" with the keyboard back on the field, or the link screen's "could not load" with its retry. The empty form was tested before this change; now nothing presses it.
- `auth/own-page.ts:10` — the GET that opens the consent screen still passes the rule (already carried); `Sec-Fetch-Site` would say where a GET comes from.
- `connector/pending.ts:5` — the way back to a request to connect was promised to this story and is moved to Epic 11 by a comment alone.
- `demo/demo.ts:167` — the `to` of the query is taken unvalidated; `docs/ENGINEERING.md:15` asks zod on every query.
- Size: about 857 handwritten lines against a cap of about 600. The builder stopped at the cap and named a split; the orchestrator chose one branch (see `docs/STATE.md`).

### Should-fix (design)

- "Use another email" brings the form back with the keyboard in the field, which is right, but the field is empty: someone who saw a slip types the whole address again.
- The error under the field makes the centred card taller, so the whole screen moves 22 pixels at 390 (13 at 1440) when the error comes or goes. Right: the field keeps the room of its error, as `steady` does for a hint.
- After a check that failed, a reload answers "This link no longer works", which is not true: the token has left the address by then, and the same link opened afresh signs the person in.
- "Try again" by keyboard when the check fails again: the keyboard is on the page, not on the card.
- A used link opened by someone who is still signed in says "This link no longer works" and offers a new link, which leads to their home. Right: someone signed in goes straight to their home.

### Nits

- `na-19.spec.ts:100, :150` — the close-up is on the heading "Home"; "You are signed in as …" is the sentence that proves the step.
- `directory/schema.ts:59` and `ARCHITECTURE.md:115` — "gone fifteen minutes after" is true only once somebody next asks for a link; `ARCHITECTURE.md:163` says tests can read the outbox on the preview.
- `na-14.spec.ts:1041, :1422`, `na-15.spec.ts:387` — the toast is found by its first sentence, not the whole.
- `sign-in-screen.tsx:103` — the address is repeated trimmed and lowercased; `docs/DESIGN.md:152` says "as it was typed".
- `report.ts:9` — a failure that is no query is logged as its class name alone.
- `check-builds.mjs:168` — whether the policy's `connect-src` judges a request that Playwright fulfils is not shown, and nothing tests the check itself.
- No line holds that a session made by a link is refused in another chapter (a pin, not a hole: the membership check is the one from before).
- `api.test.ts:136` — a route registered with `.all` or `.on` would be left out of the own-page test.
- Form to "Check your email" and back: the card loses 118 pixels of height at 390 and the logo drops 59. The ring around the notice's title reads as a field (a matter for `Notice`). While a link is checked, nothing says a sign-in is under way.

### The checks on `d6dc196`, run by the orchestrator

`pnpm typecheck` exit 0, `pnpm lint` exit 0, `pnpm test` 557 passed, `pnpm e2e` 81 passed in 6.1 minutes, `pnpm check` exit 0 (the shell 98.7 KB of 180 KB; the signed-in home drawn under the served headers). No red check: the two must-fix are the reason for the return.

### Decided by the orchestrator for the second round

- **Sign-in by link answers in the local app only, for now** (question Q49, which waits for the product owner). On the preview and anywhere else the two routes do not answer, nothing is written, and the sign-in screen says that sign-in links are not switched on there, as it did before this story; on the preview the demo door stays the way in. This settles must-fix 1 and the first two should-fix of the code review together: no environment but a developer's machine keeps a link, and no screen promises an email that cannot come.
- **Taken with the must-fix, because they are small, or untrue to a person, or QA would fail them:** two opens of one link at once; tests for the field's error (empty, malformed, refused by the server) and for the link screen's "could not load" with its retry; the `to` of the outbox query validated; a reload after a failed check never says a good link is spent; a used link opened by someone signed in goes to their home; "Use another email" keeps the address; the field keeps the room of its error if `steady` gives it; the close-ups of `na-19.spec.ts:100, :150` on the sentence that proves the step; the documents' sentences the review names as untrue; `docs/DESIGN.md:152` and the screen agree on how the address is repeated.
- **For Q48, as lines, not code:** before real email is sent, a link is opened by a press or tied to the browser that asked, and its origin comes from configuration.
- **Carried:** the keyboard on the card after "Try again"; the nits; everything the builder's hand-over lists as left.

### To do for the builder

1. Must-fix 1, by the decision above: the routes and the outbox in the local app only; a Worker test that no other environment answers or keeps a token; the three statements, `docs/ARCHITECTURE.md` and Q48 made true; the screen's sentence where links are not switched on, with its test.
2. Must-fix 2: the card and its button keep their width for any address at 320, 390 and 1440, with a test that fails on the 51-letter address.
3. The items taken with them, above. Nothing else.

## Second review, the fix round only (`d6dc196..5e12577`, about 330 handwritten lines in six commits)

**Verdict: approve.** Both reviewers, no must-fix. The story is now about 1,190 handwritten lines.

### The first review's must-fix

1. **Links in plain text: fixed.** Both routes stand behind `servedIn('local')` (`apps/worker/src/auth/sign-in.ts:58`), and `sendLink` is the only writer of `login_tokens` and `outbox`. `sign-in.test.ts:100` wants, for `preview`, `production` and no environment, 404 for asking and for opening a real token, with both tables unchanged; it fails if the preview is let in again. The statements in `directory/schema.ts`, `auth/session.ts`, `docs/ARCHITECTURE.md` and questions Q48 and Q49 are true now. The web build knows through `__SIGN_IN_LINKS__` (`apps/web/vite.config.ts:70`), which comes from the same value that makes the Worker `local`: no built or deployed app can disagree with its Worker. `pnpm check` draws the preview build's sign-in screen and fails if its sentence or the demo link is missing or an Email field exists.
2. **The long address: fixed.** With the 51-letter address, a run of 60 and a run of 104 letters without a break, at 320, 390 and 1440: the card is as wide as the form's, the button inside it, no sideways scroll, every letter readable. The shared `Notice` draws the consent screen, home and the other notices byte for byte as before.

### Taken with them, all fixed, each with its test

Two opens of one link at once (`sign-in.test.ts:113`); the field's error, empty, malformed and refused by the server (`na-19.spec.ts:212`); "could not load" with its retry and a reload after a failed check (`:251`); the outbox query's `to` validated (`demo/demo.ts:164`); a used link opened by someone signed in goes home (`:277`); "Use another email" keeps the address (`:243`); the close-ups on the proving sentence (`:102, :154`); the untrue sentences. Left by decision: the field does not keep room for its error (`steady` holds room only for a line that is there, and a hint would change the layout the close-up tests read).

One existing test changed in the round, not weaker without a reason: the one that pinned the preview answering 204 and a link over http saying https is replaced by the test above, which asks more. The https half went with the code that made links outside the local app; it is carried.

### New in the round, looked at and found sound

- The token stays in the address until the server has answered, so "Try again" and a reload sign the person in. A fragment is in no request line and no Referer; history holds what the email already holds; on success the entry is replaced.
- A signed-in person who opens a link that no longer works is taken home: the screen spends the token first and asks who is signed in only after a 404.

### Carried from the second review

- `scripts/check-builds.mjs:165` — the three readings of the preview's sign-in screen are taken at once after a `goto` that waits for `load` only; a slow answer would fail the check with a message that is not true. It can never pass wrongly.
- `docs/SECURITY_PRIVACY.md:12, :29, :58` and `docs/PLAN.md:109` — the preview has no outbox now, story 2.1 brought no limiter, and the log of a failed query is closed. The orchestrator makes these sentences true at the merge.
- A link is never plain http outside the local app: withdrawn with its code; a line for Q48 (the link's origin from configuration, and https).
- Someone signed in as one person who opens a dead link meant for another account lands on their own home with no word.
- Where links are not switched on: in the build for no named environment the card is a dead end (no link, no button), and on the preview the sentence does not say that this is the preview, and the only way on is a small link. With question Q49, before any build without the demo page is put in front of members.
- A long address breaks in the middle of a word; "If" stands alone above it.
- The first review's carried items: the token posted with no press, the consent screen's GET, the way back to a request to connect, the keyboard after "Try again", the nits.

### The checks on `33adc9c` (code head `5e12577`), run by the orchestrator

`pnpm typecheck` exit 0, `pnpm lint` exit 0, `pnpm test` 558 passed, `pnpm e2e` 85 passed in 5.9 minutes, `pnpm check` exit 0 (the shell 98.2 KB of 180 KB; the preview build's sign-in screen and the signed-in home drawn under the served headers).

**Moved to In QA.**
