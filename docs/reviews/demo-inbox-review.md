# Review of the preview's demo inbox

A change that is not a story, on `chore/demo-inbox`, after story 2.5. The product owner asked for it by answer A20: the preview's demo page, behind the door's code, lists the emails the preview would have sent, demo people only, emptied at each deploy, with their links, so that sign-in by link and invitations can be tried on the preview; asking for a link there needs the door's code too.

## First pass: sent back

**23 November 2026.** Change set: `git diff 0162986...3fa8e41`, 36 files, about 1,260 lines added, of which about 254 are product code (the aim was 150; both reviewers judged nothing there is outside A20). A code reviewer and a design reviewer who did not see the build; the code from git objects, the screens at 320, 390 and 1440 after the checks.

**The orchestrator's checks on `3fa8e41`:** typecheck, lint, test (673), e2e (173 in 9.2 minutes) and check (the shell 141.2 KB of 180 KB), all exit 0.

### The sentences of A20, and the test that holds each

| A20 says | Held by | |
| --- | --- | --- |
| The preview answers sign-in by link and invitations, and keeps each as a row with its link | `apps/worker/src/demo/inbox.test.ts` ("keeps a sign-in link asked for on the preview…", "keeps an invitation that a demo lead sends on the preview…"); the first two tests of `e2e/demo-inbox.spec.ts` | ok |
| Behind the door's code, by any route; no email leaves | `inbox.test.ts` ("shows the inbox and its links to nobody who has not typed the code, by any route the Worker has"); `fetch` spied; `e2e/na-17.spec.ts:904` | ok |
| Demo people only | `inbox.test.ts` ("makes a link or an invitation on the preview for a demo address only, keeps nothing of any other, and lists none"); fails without each of four guards | ok |
| Asking needs the code: 401 before the body, the same for every address | `inbox.test.ts` ("asks for the door's code on the preview before a link is asked for or an invitation sent…") | ok |
| Emptied at each deploy | `inbox.test.ts` ("empties the inbox when the preview is reset…"); unproven on the real preview | ok in the Worker |
| Nothing of this in production, staging or with no environment | `demo.test.ts:210` (nine routes), `sign-in.test.ts:101`, `invitations.test.ts:119`; `POST /api/invitation` is asked by none | weak: must-fix 1 |

### Held

No way was found to store or show a real address, to read a link without the code, or to reach any of this in production. Addresses are trimmed and lower-cased by `emailSchema` before `endsWith('@nucleate.test')`, the same string checked and written; a list with one other address writes nothing. A stranger learns nothing: 401 before the body without the code, 204 for every address with it. Tokens are hashed everywhere but the outbox row; the inbox hands out path and fragment only; every answer is `no-store`. The one check is `typedTheCode`. Only `local` and `preview`, spelled exactly, keep email. The inbox reads the directory alone; the guard on the invitation routes runs after `signedIn` and `inChapter`. The tests that held "local app only" hold the other environments more strictly than before. On screen: no sideways scroll, a 60-letter address inside its card, targets of 44 pixels, the ring on every stop, link names that say whose ("Open sign-in link to …"), each closed state an alert with the keyboard on the field, axe clean, only demo names and `@nucleate.test` addresses, no dead end.

### Must-fix

1. `apps/worker/src/auth/invitation.ts:108` — the gate on `POST /api/invitation` changed from `servedIn('local')` to `whereEmailIsKept` and no test asks that route outside the local app and the preview; without the line every test passes. Right: in the loop at `apps/worker/src/api/invitations.test.ts:144`, open an unopened invitation's token in `production`, `staging`, `''` and `undefined`, expect 404, and expect it still to open in the local app afterwards.
2. `docs/ARCHITECTURE.md:84` — still says the routes for `local` and `preview` are "the reset, the door, its code and the people" and that "the preview has nothing that lists what it holds" (rule 11). Name the inbox, and say the preview lists only its inbox, behind the code.
3. Invitations, a lead on a browser that has not typed the code (`apps/web/src/invitations/invite-form.tsx:165`, `invitations-screen.tsx:123`), every size — the toast says "No answer. Check the list below." when the server answered and refused, and "Send again" says "That did not work. Try again.", which never works (`docs/DESIGN.md`, section 7). This change makes the state reachable on the preview. Right: on that 401, say what the closed sign-in card says, with the way to the code, in the first card, and keep the typed rows; a browser test.

### Should-fix

Code: `scripts/check-builds.mjs:251` dropped "its home offers a lead to invite people" (vacuous since story 2.7) where it should now hold that the build for no named environment has no link "Invitations" in the More sheet, and the preview's has; `check-builds.mjs:37` has no client mark that would see the demo's link or words in a production build's main file (add `/demo/inbox` or "Open the demo inbox"); the deploy step could ask the inbox with its proof after the reset and expect none.

