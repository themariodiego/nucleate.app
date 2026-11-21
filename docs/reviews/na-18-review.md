# Review of NA-18: Connect Claude to a first tool

The newest review is first.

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
