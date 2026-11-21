# Spike: connect Claude to a first tool (story 1.6, NA-18)

This is the spike for item 8 of `docs/ARCHITECTURE.md`, section 10: a remote MCP server with OAuth on the app's own Worker, added to Claude as a custom connector by a person. Written on 21 November 2026 by the builder of story 1.6.

It was built as the smallest thing that is real: one tool, `who_am_i`, behind the app's own sign-in and its own consent screen. Everything below under "What worked" is held by a test. What only a person can show, that Claude itself gets through, is the section "What the product owner saw in Claude": he tried it the same day, and it holds what he reported.

## What worked

All of it on this machine, with a real MCP client (the SDK's own, `@modelcontextprotocol/client` 2.4.0) that is given the connector's address and nothing else, as Claude is. The browser tests are `e2e/na-18.spec.ts`; the Worker's are `apps/worker/src/connector/connector.test.ts` and `records.test.ts`.

- **Discovery.** Asked without a token, `/mcp` answers 401 with `WWW-Authenticate: Bearer … resource_metadata="…/.well-known/oauth-protected-resource/mcp"`. That document names the connector and its authorization server, whose own document names where to register, where to send the person and where to get tokens. The client found its way from the 401 alone.
- **Registration.** The client registers itself (Dynamic Client Registration). Only two kinds of address may be sent a member's access: Claude's own callback, `https://claude.ai/api/mcp/auth_callback`, exactly, and an app on the member's own device (`localhost`, `127.0.0.1` or `[::1]`, over `http`), which is what Claude Code is. Anything else is refused at registration. Claude's page for connector builders says the same of what Claude sends (`claude.com/docs/connectors/building/authentication`, last changed 12 November 2026, read 21 November 2026): for the hosted Claude apps, "register exactly this redirect URI: https://claude.ai/api/mcp/auth_callback"; Claude Code uses a loopback redirect on any port, to be matched for `localhost` and `127.0.0.1` with the port ignored. So one address of the web is named, and no second. Also refused, since the reviews: a registration of more than 4096 bytes, and a name that is not letters with the marks that belong to them (five in a row at most), digits, plain spaces, the marks `. , - _ ( ) / : & + # @` and an apostrophe between two letters, at most 60 characters, with a letter or a digit among them. So no emoji or other symbol, no quotation mark and none of the punctuation that looks like one, and no name of punctuation alone. Letters and marks that are drawn much like a quotation mark do pass (a Canadian syllabic, the saltillo, a combining comma above a letter): the rule keeps what is stored fit to show one day, and was never what keeps a name from passing for the screen's words. A client that gives no name at all is registered. Honest names this still refuses: one that needs a joiner nobody sees (Persian, Sinhala and some other Indic words), one with an apostrophe at the end of a word ("Klaus' tools"), a Hebrew abbreviation written with its own marks (gershayim or geresh), a Japanese name joined by a middle dot, a name in fullwidth brackets as Chinese writes them, an Arabic name lengthened with a tatweel, one with the micro sign, and one with an emoji, a question mark, an exclamation mark or a dash that is not the hyphen. Such a client cannot connect until its name is changed: the refusal says the rule.
- **Approval on our own screen.** The client sends the browser to `/authorize`, a page of the web app. Signed out, it asks the person to sign in and brings them back. Signed in, it says that an app asks, as whom the person answers, what the app will see (their name and their chapter), that it sees nothing else and changes nothing, and where its access is sent. It does not say what the app calls itself. Anybody can register a name and nobody checks it, and three versions showed that a stranger's words cannot stand on this screen: as its heading, a name made the screen mislead (first review); between quotation marks, a name closed the quotation with look-alike marks and went on in the screen's voice (second review); alone in a grey box, the box was a fill that a contrast theme does not draw and a screen reader does not announce (third review). The product owner then chose to drop the name (answer A17). The screen says only what is checked and is told nothing a client says of itself when it registers but the address the browser is sent on to, which no screen draws, so it is the same, word for word and pixel for pixel, for every name. Allow access sends the browser back to the client with a code; Don't allow sends it back with `access_denied`.
- **The answer is the member's own act.** It is taken from a page of the app only (another site's request is refused with 403), with a handle that works once, for ten minutes, in the browser the screen was opened in, and only from the member the screen was opened for.
- **`who_am_i`.** With the token the approval led to, the tool answers `{ "name": "Anton Example", "chapter": "Alpha" }` and the sentence "This is Anton Example, of the chapter Alpha." It is marked read-only and takes nothing.
- **Each chapter on its own.** A token carries one member and one chapter, by their ids, encrypted. For every request the directory is asked whether the approval still stands and whether the member is still in that chapter, and only then is that one chapter's store opened. Whatever the client sends along, in the arguments, the address or a header, changes nothing. A member of Alpha gets nothing of Beta, and the token is no session of the app: the app's own routes answer it with 401.
- **Refusal.** No token, a made-up token, a token shown at another address, a refused request, a code used twice, a withdrawn approval and a member who has left the chapter all end the same way: 401 and where to ask for access. A code that is used twice also ends the access its first use gave.
- **Withdrawal.** `DELETE /api/c/:chapter/connector/approvals`, asked by the signed-in member from a page of the app, ends every approval they gave in that chapter. The very next request with the old token is refused, and so is its renewal. It is not yet safe against a client that sets out to stay connected: a renewal that is under way can write the approval back after it, and enough tokens can make the clean-up fail before the approval is deleted (`docs/SECURITY_PRIVACY.md`, section 5). That, and a screen for withdrawing, are Epic 11's.
- **Both ways of speaking the protocol.** The SDK's handler answered a client that opens with the 2025 handshake and one that sends each request whole, as the revision of 28 July 2026 has it, from the same code.
- **Nothing readable is stored.** Tokens, codes and handles are kept as hashes only. What an approval is for is encrypted with a key that the token alone unwraps. A record names a member and a chapter by id. Nothing of a request, a token or a person is written to a log.

