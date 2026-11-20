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
| Leads misuse what they can see | Leads see chapter numbers, not individual focus time; goals only if shared; 1:1s only their own; every role change, removal, XP correction and setting change is in an audit history the chapter's leads can read |
| A stranger uses the preview, which is on a public address | It holds the demo chapters only, in storage of its own, and every deploy loads them afresh. Its demo door signs a visitor in as a demo person and as nobody else, and answers only a request from the preview's own page. What wipes the data asks for a seed token that is made for one deploy and kept nowhere; nothing on the preview lists what it holds. Search engines are asked to leave it alone. Whether a stranger should be able to go in at all is question Q32 |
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
- **EU location.** Chapter stores and the directory are created with EU data location.
- **Retention.** Sign-in tokens are deleted when used or expired. Sessions after 30 idle days. Notifications after 90 days. A removed member's profile is reduced to a name on past items after 30 days, unless they ask for immediate deletion.
- **Export and deletion.** Any member can download their data and delete their account (story 12.4). A lead can export the chapter.
- **Logs.** No names, emails, message text or tokens in logs or error reports. Ids only.
- **Backups.** Stated in the privacy page: what is backed up, for how long, and that deletion reaches backups when they expire.

## 5. Headers and platform settings

Strict content security policy with no inline script, `frame-ancestors 'none'`, HSTS, `Referrer-Policy: strict-origin-when-cross-origin`, and a permissions policy that turns off what the app does not use. Cookies `HttpOnly`, `Secure`, `SameSite=Lax`. Fonts and scripts served from the app's own origin: no third-party requests from a member's browser.

As built (story 1.5): the headers are one list in `packages/shared/src/headers.ts`. A page's are written into the build as the `_headers` file Cloudflare reads beside the pages; the policy lets a page load its own files and draw a picture carried in the page (`data:`), which is how the logo and the orb's grain arrive, and nothing else. The Worker sets the API's on every answer, a refusal too: no caching, nothing to load, nothing to frame. A build for the local app or the preview adds `X-Robots-Tag: noindex`. HSTS names this host alone, not the domain's other hosts. `pnpm check` opens the built pages in a browser under these headers, and fails on anything the policy refuses.

## 6. For the product owner

Things only people can settle, none of which block the build:

1. **Who is responsible for the data.** A Danish chapter that is not a registered body probably cannot be the data controller by itself. Ask HQ which legal body stands behind the app before real members sign in, and whether a short privacy notice and a data processing agreement with Cloudflare and the email provider are needed.
2. **The Nucleate name, logo and typeface.** HQ should confirm the app may carry them, and whether the Roobert licence covers a web app.
3. **Members under 18.** The app assumes adult volunteers. If a chapter has younger members, say so before it is invited.
4. **The Claude Team plan.** An owner of the organisation's Claude plan has to add the connector once it exists.
