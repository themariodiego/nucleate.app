# Security and privacy

The app holds volunteers' names, emails, work records, goals and 1:1 notes, and a chapter's partner contacts. Most members are students at the start of their careers. Treat their data as you would want yours treated.

This page is engineering guidance. It is not legal advice. The organisation should confirm its data protection duties with HQ before real members use the app (see "For the product owner" at the end).

## 1. Rules for the build session

- No real member data, ever. Local and preview environments hold the demo chapters only.
- No production credentials in the session. Production is deployed by a person from a tagged release.
- Agents cannot read `.env`, `.dev.vars`, key files or saved sign-ins. Hooks enforce it.
- Nothing is sent, posted or published on anyone's behalf. Emails and Slack posts go to a local outbox in tests and preview.
- A secret found in the repository or in output is reported at once in `docs/STATE.md` under "Needs a human". Do not try to rotate it yourself.

## 2. Threats to design against

| Threat | Defence |
| --- | --- |
| A member of one chapter reaches another chapter's data | Membership is checked before any chapter store is touched; each chapter has its own store; the isolation suite calls every route and tool across chapters |
| A member reads someone's private data in their own chapter | One permissions function with owner-only and two-people-only cases; private fields left out of lists, search, feeds, emails, Slack posts and exports |
| A member acts as a coordinator or lead | Roles are resolved inside the chapter store on every call, never taken from the browser |
| Someone signs in as another person | Email links are random, hashed, single use and short-lived; sessions are hashed and cookie-bound; asking for a link never reveals whether an email is invited |
| Abuse of sign-in, invitations or the connector | Rate limits per address, per email and per member |
| Script injection through tasks, comments, playbooks, imports | Text is escaped by default; Markdown is rendered through an allowlist; links must be http or https; import rows are validated and cells that start with `=`, `+`, `-` or `@` are neutralised on export |
| The connector does more than the member agreed to | Consent screen lists the tools in plain words; write tools need the member's agreement in Claude; tokens are scoped to one member and one chapter and can be revoked at once |
| A member is talked into approving, or another site approves for them | Access is sent to Claude's own callback or to an app on the member's own device, and to nothing else: nothing else can register. The consent screen's heading is the product's own words; the name an app gives itself is refused at registration unless it is made of letters with the marks that belong to them (five in a row at most), digits, plain spaces, the marks `. , - _ ( ) / : & + # @` and an apostrophe between two letters, at most 60 characters, with a letter or a digit among them, and is shown, cleaned once more by the same rule, as the app's own claim: alone in a box after the words "It calls itself", with no word or mark of the screen after it, beside where its access is sent. The answer on the consent screen is taken from a page of the app only, with a handle that works once in the browser the screen was opened in, and only from the member it was opened for. The page cannot be framed |
| A token, a code or what the directory keeps of one is stolen | A code works once, for ten minutes, with the verifier its client set out with, and a second use ends the access the first one gave. A token is good at the one connector it was approved for, for an hour. Its renewal token is replaced each time it is used, and the one just used keeps working until its successor is first used, which is the library's way of letting a client ask again when an answer was lost: a stolen renewal token that is replayed in that time is not noticed. The directory keeps hashes only, and the connector writes nothing of a request, a token or a person to a log. The member can withdraw, and a member who leaves a chapter is refused from the next request on |
| Leads misuse what they can see | Leads see chapter numbers, not individual focus time; goals only if shared; 1:1s only their own; every role change, removal, XP correction and setting change is in an audit history the chapter's leads can read |
| A stranger uses the preview, which is on a public address | It holds the demo chapters only, in storage of its own, and every deploy loads them afresh. Its demo door signs a visitor in as a demo person and as nobody else, and answers only a request from the preview's own page. What wipes the data asks for a seed token that is made for one deploy and kept nowhere; nothing on the preview lists what it holds. Search engines are asked to leave it alone. Whether a stranger should be able to go in at all is question Q32 |
| A stranger opens the evidence gallery, which is on a public address | It holds recordings of the demo chapters and of command output, and nothing else: no real person, no secret. Its one function reads one bucket, writes nothing and knows no secret; every answer asks not to be indexed and lets a page load the gallery's own files only. What publishes to it can name no other bucket and deletes nothing |
| Somebody who can push a branch uses the Cloudflare token that GitHub holds | Section 6 |
| The operator reads chapter content | The operator role creates chapters and nothing else; it has no membership and no route to chapter stores |

## 3. Always review

`/epic-gate` runs the security reviewer when an epic touches any of these: sign-in and sessions, invitations, roles and membership, the permissions module, anything marked private in the PRD, the connector, imports and exports, the outbox and adapters, the service worker's cache, or a new way into a chapter store.

## 4. Privacy by design