## What did not work

Nothing failed outright. These are the places where the plan, the documentation and the code disagreed, and what was done.

- **Cloudflare's wrapper was not needed.** The plan named `createMcpHandler` from Cloudflare's `agents` package. Since SDK version 2 that function wraps one of the same name in the protocol's own SDK, `@modelcontextprotocol/server`, which runs on Workers as it is. The wrapper adds an allowlist for origins, CORS headers and a way to read who is asking that needs Node's compatibility flag, and it brings eleven more dependencies. The connector calls the SDK's handler directly and checks the origin with the SDK's own helper (decision S21).
- **The OAuth library keeps its records in KV only.** There is no setting for another store. KV cannot be pinned to the EU and may take a minute to forget what was deleted, which the architecture had planned around. A KV namespace would also have been one more thing to create in Cloudflare and one more permission for the token in GitHub. The library reaches its store through four calls on a binding it is handed, so it is handed those four calls over a table of the directory instead (`apps/worker/src/connector/records.ts`, decision S20). What this costs: an upgrade of the library must be read for any new call it makes on its store, and the tests of the whole flow are what would catch one.
- **Client ID Metadata Documents are switched off.** The specification now prefers them to registration, and Claude offers both ("Use Claude's published identity" and "Register automatically"). They make the server fetch an address that the client names, need a compatibility flag, and cannot be tried on a builder's machine without a public address. So the first route is registration alone, and Claude is expected to choose "Register automatically". The library prints one warning each time the Worker starts, that the documents are disabled: they are, by choice. A second look belongs to Epic 11.
- **Whether a browser page may call the connector.** The specification says a server must refuse an `Origin` it does not know; Claude's pages for builders warn that too strict a check refuses Anthropic's own requests, and do not say which origin those carry. The connector accepts a request with no `Origin`, and one from the app's own address, from `claude.ai` or from the member's own device. If Claude's servers send another, the connector answers 403 and the product owner's first step fails: see the questions below.
- **The redirect address's host is said in words, not shown, for an app on the device.** The specification's security considerations say an authorization server "MUST clearly display the redirect URI hostname during authorization", and Claude's page repeats it. For Claude the screen shows it: "Claude, at claude.ai". For an app on the member's own device the hostname is `localhost` or `127.0.0.1`, which tells a member nothing; the screen says "an app on this device", which is what that hostname means, with the warning the specification recommends for it. Question Q39 asks whether that is how it should stay.
- **The consent screen does not name the app.** The protocol's page on security best practices asks that the consent page of an MCP proxy server "Clearly identify the requesting MCP client by name". A proxy server there is one that signs people in through a third party's authorization server with one client id of its own; this connector signs people in itself, so the sentence is not about it. It is written down because a later reader will meet it. A name that anybody can register identifies nobody, the screen says where the access is sent, which is checked, and a name returns when it can be a verified one (Epic 11; Client ID Metadata Documents tie a client to a domain).
- **Claude drew an icon that is not ours.** When the product owner added the connector, Claude showed a gradient heart beside it. Found on 21 November 2026: the preview served no icon at all (`/favicon.ico`, like every address that is no file's, answered with the app's own page), the page linked none, and the connector said nothing of an icon to its client. Claude's pages for builders do not say where the icon of a custom connector comes from; the one icon they speak of is the one a directory listing is submitted with. So where the heart comes from is not known. The bare domain, `nucleate.app`, whose site is not this repository's, could not be reached from the build's machine to look at its icon.
- **Context7 answered with its monthly limit (429)**, so every page was read at its vendor's own address. One support article that older notes pointed to (`support.claude.com`, article 11503834) is gone; its content is now at `claude.com/docs/connectors/building`.
- **Not built here, and where it comes.** Limits on how often the registration and token endpoints may be asked: with the one rate limiter that sign-in brings (story 2.1), before any build that is not the preview answers at these addresses. A screen to see and withdraw approvals, a choice of chapter for a person in two, tools beyond the first, and a permission for each: Epic 11.

