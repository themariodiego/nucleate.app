# Review of NA-18: Connect Claude to a first tool

The newest review is first.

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