- **Least data.** Email, a name and what the member chooses to add. No date of birth, no address, no phone number, nothing about health, beliefs or background.
- **No tracking of devices.** A focus session is what the member says it is. The app never looks at other apps, windows, keystrokes or location.
- **Private by default.** Focus time, goals, the record and 1:1 notes are visible only to the people the PRD names. Sharing is always a choice, made each time or set by the member.
- **Open rules.** How XP and the leaderboard work is shown to every member. A member can leave the leaderboard and still use everything else.
- **Shared notes only.** A 1:1 has no hidden section. What is written is visible to both people. This keeps the app honest and keeps the organisation out of trouble when someone asks to see their data.
- **Partner contacts.** Business contact details only, with where they came from and the last contact date. Any contact can be deleted completely. Contacts with no activity for 24 months are flagged for deletion.
- **EU location.** Chapter stores and the directory are created with EU data location. The evidence gallery's bucket is too, though it holds demo recordings only.
- **Retention.** Sign-in tokens are deleted when used or expired. Sessions after 30 idle days. Notifications after 90 days. A removed member's profile is reduced to a name on past items after 30 days, unless they ask for immediate deletion.
- **Export and deletion.** Any member can download their data and delete their account (story 12.4). A lead can export the chapter.
- **Logs.** No names, emails, message text or tokens in logs or error reports. Ids only.
- **Backups.** Stated in the privacy page: what is backed up, for how long, and that deletion reaches backups when they expire.

## 5. Headers and platform settings

Strict content security policy with no inline script, `frame-ancestors 'none'`, HSTS, `Referrer-Policy: strict-origin-when-cross-origin`, and a permissions policy that turns off what the app does not use. Cookies `HttpOnly`, `Secure`, `SameSite=Lax`. Fonts and scripts served from the app's own origin: no third-party requests from a member's browser.

As built (story 1.5): the headers are one list in `packages/shared/src/headers.ts`. A page's are written into the build as the `_headers` file Cloudflare reads beside the pages; the policy lets a page load its own files and draw a picture carried in the page (`data:`), which is how the logo and the orb's grain arrive, and nothing else. A page also forbids anyone on the way to the browser to change it (`no-transform` in its `Cache-Control`): Cloudflare stands before every address of the domain and otherwise writes its Web Analytics script, from another origin, into each page (answer A15). Only a page says so, because the same word stops Cloudflare compressing whatever carries it; the scripts and styles a page loads say of caching what Cloudflare says by itself. The Worker sets the API's on every answer, a refusal too: no caching, nothing to load, nothing to frame. A build for the local app or the preview adds `X-Robots-Tag: noindex`. HSTS names this host alone, not the domain's other hosts. `pnpm check` opens the built pages in a browser under these headers, and fails on anything the policy refuses, on a page that does not forbid changing it, and on anything else that does. That Cloudflare keeps to the word is read on the preview itself: `docs/PREVIEW.md`, section 4.

**The connector, as built (story 1.6).** `docs/ARCHITECTURE.md`, section 8, says how it works; `apps/worker/src/connector/connector.test.ts` tries each line of the three rows on it in section 2. Three things are not there yet. Its registration and token endpoints are not rate-limited: the limiter comes with sign-in (story 2.1), and until then the connector answers in the local app and the preview only, where the data is invented; what a stranger can do meanwhile is bounded in size and not in number: each registration is at most 4096 bytes and is kept for ninety days, the table is never read whole, and nothing stops a stranger from registering until the preview's database is full or its writes for the day are spent, after which nobody can sign in to the preview until rows are deleted or the day turns. Nothing is disclosed by it. A withdrawal is not yet safe against a client that wants to stay: a renewal that is under way can write the approval back after it, and enough tokens can make the clean-up fail before the approval is deleted. That is closed in Epic 11, before a tool reads anything private, by a record of the withdrawal that cannot be undone and that every check of a token reads. And there is no screen to see or withdraw an approval: the server can (`DELETE /api/c/:chapter/connector/approvals`), the screen is Epic 11's too. One thing about logs is also open until story 2.1: a query of the directory that fails is reported by the runtime with its values, which are ids and hashes today. A reset of the demo data does not end an approval (question Q38).

## 6. The Cloudflare token in GitHub

GitHub deploys the preview (answer A9), so GitHub holds a Cloudflare API token, as the secret `CLOUDFLARE_API_TOKEN`. It is the one secret the repository has. `docs/PREVIEW.md` says how it is set up.

**What the token can do, said plainly.** Whatever its permissions allow in the whole account: Cloudflare limits a token to an account and a zone, not to one Worker, one database or one address. The token the product owner made has Workers Scripts Edit, D1 Edit and Account Settings Read for the account and, if the form took it, Workers Routes Edit for the zone `nucleate.app`; the first deploy shows whether it did. With those, whatever runs in the step that holds it can:

- replace or delete any Worker in the account, and read their settings;
- read and change any D1 database in the account;
- put a Worker in front of **any address of `nucleate.app`**, the live link hub at `nucleate.app` and `link-dk.nucleate.app` among them. Wrangler, run where nobody can answer a question, takes over an address that already has a record without asking. A wrong build with the right token could therefore take the link hub's address away from the link hub.