## Where the connector runs

In the same Worker and at the same address as the app, as `docs/ARCHITECTURE.md` drew it. The address a person pastes into Claude is the app's own with `/mcp`:

- the preview: `https://dk.nucleate.app/mcp`
- a builder's machine: `http://localhost:5173/mcp`

The address must not change once members have added it: Claude keeps a connector by its address.

| Address | What answers | Who asks |
| --- | --- | --- |
| `/mcp` | The MCP server, behind a token | Claude's servers, or an app on the member's device |
| `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-authorization-server` | Two documents that say where everything else is | The client, before it has a token |
| `/oauth/register`, `/oauth/token` | Registration, and tokens: a code traded once, renewal, and the client's own revocation | The client |
| `/authorize` | The consent screen, a page of the web app | The member's browser |
| `/api/c/:chapter/connector/consent`, `/api/c/:chapter/connector/approvals` | What the screen shows and the member's answer; withdrawing | The consent screen, for a signed-in member of that chapter |

**In which builds.** The code is in every build. It answers where `ENVIRONMENT` is `local` or `preview`, which are the two places with a way to sign in, and 404 anywhere else, as if it did not exist. Production has no section in the Worker's configuration yet and no sign-in, so nobody could approve there in any case. It is switched on for production by naming production in that one list, together with the rate limiter.

**What it needs in Cloudflare.** Nothing new: no binding, no secret, no setting. Its records are one table of the directory, `connector_records`, which the deploy command creates with the directory's other migrations. The preview's directory is stored in the EU.

**How long things last.** These are the library's own defaults. A code: ten minutes, used once. A consent screen: ten minutes. An access token: one hour. Its renewal: thirty days from the approval, with a new renewal token each time, and the one just used keeps working until the new one is first used; after that the member approves again. A client's registration: ninety days, renewed while it is used. A reset of the demo data leaves all of them alone, locally and on the preview, so a deploy of the preview does not disconnect anybody (question Q38).

## The steps a person takes in Claude

As Claude's own pages describe them on 21 November 2026, for a Free, Pro or Max plan, where a member adds a custom connector to their own account. On a Team or Enterprise plan an owner adds it once in Organization settings, Connectors, and each member then presses Connect. The product owner followed them against the preview on 21 November 2026, as they stand here: the last section says what he saw.

1. In Claude, open the Connectors directory (`https://claude.ai/customize/connectors`).
2. Select **Add**, then **Add custom connector**.
3. Name it `nucleate.app (preview)` and enter the address `https://dk.nucleate.app/mcp`. Select **Continue**.
4. Keep every option that is marked **Detected**. What is expected: sign-in is needed, and the OAuth client is "Register automatically".
5. Select **Add**, and then **Connect**.
6. A browser opens `dk.nucleate.app`. Signed out, it says "An app asks to connect to nucleate.app" and "Sign in to see what it asks. You will come back to this screen.": press **Sign in**, then **Try it with demo data**, then a person, for example **Asta Example, lead**.
7. The consent screen is back. It says "An app asks to see who you are", "You are signed in as Asta Example, a lead of Alpha.", "It will be able to see: Your name, Your chapter", "It cannot see anything else, and it cannot change anything.", and "Its access is sent to Claude, at claude.ai. Allow only if you started connecting in Claude yourself, just now." It says nothing of what Claude calls itself: no screen shows an app's own name (answer A17). Press **Allow access**.
8. Back in Claude the connector is connected. Its page lists one tool under Tool permissions: `who_am_i`.
9. In a chat, turn the connector on (the **+** button, Connectors) and ask "Who am I in nucleate?". Claude calls `who_am_i`, and answers that you are Asta Example of the chapter Alpha.