Design: at 320 by 568 the demo's sentence and link push "Send invitations" under the bottom bar, and after a send "Open the demo inbox" is cut by the top edge; the inbox never refreshes by itself and nothing says "Check again"; "Open invitation" in a lead's browser signs the lead out and the invited person in, unsaid; the only way out of the inbox is "Back to the demo people"; on the demo page "Open the demo inbox" is below the first screen at every size and the intro does not name it; an invitation's email leaves the list after fifteen minutes and the empty state says "No emails yet", with nothing about "Send again".

### Nits

`demo.ts:47` a sentence that lost its antecedent, and two unwrapped lines; `outbox.ts:20,23` branches no test runs, unsaid; an invitation's row older than fifteen minutes stays whole in the directory until the next link or deploy; `ARCHITECTURE.md:187` the code stands in for a limiter on making a link, not on opening one; the headers' walk could ask the inbox's 200 for `no-store`; "Check again" opens as a spinner nobody pressed; the list gives way to one grey row while checking; two links to one address in a minute are alike; a used link stays listed; a row link's ring touches the line above; region and list both named "Emails"; the code form at `/demo/inbox` does not say the inbox follows; "Back to the demo people" where the page is titled "Try it with demo data"; the demo's sentence in the product's size and grey; after `pnpm seed` the local inbox keeps emails whose invitations the reset removed.

### Decided by the orchestrator for the fix round

- **Taken with the three must-fix:** both `check-builds.mjs` assertions; the sentence and link on Invitations where they do not push the primary button off a 320 by 568 screen; the inbox asking again when the window comes back, or saying "Check again"; one sentence that opening a link signs this browser in as that person, and that a link works once; a way back to sign-in from the inbox; the inbox named in the demo page's intro or its link above the people; the empty state naming "Send again"; the old list kept while checking, and the label on the first load.
- **By the orchestrator:** the stale lines in `docs/STATE.md`, the hand try under "Needs a human", and the builder's two readings under A20 (an address ending in `@nucleate.test`; a listing of fifteen minutes).
- **Carried:** the deploy step asking the inbox after the reset (unproven until a real deploy, named in STATE); the other nits.

## Second pass: approved

**24 November 2026.** `1a2acc0..64ac533`: the fix round (`260d070`) and one short pass on a should-fix of the code re-review (`64ac533`). The same two reviewers, narrowly.

**The orchestrator's checks on `64ac533`:** typecheck, lint, test (673), e2e (176 in 9.2 minutes) and check (the shell 141.2 KB of 180 KB), all exit 0.

### Held

Must-fix 1 to 3 are fixed, each with a test that fails without the fix: `POST /api/invitation` answers 404 with no cookie in `production`, `staging`, `''` and `undefined` and still opens in the local app; `docs/ARCHITECTURE.md:84` names the inbox; a lead on a browser without the code gets one alert in the first card with "Enter the code", which takes the keyboard, no toast, the typed rows kept, a second refusal said anew, and the alert gone when a send is taken. After the short pass a 401 asks `/api/session` first: a lead whose session has ended is taken to sign in and is not told of a code. Nothing of the demo's words reaches a production build (`__LOCAL_OR_PREVIEW__`, and two new client marks with their control); the build for no named environment offers no "Invitations". No assertion was loosened in any spec; `e2e/na-17.spec.ts` is untouched. At 320 by 568 "Send invitations" stands whole above the bar and "Open the demo inbox" is in view after a send; the inbox keeps its list while it checks and asks once when the window comes back; axe clean with the alert on screen.

### Carried

- **Should-fix:** the way round through "Enter the code" leaves Invitations and loses the typed rows, though the alert says "then send again" (keep the rows for the trip, or take the code in place); the focus ring on "Enter the code" and on "Open the demo inbox" runs through the last line of the sentence above (8 pixels between); a refused address that is not a demo one says "This address cannot be invited" with no reason (in a preview build say that the preview invites only addresses ending in @nucleate.test); a check that fails with emails on screen says the inbox could not be loaded above a list that is there; with no answer to `/api/session` the toast is the builder's own choice and no test holds it; "Send again" with the session gone is pressed by no test; the deploy step could ask the inbox after the reset and expect none.
- **Nits:** at 320 by 568 no email is on the inbox's first screen; at 320 the demo people's buttons stand 7 to 9 pixels past the words' edge; a toast over a new row's buttons for four seconds; a mark from `words.closed` itself; the window's return fires two requests, as `use-teams.ts` does (one shared hook); the first pass's other nits.

### Unproven until a real deploy

The reset emptying the preview's outbox in D1; the whole way on the real preview with the door's cookie on a real phone; the new step in `e2e/na-17.spec.ts`, which says "Not proven in this run" until the Preview run that carries this change.