Today the account holds the preview with its demo data, the gallery, and the link hub's DNS records. The token cannot touch R2 or KV, cannot change DNS records directly, and cannot reach the account's billing or members. The session's own token is wider (it also has Pages, R2 and KV) and is held by the session's proxy, never by the repository or by GitHub; it has the same reach over addresses.

The product owner accepted this for Epic 1 on 20 November 2026 (answer A12): the token stays as it is, and production gets an account of its own before real members exist (question Q33).

**What stands between a branch and a deploy.**

1. *Who can make the workflow run.* A push to a branch named `epic/…` in this repository, or a start by hand, both of which need write access to the repository. The owner has it, and so do the build sessions, which push `epic/*`, `story/*` and `chore/*` branches. No pull request starts it, so code from a fork never runs with the secret, and no workflow in the repository uses `pull_request_target` or `workflow_run`; a test holds that (`scripts/workflows.test.mjs`, which holds all three workflow files).
2. *Which branch gets the secret.* On GitHub Pro the secret lives in the environment `preview`, which GitHub opens only to branches that match `epic/*`. A workflow on a story branch that names the environment is refused by GitHub before any step runs. On GitHub Free the secret is the repository's, and any workflow file on any branch can read it: there, only the workflow's own rule holds (the job that reads the secret starts for an epic branch only), and a different workflow file would not be bound by it.
3. *Which step gets it.* GitHub's own token can only read the code. Every action is pinned to a full commit. Nothing is installed from a cache. The install and the build are steps of their own that are never given the secret: a build runs the code of every package the app is made with, and a process can read what its parent was given. The secret is given to one step, the last, which is started as `node scripts/deploy-preview.mjs`. That command builds nothing. It starts Wrangler through pnpm (`pnpm exec wrangler`, in `scripts/lib/wrangler.mjs`), so three programs hold the token in that step: Node, which runs the command, pnpm, and Wrangler. And the step is not alone on its machine: the install and the build ran there before it, and their code shares the machine with the token.
4. *What that step does with it.* The deploy command is the one door, and it refuses a build that is not the preview's own (`refusalToDeployToPreview` in `scripts/lib/builds.mjs`, with a test for each case): built for the preview, named as the preview's Worker, in the project's account, answering at `dk.nucleate.app` and no other address, with the address Cloudflare can give each version switched off (`preview_urls` is `false`), bound to the preview's one directory by its id and to chapter stores of its own Worker, exporting that one store with storage of its own and nothing else (an entry of `exports` can hand a store's storage to another Worker of the account, or take another's over), and saying nothing that a build for the preview is not known to say, so that a bucket, a queue, another Worker or a kind of binding nobody thought of is refused and not passed over. This refusal is what stands between the token and the link hub's address.

**What does not stand in the way.** Code on an epic branch is written by build sessions, and a session that can push to an epic branch can also change the workflow file or the deploy command there. GitHub offers no required reviewer for an environment of a private repository on Free or Pro. So anything that reaches an epic branch can use the token for whatever the token allows; the refusal above guards against a slip, not against a branch that sets out to do harm. And the steps of one job share a machine: what an earlier step installs is what the last step runs, so a package that set out to do harm, at install or while the app is built, could change Wrangler, pnpm or the deploy command itself, or leave a process running that reads the token when the last step is given it. What stands against that is the lockfile, an install that refuses anything the lockfile does not name, and no cache. A build in a job of its own, handed to the deploy as a finished build, would take build code off the token's machine; that is not done yet. The limits that hold whatever happens are the token's own: its permissions, its one account, its end date, and that it can be revoked alone. This is acceptable while the account holds demo data only. It stops being acceptable when production lives in the same account: question Q33.

**The gallery's function.** The evidence gallery's one function (`apps/gallery/_worker.js`) is deployed by `pnpm evidence:publish` from whatever checkout publishes videos, with the session's token, whenever the file differs from what is deployed. So it can be on the internet before a review has read it, as its first version and the fix of 20 November 2026 were. It reads one bucket of demo recordings, writes nothing and knows no secret, and a deployment's name is a mark of the file's contents, so anyone can tell which function is answering. From the next story on, publish from a checkout whose function is the reviewed one: the command then deploys nothing.

**A leak.** Revoke the token in Cloudflare (Manage account, Account API tokens), make a new one, and replace the secret. Nothing else depends on it.

## 7. For the product owner

Things only people can settle, none of which block the build:

1. **Who is responsible for the data.** A Danish chapter that is not a registered body probably cannot be the data controller by itself. Ask HQ which legal body stands behind the app before real members sign in, and whether a short privacy notice and a data processing agreement with Cloudflare and the email provider are needed.
2. **The Nucleate name, logo and typeface.** HQ should confirm the app may carry them, and whether the Roobert licence covers a web app.
3. **Members under 18.** The app assumes adult volunteers. If a chapter has younger members, say so before it is invited.
4. **The Claude Team plan.** An owner of the organisation's Claude plan has to add the connector once it exists.