## What the product owner saw in Claude

The product owner tried it on 21 November 2026, in Claude on the web (`claude.ai`), against the preview. He followed the nine steps above as they are written and met no error at any of them. In his words: "I tried on Web, did all the steps, then asked in claude.ai chat. No errors as far as I can tell."

In a chat he asked: "Use my plugin connector nucleate.app (preview) and tell me: Who am I in Nucleate?" Claude showed the line "Used nucleate.app (preview): Who am I" and answered: "In Nucleate, you're Asta Example, a member of the Alpha chapter." The tool gives a name and a chapter and no role, so "a member" is Claude's own word: Asta Example is a lead.

The orchestrator of the build saw one thing more that day. The connector he had added in Claude was also there in his Claude Code cloud session, without a second approval, and `who_am_i` answered `{"name":"Asta Example","chapter":"Alpha"}` there.

His one complaint: in Claude the connector's icon is a gradient heart that is not ours. "It should be the Nucleate Logo (without the text, just the icon)." What was found, and what was done about it, is under "What did not work": "Claude drew an icon that is not ours".

His try, held against the eight things it was to settle. "Not reported" means that he did not say, and that nobody has guessed:

1. **The plan and the place.** The web, at `claude.ai`. The plan: not reported. Nothing was reported of the desktop app or the phone.
2. **Step 4.** Not reported: neither which options Claude marked as Detected, nor what it chose for the OAuth client.
3. **Step 6.** Not reported in particular, and no error. One thing follows from the answer he got: an approval was given as Asta Example, because Claude answered as her, and a token comes from nowhere but Allow access on the consent screen.
4. **Step 7.** Not reported: he did not say what the screen's lines were.
5. **Step 8.** Not reported for the connector's page. In the chat, Claude named the tool by its title, "Who am I".
6. **Step 9.** Claude's answer is above, word for word. Whether it asked before it used the tool: not reported.
7. **Anything that failed.** Nothing: "No errors as far as I can tell." The icon is the one thing that was not as it should be.
8. **Later, without doing anything.** Not reported: he tried and reported on the same day. Whether Claude still answers the next day, and after the next deploy of the preview, without connecting again, is still to be seen. The deploy that brings the icon is the first such deploy.

## What was read

All on 21 November 2026, at the vendors' own addresses.

- The MCP specification, revision 2026-07-28, at `modelcontextprotocol.io/specification/2026-07-28`: `basic/authorization`, `basic/authorization/security-considerations`, `basic/authorization/client-registration`, `basic/authorization/authorization-server-discovery`, `basic/transports` and `basic/transports/streamable-http`; and, for the round that dropped the app's name, `basic/security_best_practices`.
- The TypeScript SDK's own pages at `ts.sdk.modelcontextprotocol.io/v2`: `serving/hono`, `serving/web-standard`, `serving/authorization`, `servers/tools`, `clients/oauth`, `clients/connect`. And the code of `@modelcontextprotocol/server` and `@modelcontextprotocol/client` 2.4.0 as installed.
- Claude's pages for builders at `claude.com/docs`: `connectors/building/authentication`, `connectors/building/testing`, `connectors/building/troubleshooting` and `connectors/custom/add-unlisted`; and Anthropic's addresses at `platform.claude.com/docs/en/api/ip-addresses`.
- Cloudflare at `developers.cloudflare.com`: `agents/model-context-protocol` with its pages `protocol/authorization`, `protocol/transport`, `protocol/tools` and `apis/handler-api`; and `bots/additional-configurations/block-ai-bots`, which says that a new domain lets AI agents through unless somebody changes it.
- The OAuth library, `@cloudflare/workers-oauth-provider` 1.2.4: its README, the guides it ships in `docs/` (`authorization-server`, `resource-servers`, `consent-page`, `mcp-discovery`), `storage-schema.md` in its repository, and its built code for every call it makes on its store.
- Not reached: Context7 (its monthly limit), and nothing else that was needed.

## Versions

`@cloudflare/workers-oauth-provider` 1.2.4, `@modelcontextprotocol/server` 2.4.0 and, for tests only, `@modelcontextprotocol/client` 2.4.0, each pinned exactly. Not used: `agents` (0.34.0 on this day).
