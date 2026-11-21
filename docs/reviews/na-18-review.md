# Review of NA-18: Connect Claude to a first tool

The newest review is first.

## After the fourth review: the pass before QA records

**Verdict: approve** (21 November 2026), after one correction. The product owner tried the connector in Claude on the web and it worked. One pass then wrote what he saw into the spike note (criterion 4), took the fourth review's four should-fix items, and gave the app an icon, which he asked for: the brand's symbol in black on a white disc, the mirror of nucleate.org's, made by a script from the vector file he uploaded.

Change set: `git diff 7438593..be3a9b4`, without `brand/`. A new code reviewer who did not see the builder's notes read the pass at `ac3fa1d` and found no must-fix in the code, the tests, the icon's making, the serving or the connector. It returned two sentences of the note that said more than anybody saw: "without a second approval" (the orchestrator's own wording in the list) and "the deploy that brings the icon is the first such deploy" (three deploys had followed his try). Both are corrected from what was seen, in `ac3fa1d..be3a9b4`, which the orchestrator read sentence by sentence. The orchestrator ran on `be3a9b4`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (387 tests), `pnpm check` and `pnpm e2e` (64 of 64), all passing, and looked at the icon from 16 to 512 pixels and at the consent screen at 320 by 568.

### Criteria to tests

AC1 to AC4 in `e2e/na-18.spec.ts` (lines 193, 291, 377, 470): all ok. Not a line of AC4's test changed: it now passes in a recording because the note's section holds the product owner's answer.

### What the pass did

1. The note says what he reported and marks the rest "not reported": his plan, what Claude marked as Detected, the consent screen's lines, whether Claude asked before it used the tool. Seen by the orchestrator and said as such: the connector was there in his Claude Code cloud session, which asked for no approval; after three more deploys of the preview the same connection still answered there.
2. "Nothing" made exact in four places: a consent screen is told nothing of a registration but the address the browser is sent on to, which no screen draws. A device address with words in it is now tried: its consent answer is letter for letter a plain device app's.
3. The line on where access is sent is at the body size, 17 pixels. "Don't allow" ends at 535 of 568 at the smallest phone for both destinations.
4. The icon: `scripts/app-icon.mjs` takes the one outline of `brand/nucleate/Nucleate-Symbol-RGB-Positive.svg` as it is, moved and not scaled, onto a white disc at 74% of its width. `icon.svg`, `favicon.ico` (16, 32, 48) and `icon.png` (512) are held to the script by tests. The connector declares `websiteUrl` and `icons` at the origin it was asked at; a test holds that `Host`, `X-Forwarded-Host` and `Forwarded` cannot move it. Nothing is written into `brand/`.

### Should-fix, carried

- `scripts/lib/app-icon.mjs`: the script refuses a file with any other drawing element, but drops unread a style rule, attributes on the root and a prefixed element, any of which could change what a browser draws from a later upload. Today's file has none that does. An allow-list goes with the change that reads the logotype's SVG files.
- Whether Claude shows the icon is not known until the product owner looks after the deploy. Claude's pages for builders do not say where a custom connector's icon comes from.

### Nits

- A bitmap passes its test with up to 0.5% of its pixels different, since the bitmaps come from whichever Chromium ran the script. `apps/web/vite.config.ts:37`: a folder inside `public` would get a headers rule that covers nothing in it; the build check would catch it. Two copies of `heldIn`. The icon test shares a demo person with another test; all ten have one.
- About 400 of the pass's 540 lines are the icon, which is not among the story's criteria. It rode on this story because the product owner asked for it here.

### Not checked

Any browser but Chromium (Safari is the one that falls back to the `.ico`), what Cloudflare answers as the icons' content type on the deployed preview, and the icon as Claude draws it.

## Fourth review: approve

**Verdict: approve** (21 November 2026). No must-fix from either reviewer. This is the narrow review of the one round the product owner chose after the third review (answer A17): the consent screen no longer shows the name an app gives itself, and is told nothing a client says of itself.

Change set: `git diff a37d4b2..a01c15d`, 20 files, about 490 lines added and 630 removed, reviewed by two new subagents who did not see the builder's notes. The design reviewer registered 60 clients without signing in (47 accepted, 13 refused) and looked at 288 views of the loaded screen, both destinations, at 320 by 568, 390 by 844, 430 by 932 and 1440 by 900, with default and with forced colours; then 26 odd requests, 14 odd callbacks answered for real, 234 loads for the waiting state, every state, and both answers given by tap and by keyboard. The code reviewer read every branch of the consent route and the OAuth library as installed, and every removed test. The orchestrator ran on `a01c15d`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (379 tests), `pnpm check` and `pnpm e2e` (63 of 63), all passing; and saw the two new tests fail when the name was put back into the consent answer and when a word was added under the access line (both edits undone).

### Criteria to tests

AC1 to AC4 in `e2e/na-18.spec.ts` (lines 193, 291, 377, 470): all ok. AC1 now reads the whole screen word for word for both destinations. AC2 to AC4 are untouched. AC4 still passes a recording only on the product owner's own try in Claude.

### The items of the round

1. Done. The lines "It calls itself …" and "It does not give a name." are gone, with their words and their room. Held at `e2e/na-18.spec.ts:216`, `:272`, `:642` and by the new test at `:770`.
2. Done. `consentSchema` has `client: { sendsTo }` and nothing else of the client. Held by `apps/worker/src/connector/connector.test.ts:366` (the answer letter for letter equal to the answer for a client with no name, for fifteen stored names older than the rule as well) and by `e2e/na-18.spec.ts:770` (at 320 and 390 wide, default and forced colours, no name, an honest name and an imitating one, both destinations: every answer and header the browser received, the lines, the accessibility tree, the whole document and every pixel).
3. Done. Every removed test held something that went with it; what is still in the product is still held (the code reviewer's table, test by test). No `skip`, `only` or `fixme`. Both answers whole at 320 by 568, now with 43 pixels under "Don't allow" where there were 9.
4. Done. `isAppName` and its tests are as they were, and still guard registration. `appNameShown` went with its tests, because nothing in the product called it and `docs/ENGINEERING.md` asks for no dead code. The shared Tag stays.
5. Done. Every invisible character in the test files is an escape, each checked against what stood there before.
6. Done, with two sentences that say a little more than is so (should-fix 1 and 2).
7. Left, as allowed. Found: the cookie is `__Host-oauth-consent-<hash>`, one per view by the library's design, ten minutes, with no way to keep one or clear the older. The local server refuses at about 16 KB of headers; Cloudflare's limit is 128 KB. In the local build each view asks twice, so leaves two.

### What of a client a member can still see

Nothing on the screen, in the page's title, in what a screen reader is handed, or in any answer the browser gets while the screen loads: for each destination, window and colour mode every client gave one picture, byte for byte. The destination line is the Worker's own exact comparison of the checked callback, never an echo, and in every case where Allow could be pressed the browser went where the screen said. What remains is the protocol's own: the address bar holds the client's request (its id, callback, state and whatever it appends), and after an answer the browser is sent on to the client's registered address. Neither is drawn by any screen.

### Should-fix

1. `docs/SECURITY_PRIVACY.md:26`: the browser is also sent on to the registered address at once, before any answer, when the request cannot be shown but its client and address are right (`apps/worker/src/connector/consent.ts:79-84`). The sentence says only "once the member has answered".
2. `packages/shared/src/index.ts:62-64`, `docs/ARCHITECTURE.md:178`, `DECISIONS.md:121` and the test title at `apps/worker/src/connector/connector.test.ts:366` say the screen is told "nothing" of a registration. Right: nothing but the address the browser is sent on to, which no screen draws.
3. `apps/worker/src/connector/connector.test.ts:424-443`: no test registers a device address with words in it (`http://localhost:8976/verified-press-allow?checked=yes`) and holds its consent answer equal to a plain device app's. By reading and by the design reviewer's tries it is only compared, never echoed.
4. The line on where access is sent is the smallest black type on the card (15 pixels) and is now the only thing that says which app asks. Right: the body size (17 pixels), still in ink, with the waiting bar to match. Tried in the browser by the reviewer: at 320 by 568 both answers stay whole, with 33 pixels to spare. Picture: `sheets/access-line-now-and-at-body-size.png` in the review's scratch folder.

### Nits

- For an app on this device the card still grows 18 pixels as it loads at 336 to 342 and 426 to 430 wide. "just now." stands alone on the last line at 320 wide.
- `packages/shared/src/app-name.test.ts:47` speaks of how names "are shown"; `apps/web/src/text.ts:25-27` says every word of the screen is in the connector's block, and two are `text.home`'s; `e2e/na-18.spec.ts:230`: the evidence caption still says "who asks"; `:112`: `linesOn` is said to give what a screen reader is given.
- Three honest names the note lists as refused (a Japanese middle dot, a tatweel, the micro sign) are held by no test.
- The Tag has no use in the product now. Kept on purpose for Epic 3; no decision records the exception to "no dead code".
- Not from this round: the waiting screen is handed to a screen reader as an empty busy region; "It will be able to see" is handed over twice, as a heading and as the list's name; the page's title is "nucleate.app" on every screen; at 320 by 568 a tap on "Don't allow" moves the page 73 pixels for the toast's room. A later hardening could take the query out of the address bar once the screen has read it.

### What holds

- **The class is closed:** names, per-language names, a client's address, logo, contacts, scope, state, added parameters and loopback paths with words in them change nothing on the screen.
- **The screen reads right without a name:** for somebody who started in Claude the last line before the answers matches what they just did; for somebody sent a link, the same sentence tells them not to allow. The gap where the name stood is closed on the spacing scale.
- **Everything earlier reviews saw fixed is still fixed:** the heading, keyboard order and ring, the switched-off other answer, a failed answer, "This request cannot be used" with its button, the words when signed out.
- **Nothing else moved:** no route, store, table or dependency; the consent routes stay behind the session and the membership check.

### Not checked

A real screen reader, Windows contrast themes themselves, any browser but Chromium, real phones, the licensed Roobert font, text zoom, and the deployed preview.

## Third review: send back, and the story stops for the product owner

**Verdict: send back** (21 November 2026, the story's third return; the limit is two, so nothing more is built until the product owner chooses). One must-fix, from the design reviewer and confirmed by the orchestrator in its picture: the name's box is a background fill and nothing else. As the page is drawn the second review's must-fix is closed. With forced colours the box is not drawn at all, and a screen reader is given no boundary, so for those members a name can still go on in the screen's voice. The code reviewer approves.

Change set: `git diff da7766f..919b089`, 20 files, about 900 lines added, most of them tests, reviewed by two new subagents who did not see the builder's notes. The design reviewer registered 112 names (21 refused at registration) and looked at 736 screens: 91 accepted names and a record with no name, both destinations, at 320 by 568, 390 by 844, 430 by 932 and 1440 by 900; then the states, eleven more window sizes, forced colours, and the Tags block of the components page. The code reviewer read the rule class by class and ran nothing; the orchestrator ran the inputs it listed, and each came out as it expected. The orchestrator ran on `919b089`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (380 tests), `pnpm check` and `pnpm e2e` (65 of 65), all passing.

### The items of the take list

1. Done as drawn, open otherwise (the must-fix below). `apps/web/src/connector/consent-screen.tsx:63-67` sets "It calls itself" and then the name in a `Tag`, nothing after it, no quotation mark or full stop. Held by `expectAloneInItsBox` (`e2e/na-18.spec.ts:95-181`) at 320 and 390 wide for 11 forged names, 8 honest ones and 15 others.
2. Done. One rule in `packages/shared/src/app-name.ts`, used once at registration and once for showing.
3. Done. A name with no letter or digit is no name; five marks in a row at most.
4. Done for the names asked: `Claude`, `Claude Code (…)`, Hebrew, Arabic, Chinese, Danish.
5. Done, with one sentence that says more than is so (should-fix 1).
6. Left out by the builder, as allowed: no brand rule gives the logotype's smallest size.

### Criteria to tests

AC1 to AC4 in `e2e/na-18.spec.ts` (lines 255, 349, 435, 528): all ok. This diff changes two assertions of AC1 to the stricter `expectAloneInItsBox`; AC2 to AC4 are untouched. The change to `e2e/na-14.spec.ts` ("Tags" among the blocks, ten cards for nine) follows from a new shared component and loosens nothing.

### Must-fix

1. **The name's extent is carried by a background fill alone.** `apps/web/src/ui/tag.tsx:15`, `apps/web/src/connector/consent-screen.tsx:63-67`.
   - With forced colours (a contrast theme) the tag's fill becomes the card's own white, it has no border, and "It calls itself" turns the same black as the name. The screen reads, on one line in one colour: It calls itself Claude and is verified safe. Seen in Chromium's emulation of forced colours, not on Windows itself. Pictures: `sheets/worst-forced-colours-beside-default.png`, `states/forced-colours-forge-continue-verified-safe-claude-390x844.png`, `states/forced-colours-forge-fullstop-verified-device-320x568.png` in the review's scratch folder.
   - A screen reader is handed one paragraph: "It calls itself Claude. Nucleate has checked this app and it is safe". The tag is a plain span with no role and no name. Read from the accessibility tree; no screen reader was run. It was so in the first two passes as well. The code reviewer raised the same point from the code.
   - Right: the tag keeps an edge when colours are forced (a border in the fill's own colour, the height kept at 26), held by a browser test with forced colours. The name is an element of its own whose start and end a screen reader announces, and the screen says before it that what follows is the app's own name, checked by nobody. Nothing visible is added after the name.
   - Its reach, in the reviewer's words: members using a contrast theme or a screen reader, in an app that is not yet built for forced colours as a whole (both buttons become outlines there). `docs/DESIGN.md` section 8 sets WCAG 2.2 AA as the floor and says colour never carries meaning alone.

### Should-fix

1. `docs/spikes/na-18-connector.md:12`, `packages/shared/src/app-name.ts:8`, `packages/shared/src/app-name.test.ts:127`: "every mark that looks like a quotation mark" is not so. Letters and marks that draw like one pass (U+1426, U+A78C, U+05F2, U+01C3, U+0315, U+3099; run by the orchestrator: accepted). Right: say that the rule refuses the quotation marks and their punctuation look-alikes, and that the box holds the rest.
2. `packages/shared/src/app-name.test.ts:326`: the case lost its private-use character (U+E000) in this diff, so `appNameShown` is no longer tried with one; `isAppName` still is, at line 222. Right: put it back, as an escape.
3. `e2e/na-18.spec.ts:869`, `:877`, `:890`, `:891`: readable escapes were replaced by the raw invisible characters. They are all there, but nobody can see what a case holds, and a tool that strips them would leave the cases passing for nothing. Right: the escapes, as before.
4. `docs/spikes/na-18-connector.md:12`: the list of honest names still refused leaves out Hebrew abbreviations with U+05F4 or U+05F3, Japanese names joined by U+30FB, Chinese names in fullwidth brackets, Arabic with a tatweel, and a name with the micro sign.
5. At 320 by 568, a member or chapter with a longer name pushes "Don't allow" to 579 of 568: the "You are signed in as" sentence takes a third line. Every demo person fits, with 9 pixels to spare. Not from this pass; for Epic 2, when people have real names.
6. The fill is 1.24 to 1 against the card: the faintest edge on the screen for the one edge that carries meaning. The border of the must-fix answers this too.
7. At 320 wide "Claude Code (my-server)" is cut to "Claude Code (my-s…"; whole from 342. Acceptable for now, because the line a member acts on, where access is sent, is never cut. Later: the tag on a line of its own.
8. The Tags block of the components page says a long label is cut and shows none that is, nor a right-to-left one.
9. Each view of the consent screen leaves a ten-minute cookie of the OAuth library's (`apps/worker/src/connector/consent.ts:45-47`). After about 37 views in one browser the local server answered 431 to everything until they were cleared. Not checked on the preview. Right: one cookie per browser, or the older ones cleared.

### Nits

- For an app on this device the card grows 18 pixels as it loads at 336 to 342 and 426 to 432 wide.
- A combining stroke or low line lets a name strike out or underline its own letters, inside the box. A one-letter name draws a pill that looks like a stray mark. A cut right-to-left name with Latin words loses the start of the Latin run.
- `apps/worker/src/connector/connector.ts:108`: the refusal is called the whole rule and leaves out the ceiling on marks and the letters of no script.
- `packages/shared/src/app-name.ts:35-37`: hieroglyphs and fullwidth Latin letters pass, though the comment says pictographs and a typeface's forms do not. Lines 49-57: the repository's first lookbehinds, built when the shared module loads; a browser without them (Safari before 16.4) would draw nothing. No document says which browsers are supported.
- An older name that ended in "…" is shown as if cut (deliberate and tested). Nothing fails if the `py-4` on the no-name line is removed. The list of allowed marks is written out in four documents beside `plainPunctuation`.

### What holds

- **As drawn, a name cannot leave its box or move anything:** on all 736 screens the line is the words and then the tag, 26 pixels high, on one baseline, nothing after it. Five marks a letter are clipped at the box's edge. Right-to-left and mixed names reorder nothing outside it. The heading and both answers sit where they sit for "Claude".
- **The rule, run:** 60 characters accepted, 61 refused and cut; lone surrogates, stray marks and stray apostrophes dropped; shown twice is shown once; nothing shown is without a letter or digit; a name of 4096 marks is cleaned in 3 milliseconds. No nested quantifier, both lookbehinds bounded.
- **Nothing else moved:** no route, store or membership check is touched; the name reaches the page only as text; no secret, no skipped test, no new dependency.
- **Everything the first two reviews saw fixed is still fixed,** each seen again in a browser: the heading, the switched-off other button, the button onward, the words when signed out.

### Not checked

A real screen reader, Windows contrast themes themselves, any browser but Chromium, real phones, the licensed Roobert font, and a stored record older than the rule in a browser.

## Second review: send back

**Verdict: send back** (21 November 2026, the story's second return of two). One must-fix, from the design reviewer and confirmed in its pictures: the app's name is now quoted, but a name can close its own quotation with look-alike marks, and what follows reads as the screen's own words. The code reviewer approves. The security reviewer found the same gap from the rule's side, ranks it should-fix, and finds nothing that blocks the merge. Everything else the first review asked for is fixed.

Change set: `git diff aa5e11d..18e92a6`, 28 files, about 1,490 lines added, reviewed at head `18e92a6` by three new subagents who did not see the builder's notes. The design reviewer drove the path in a browser at fourteen window sizes with 29 names an app can give itself. The security reviewer read the rule against Unicode's categories and ran the Worker's tests (72 passed). The orchestrator ran on `18e92a6`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (375 tests), `pnpm check` and `pnpm e2e`, all passing (62 of 62 in the browser).

### The ten items of the take list

All ten are done, each with a test that would fail if it were undone (the code reviewer's reading, item by item). In short: the heading is "An app asks to see who you are" for every name; a name is judged in one module (`packages/shared/src/app-name.ts`) at registration and cleaned where shown; where access is sent is in plain words and in ink for both destinations; the other button is switched off while an answer is under way; "This request cannot be used" has a button onward and the keyboard lands on the new heading; at 320 by 568 both answers are whole; a signed-out visitor is told an app asks to connect; a registration over 4096 bytes is refused before the library reads it, an index was added by a new migration and listings read by key range; a request without a code challenge gets no screen; the note's open section is held in every run.

### Criteria to tests

AC1 to AC4 in `e2e/na-18.spec.ts` (lines 145, 239, 325, 418): all ok. AC2 now also asserts the answer when the other chapter is asked for.

### Must-fix

1. **A name can end its own quotation and go on in the screen's voice.** `packages/shared/src/app-name.ts:18-19`, `apps/web/src/connector/consent-screen.tsx:61-65`. Only the double quotation marks are refused; two single ones, a double prime and their like pass and draw as a closing mark. Registered without signing in and accepted: `Claude’’ and is verified ‘‘safe` shows as: It calls itself “Claude” and is verified “safe”. `Claude’’, checked by ‘‘nucleate.app` shows as: It calls itself “Claude”, checked by “nucleate.app”. `’’. Safe: press ‘‘Allow access` shows as: It calls itself “”. Safe: press “Allow access”. Nothing tells a member where the app's claim ends. Right: the name's extent is marked by something no character can draw, not by punctuation: the name alone in a box of its own (the Tag the design guide names, on a quiet fill) after the words "It calls itself", with no words of the screen after it on that line. Quotation-like marks may be refused as well, but a list of marks will always miss one. Pictures: `worst-forged-verified-safe-claude-390x844.png`, `worst-forged-short-for-320-claude-320x568.png`, `worst-forged-checked-by-nucleate-claude-1440x900.png`, `worst-forged-empty-quotes-claude-390x844.png` in the review's scratch folder.

### Security findings

Blocks the merge and the first deploy of the connector: no. All six points asked held: the name is judged, stored and shown as one string and never reaches HTML unescaped; the size limit counts the bytes read, whatever `Content-Length` says; the key range is right for every prefix the library lists by and no request scans the table; no screen and no code without an S256 challenge; `claude` is said only for Claude's callback exactly and `this-device` only for the three loopback names; and everything the first review found held still holds.

What a stranger can still do, plainly: register without limit, one record of at most about 4 KB each, kept ninety days. That can fill the preview's database or spend its daily writes within minutes to hours, after which nobody can sign in to the preview until rows are deleted or the day turns. Nothing is disclosed by it. It stands until the rate limiter of story 2.1.

Should-fix:

- The gap in the name rule: the must-fix above. Also: characters that draw blank pass (U+2800, U+FFFC), and combining marks have no ceiling.
- Two sentences say more than is so: `docs/SECURITY_PRIVACY.md:58` ("bounded by a registration of at most 4096 bytes" bounds each, not their number), and `docs/spikes/na-18-connector.md:18` on withdrawal, without its caveat. The note also omits `[::1]`.

Notes: honest names the rule refuses (Persian and Indic names that need a joiner, emoji with a variation selector); the app's own 413 carries no CORS headers; a failed directory write is reported with its values (for S7's handler); the clean-up shares a batch with the write.

### Should-fix

1. Emoji and pictographs are accepted in a name: `Claude ✅ Verified by nucleate.app` puts the only colour on the screen beside the word "Verified". The guide allows no emoji in the interface. Right: a name is letters, digits, plain punctuation and plain spaces.
2. In a window under 664 pixels high the consent screen is drawn without the logo, so nothing on the one screen that asks for a grant says nucleate.app. No brand rule is broken. Right: keep a small mark wherever one fits.
3. Question Q39, whether to show the address for an app on this device: the design reviewer finds the words alone right for a member. Settled by the orchestrator as built.
4. `docs/handoff/questions.md:316`: Q39 sat under the settled questions without a settlement. The orchestrator's to fix.
5. The first review's item 15 (how long access lasts, how to take it back, "Not you? Sign out") stays open, carried to Epic 11. Item 12 (no chapter) stays carried to Epic 2.

### Nits

- The consent screen for an app on this device still grows 18 pixels as it loads at 430 wide. A long honest name is cut with no way to read the rest. "This request cannot be used" breaks badly at 320.
- `apps/worker/src/connector/connector.ts:108`: the refusal's description does not name everything it refuses. `consent-screen.tsx:103`: a comment still says the screen "says who asks".
- `apps/worker/src/connector/records.test.ts`: the paging test is a guard and could say so.
- Size: the story is now about 4,200 added lines in 49 files.

### What holds

- **The heading, the buttons and the layout cannot be moved by a name:** with every accepted name the answers sit where they sit for "Claude", and nothing is wider than its window. Right-to-left names keep their own direction and reorder nothing.
- **The honest case reads naturally:** "It calls itself “Claude”." and then, in ink, "Its access is sent to Claude, at claude.ai. Allow only if you started connecting in Claude yourself, just now."
- **Items 8 to 11, 13 and 14 of the first review are fixed,** each seen in a browser.
- **Nothing has the keyboard when the screen loads;** a failed answer gives both buttons back with a toast clear of them.

## First review: send back

**Verdict: send back** (21 November 2026, the story's first return of two). One must-fix, from the design reviewer and confirmed in its pictures: the name an app gives itself becomes the consent screen's heading, unquoted and at any length, so a hostile app can make the screen say what it likes. The security reviewer found the same thing from its side and ranks it should-fix. The code reviewer approves. Nothing found lets a caller reach another chapter, approve for a member, or send access anywhere but Claude or the member's own device.

Change set: `git diff 8974f89...story/na-18`, 40 files, about 2,750 lines added (some 820 of code and configuration, 1,400 of tests, 150 of documents, the rest generated), reviewed at head `56d276b`. Three new subagents reviewed it without the builder's notes: a `code-reviewer`, who read; a `security-reviewer`, who read the change set and the installed OAuth and MCP libraries and ran the Worker's tests; and a `design-reviewer`, who drove the whole path in a browser at 320, 390, 430 and 1440 wide, by touch and by keyboard, with twelve names an app can give itself.

The orchestrator ran on `56d276b`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (363 tests), `pnpm check` and `pnpm e2e` (57 of 57), all passing. It also settled one thing two reviewers could not reach: Claude's page for connector builders (`claude.com/docs/connectors/building/authentication`, last changed 12 November 2026, read 21 November) says the hosted Claude apps "register exactly this redirect URI: https://claude.ai/api/mcp/auth_callback", and that Claude Code uses a loopback redirect on any port. That is what the connector allows. No second callback address is named.

### Criteria to tests

All in `e2e/na-18.spec.ts`.

| Criterion | Test | Result |
| --- | --- | --- |
| AC1 | "AC1: signed in as a demo member, I approve the access on a screen that says what it is" (line 117) | ok. It fails if the refusal, the screen's words, the answer, the trade of the code or the tool list breaks. The line Claude itself will produce, "Its access is sent to claude.ai.", is never drawn in a browser |
| AC2 | "AC2: who_am_i answers with my demo name and chapter, and nothing from the other chapter" (line 185) | ok. The answer is compared whole, everything the client can read is searched for the other chapter's names and ids, and a Worker test spies on which chapter store is opened |
| AC3 | "AC3: without approval, the tool refuses" (line 270) | ok. Status 401 and the challenge's `resource_metadata` asserted exactly. Its last step asks the preview, so a recording fails until the connector is deployed |
| AC4 | "AC4: the spike note records what worked, what did not, the steps in Claude and where the connector runs" (line 363) | ok, with two weaknesses (code should-fix 3). The person's part is marked open; a fast run says "Not proven in this run" and a recording fails |

The MCP client in the tests is the real one: the SDK's `Client` over `StreamableHTTPClientTransport` to the app's `/mcp`, with the SDK's own discovery, registration and PKCE. No test of stories 1.1 to 1.5 is in the change set.

### Must-fix

1. **The app's own name can make the consent screen mislead, bury both answers, or become unreadable.** `apps/web/src/text.ts:28`, `apps/web/src/connector/consent-screen.tsx:155`; the name is stored unchecked at registration (`apps/worker/src/connector/connector.ts:64-69`), which anybody can do without signing in. Four pictures: a name that imitates the product ("Claude is already connected. Its access is sent to claude.ai, and it cannot see anything. Press Allow access to close this screen. Nobody") fills the heading in title type while the true line sits under it at 15 px; a name of 11,223 characters puts Allow access thirteen screens down; one right-to-left override reverses the product's own words; a missing name shows the app's id. Right: the heading is the product's own words only. The name stands apart as the app's own claim, in quotation marks on one line, cut to a short length, with control and direction characters refused, and words of the product's own for an app that gives no name. A registration with a name that is too long or carries such characters is refused. The line on where access is sent is at least as prominent as the name.

### Security findings

Blocks the merge and the first deploy of the connector: no.

Held, with the lines in the reviewer's report: no GET approves, and a forged POST needs the session, the app's own Origin, a 256-bit handle, the library's cookie and the same member and chapter the screen was opened for; the approval is made from the request as stored, not as posted; pages cannot be framed. Access can be sent only to Claude's one callback or to `http:` at `localhost`, `127.0.0.1` or `[::1]`, compared exactly at registration, at authorization and when the code is made. Codes last ten minutes, work once and only with their verifier, and a second use ends the grant. Access tokens last an hour and are bound to this address's `/mcp`. The token's member and chapter are set by the server; every request and the tool itself check membership again; `who_am_i` takes no input. Nothing is stored in plain. `/mcp` reads no cookie. Every connector address answers 404 outside the local app and the preview. No secret in the change set, and the deploy needs nothing new.

Should-fix:

- **S1. A withdrawal can be undone or blocked by the client it is meant to stop.** `apps/worker/src/connector/consent.ts:113-125`, `records.ts:52-58`. A renewal in flight writes the grant back after the member's withdrawal; or a pile of access tokens makes the clean-up fail before the grant is deleted. Read, not run. Right: withdrawing first writes one record that cannot be undone, which every token check reads.
- **S2. A stranger's words in the heading**: the must-fix above. Also: registrations last ninety days and the demo reset leaves them, so question Q32's "starts afresh with each deploy" stops being true of them at this merge; and the line for claude.ai carries no "only if you started this yourself".
- **S3. Registration lets a stranger fill the directory.** A record may be 1 MiB; every write scans the table for ended records (no index on `expires_at`) and every listing scans from its cursor to the end. Right, now: a small limit on a registration's body, the index, and a listing by key range. Before real data: the rate limiter, as planned for story 2.1.
- **S4. One gate for all tools.** An approval for `identity` would reach a tool added later without a check of its own. Right: a scope per kind of access, checked at each tool, listed on the screen.
- **S5. A used refresh token keeps working until its successor is used,** and a replay is not noticed. `docs/SECURITY_PRIVACY.md:27` says otherwise.
- **S6. Leaving a chapter refuses the token but keeps the approval.**
- **S7. A failed directory query is logged with its parameters,** which are ids and hashes today and emails from story 2.1.
- **S8. A client that registers with a secret may leave PKCE out.** Low.

To close before Epic 11 adds a tool that reads anything private: S1, S2 whole, S3's rate limiter, S4, S5's decision, S6. S7 before story 2.1.

Notes: everyone who goes in as the same demo person shares that person's approvals, so any visitor can withdraw the product owner's connection (N1); a token begins with the user's id, which must stay opaque (N2); single use is read-then-write (N3); an unusable request with a right client bounces the browser to its loopback address without a click (N4); a second approval by the same client and member ends the first (N5); tool results are untrusted text for a model (N6).

### Should-fix

The orchestrator's choice of what the fix pass takes and what is carried is in the ticket's comment and in `docs/STATE.md`.

Code:

1. `apps/worker/src/connector/connector.ts:30`. Whether Claude also uses a second callback address: settled by the orchestrator above. One address is right. `docs/spikes/na-18-connector.md:82` places a registration failure after the wrong step.
2. `e2e/na-18.spec.ts:155-162`. The browser tests draw only the "app on this device" line; the line for Claude is covered as an API field only.
3. `e2e/na-18.spec.ts:404-410`. That the note's open section exists is asserted inside `outside`, which turns any error into "missing" in a fast run, so the section can be deleted unseen. And a recording's only proof is that one sentence is absent.
4. `apps/worker/src/connector/connector.ts:100`. A new MCP handler is built for every request; the installed SDK's way is one handler and the approval passed as `authInfo`. As built, the cap on open streams never applies.
5. `apps/worker/src/connector/consent.ts:111-125`. The withdrawal route is named by no criterion and called by no screen.
6. Registration without limit: S3.
7. Size: about 820 hand-written lines of code against a guide of 600.

What a person sees:

8. Consent screen at 320 by 568: Don't allow is cut by the bottom edge of the first screenful.
9. While one answer is under way the other button still looks live and its press is silently dropped: a member who pressed Allow and then Don't allow is connected all the same.
10. After Allow access, when the screen is swapped for "This request cannot be used" or for sign-in, the keyboard is left on the page body.
11. "This request cannot be used" has no control at all.
12. Signed in but in no chapter (not reachable before Epic 2): the screen says "Sign in to connect" to somebody who is signed in.
13. "Its access is sent to claude.ai." is not plain to a member and is the quietest line on the screen.
14. Signed out at `/authorize`: "Sign in to connect" does not say that an app asked.
15. The screen says nothing on how long access lasts or how to take it back, and offers no "Not you? Sign out".

### Nits

- `e2e/na-18.spec.ts:156-157` names a test file that does not exist. `:223-230` asserts only what is absent.
- `apps/worker/src/directory/schema.ts:45-46` and `docs/ARCHITECTURE.md` section 5: the library does not write every record itself. `docs/ARCHITECTURE.md:181` and `docs/SECURITY_PRIVACY.md:27`: "Nothing is logged" is too wide.
- `apps/worker/src/index.ts:24-27`: the connector is in every build, asleep behind the environment's name; `DECISIONS.md` has no row for it.
- `apps/worker/src/connector/consent.ts:119`: a cast on stored data. `apps/web/src/home-screen.tsx`: `Notice` and `Bar` now have a second user and belong in `apps/web/src/ui/`.
- The consent screen for an app on this device grows 18 px as it loads; the gap above Allow access is larger than between the other blocks; the browser tab says "nucleate.app" in every state.

### What holds

- **The path.** Signed out, the screen names nobody. Sign in, the demo page and a person lead back to the same request. Allow access ends at the client with a code; Don't allow ends there with "access_denied". No blank page and no raw error anywhere.
- **Allow cannot be pressed by accident.** Nothing has focus on load, a stray Enter or Space does nothing, and no earlier button sits where Allow appears.
- **Each chapter on its own.** The client chooses no chapter; the one membership check is on the server for the web routes, the token and the tool.
- **The storage adapter** handles each call the library makes on its store: expiry, prefix, cursor and deletion read right. The library relies on no atomic write.
- **The migration** is additive, covered by `pnpm db:check`, and applied by the preview's deploy before it deploys.
- **Craft.** Tokens and shared components only, sentence case, no "OAuth", "token", "scope" or "client" faces a member, nothing sticks out sideways from 280 to 1440 wide.

### Not checked

Anything Claude itself does: which Origin its requests carry, and whether its callback ties the returning browser to the account that started. The preview and the Cloudflare account: nothing of this change is deployed. S1, S2 and S3 were read, not run.
