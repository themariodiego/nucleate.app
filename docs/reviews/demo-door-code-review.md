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
