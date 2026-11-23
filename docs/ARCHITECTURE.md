# Architecture

This is the starting architecture. It was chosen before any code existed, so the first job in Epic 1 is to prove its risky parts (section 10). If a part does not hold, propose the change in `DECISIONS.md` and ask the product owner before building on something else.

Library and platform details move fast. Before using any API named here, look it up with Context7 or the vendor's documentation. Do not write platform code from memory.

## 1. The shape

Everything runs on Cloudflare. There is no other backend, no container and nothing to install but Node and pnpm.

```
Browser (installable web app: React, TypeScript, Vite)
   │  same origin: pages, API, websocket, connector
   ▼
One Worker  "nucleate-app"
   ├─ serves the built web app as static assets
   ├─ /api/*        HTTP API (Hono, zod-validated, typed client)
   ├─ /ws           one websocket per signed-in browser tab
   ├─ /mcp, /oauth  the Claude connector (MCP server with OAuth)
   │
   ├─ Directory database (D1)        who can sign in, which chapters they belong to,
   │                                 and what the connector's OAuth library keeps
   └─ Chapter store (Durable Object) ONE PER CHAPTER, with its own SQLite database:
                                     members, teams, tasks, feed, playbooks, events, sessions,
                                     XP, growth, partners, settings, audit history
                                     + live updates to that chapter's open tabs
                                     + its own alarms for nudges, digests and the weekly reset
```

Supporting pieces: R2 for exports (a member's photo is kept in their chapter's store: section 5), an email adapter for sign-in links and digests, and a separate Pages project, `nucleate-app-evidence`, that hosts the evidence gallery: plain pages and videos of demo data, built by `pnpm evidence:publish` (`scripts/lib/gallery.mjs`).

## 2. Why this shape

- **Each chapter only for itself (NF1).** A chapter's data lives in that chapter's own Durable Object and its own SQLite file. Code running for chapter A holds no handle to chapter B's storage. Isolation is the structure, and tests prove it instead of creating it.
- **Correct under concurrency.** A Durable Object handles one request at a time. "Two people claim at the same moment", the last-lead rule and the waiting list need no locking tricks.
- **Live by default.** The same object that stores a chapter's data holds its websockets, so the board, the feed and "working now" update without a second system.
- **One command, no Docker.** The web app, the Worker, the database, the objects and the storage all run locally in one process on one address, under Vite with Cloudflare's Vite plugin. Agents and people get the same environment, and CI is the same again.
- **One origin.** Pages, API, websocket and connector share a domain. Cookies are first-party, there is no cross-origin configuration and one deploy ships everything.
- **Cheap and small.** A chapter is 15 to 150 people. This fits the free or lowest paid tier and has almost no moving parts to maintain when volunteers rotate.

The alternative that was considered, one shared database with a chapter column on every table, is the fallback if the spike in Epic 1 fails. It is more familiar and weaker on isolation.

## 3. Repository layout

```
apps/web/            the React app (routes, components, tokens, text catalogue, service worker).
                     Shared components are in src/ui/, the tokens in src/styles.css, the words in src/text.ts
apps/worker/         the Worker: api/, auth/, chapter/ (the Durable Object), connector/, demo/, directory/, adapters/
packages/shared/     types, zod schemas, the permissions module, XP rules, date helpers. No platform code
e2e/                 Playwright specs, one per story, plus helpers and the smoke test
scripts/             board.mjs, doctor, seed, chapter:create, evidence gallery, checks
docs/                everything in docs/INDEX.md
brand/nucleate/      logo and, when licensed, font files. Never edited by agents
```

One package manager (pnpm workspaces), one TypeScript configuration family, one lint and format setup.

## 4. A request, end to end

1. The browser calls `/api/c/<chapter>/tasks/<id>/claim` with its session cookie.
2. **Auth middleware** (`signedIn` in `apps/worker/src/auth/session.ts`) reads the session from the directory and finds the user. No session: 401.
3. **Chapter middleware** (`inChapter` in `apps/worker/src/api/api.ts`) looks for `<chapter>` among the chapters this user is a member of, and nowhere else. Not a member: 404, the same as a chapter that does not exist.
4. The handler gets that chapter's object and calls a typed method on it, passing the actor (user id). It never builds an object id from anything but the checked chapter.
5. **Inside the chapter object**, the actor is resolved to a member and a role. The one permissions function decides. The change and its audit entry are written in one transaction.
6. The object broadcasts a small event ("task 42 changed") to that chapter's websockets. Browsers refetch what they show.

Rules that follow:

- Every route under `/api/c/:chapter` goes through the chapter middleware. `pnpm check:isolation` fails the build if one does not (story 2.9). The first such route is `GET /api/c/:chapter/me`, which tells a signed-in person who they are in one chapter. `GET /api/c/:chapter/contents` tells a member what their chapter holds of playbooks, onboarding steps and tasks, until those have routes of their own (story 2.2; Epics 3 and 5 replace it). A chapter's invitations are four routes for its leads (story 2.3, `apps/worker/src/api/invitations.ts`): `GET` and `POST /api/c/:chapter/invitations`, `POST …/invitations/:id/resend` and `DELETE …/invitations/:id`. Who may is the store's answer, by the one permissions function, and anybody else gets 403; an invitation's id from the address reaches the directory only after the store has answered for it, and always with the chapter's own id beside it. They answer in the local app only, where an invitation can be sent (question Q49). A member's profile is five routes (story 2.4, `apps/worker/src/api/profiles.ts`): `GET` and `PUT /api/c/:chapter/me` read and save the signed-in member's own, `PUT` and `DELETE …/me/photo` change their photo, and any member of the chapter reads another's at `GET …/people/:id` and a photo at `GET …/photos/:id` (Worker tests in `apps/worker/src/api/profiles.test.ts`). `/me` names nobody but the signed-in person, so nobody can change another's profile; the store answers the two readings for its own members alone, and a Beta member asking at Alpha's address is refused by the membership check before any store is reached. A chapter's people are two routes (story 2.5, `apps/worker/src/api/people.ts`): any member lists them at `GET /api/c/:chapter/people`, made as `GET …/people/:id` makes one person, and a lead changes one at `PATCH …/people/:id`, a new role or where the membership stands (`active`, `paused`, `removed`), one at a time. The store decides, by the one permissions function and the last-lead rule, in one transaction; then the directory's membership row goes or comes back, and a pause or a removal ends the member's approvals of the connector there. So a paused or removed member is refused by the one membership check at every route of the chapter and at `/mcp` from their next request; their session stays, for any other chapter of theirs. The store refuses them as well, whatever the directory still says: every method of the store, an invitation they open (`join`), the demo roster, and the answer on the consent screen, which asks the store before it approves. `GET /api/session` lists a person's chapters from the directory alone, and `DELETE /api/session` signs out. Worker tests walk them signed out, signed in, signed out again, expired and across chapters (`apps/worker/src/api/api.test.ts`).
- A handler never talks to two chapters. There is no code path that takes two chapter ids. The demo reset, below, is the one exception.
- The connector's tools go the same way as the web app: the chapter is looked for among the member's own with the one membership check (`chaptersOf` in `apps/worker/src/directory/memberships.ts`, which `inChapter` is made of), and then the same object method is called. There is no second way in. `who_am_i` is the first (section 8).

**The one exception: the demo routes.** Demo data has to be loaded and read back before anyone can sign in, so three routes in `apps/worker/src/demo/demo.ts` touch chapter data without a membership check. The two that read, and every store the reset writes to, are the demo chapters' and no other's (story 2.2): a chapter that is not demo data is not listed or read by them, and its store is never reached.

- `POST /api/demo/reset` loads Alpha and Beta again, in the directory and in their two stores. What else it does depends on where it runs. In the local app, whose tests share one directory, it replaces the demo chapters, their people and the invitations into them, and leaves every other chapter with its people, invitations and sessions; a person who is not a demo person keeps their row in the directory and their session, also when the demo chapter they had joined is loaded again without them. Anywhere else, which is the preview, it first empties the directory of every chapter, person, invitation, session and sign-in link, and with `?connector=forget` of every record of the connector: the preview holds the demo chapters only because its reset makes it so, not because no route there could make another. It is the only code that walks over chapters: it writes to each demo chapter's store, one after the other, through `loadDemo`, the one method that swaps a chapter's people. It refuses anywhere but in the local app and the preview, and it swaps only a store that is a demo chapter's by its own mark (it holds nothing yet, or a demo person, or the demo playbook), with whatever a lead there has added since; any other store is a chapter that somebody started, and is refused. Demo people keep their ids and their sessions through it, and each store is swapped in one step, so a test that is signed in while another resets the data notices nothing. Asked with `?connector=forget`, it also ends everything the Claude connector kept; a deploy asks so when it hands the door a new code (below).
- `GET /api/demo/chapters` lists the demo chapters from the directory alone. It reaches no chapter's store.
- `GET /api/demo/chapters/:slug/roster` reads the people of the one demo chapter it names, and reaches only that chapter's store. Any other chapter has no roster here: 404.

Three more demo routes touch no chapter data. `POST /api/demo/session/:person` is the demo door: it signs the caller's browser in as a demo person, such as `alpha.lead`, with no password and no email. It opens for the people of the demo data only, and it ends in `startSession`, the same session an email link will start. `GET /api/demo/people` names those people from the demo data file itself, for the demo page (`/demo`), where a visitor chooses who to be. It asks no store. `POST /api/demo/code` takes the door's code, which the preview asks each device for once (below). Two more answer in the local app alone, to the holder of the seed token, and read or change the directory only (story 2.1): `GET /api/demo/outbox` shows the emails the outbox holds for one address, which is how a test reads a sign-in link or an invitation, and `POST /api/demo/minutes-pass` makes one person's sign-in links and the invitations to their address older, so that a browser test of a link's fifteen minutes or an invitation's fourteen days does not move the clock that the tests beside it share.

The conditions, since story 1.5 (settled question Q26):

- **Where the code is.** The module is in a build only where the build switch of section 11 is on: the local app and the preview. `pnpm check` proves that a build for no named environment has no demo module.
- **Where it answers.** Each route names the environments it answers in, and `ENVIRONMENT` must be one of them: `local` and `preview` for the reset, the door, its code and the people, `local` alone for the two routes that read. Anywhere else, and where no environment is named, a route answers 404, as if it did not exist. So the preview has nothing that lists what it holds.
- **Who may ask.** The reset and the two routes that read ask for the seed token: 401 without it, and 404 where the token set is shorter than 32 characters, because nothing limits guesses. Locally `pnpm app:setup` makes one. For the preview, each deploy (`pnpm deploy:preview`) makes a new one, 32 random bytes, hands it to Cloudflare as a secret with the build, resets the demo data with it and keeps it nowhere: nobody holds the preview's token after a deploy, and nothing but the next deploy resets the preview. A reset of the preview ends every session there, so nobody who went in through the demo door is still signed in after a deploy. In the local app a demo person stays signed in through a reset, because the tests share one app.
- **The door asks for a code, once on each device, everywhere but in the local app** (answer A18, questions Q44 and Q45; decision S24). Behind it is the demo data alone, but from Epic 2 on a signed-in person can write, and what a stranger wrote as a demo person could reach the Claude of whoever connected as that person. So on the preview the door and the list of people answer 401 until the browser has typed the door's code (`apps/worker/src/demo/door-code.ts`). In the local app nothing is asked, which is how the tests go in.
  - *Where the code is.* In one place: the preview Worker's plain variable `DEMO_CODE`, which the product owner reads in the Cloudflare dashboard. A secret cannot be read back there; a plain variable can. It is in no file of the repository or of a build, and the deploy refuses a configuration that names it. Each deploy reads the Worker's settings from Cloudflare's API and hands the same code back on Wrangler's command line (`--var`, which Wrangler prints as hidden; `pnpm check` tries those very words in a dry run). So the code outlives a deploy. A new one is made where the Worker has none, where what it has is not a code a deploy makes, and where its settings cannot be read: twelve random symbols in three groups, 60 bits (`scripts/lib/demo-code.mjs`). The door is never left open.
  - *The form is the lock* (question Q44). A code is twelve of thirty-two digits and small letters in three groups of four, written once in `packages/shared/src/door-code.ts`, which the deploy and the door both read. The door takes no code of another form: whatever else stands in the variable opens nothing, and the next deploy replaces it and says so. Only the form is checked. A text of the form that somebody typed into the dashboard, such as twelve zeros, opens the door and is kept by every deploy, and is as weak as it was made: sixty random bits are what a deploy makes, not what the form proves. Nothing limits tries. A code of this form is not found by trying, a wrong try costs a comparison and no write to the directory, and nobody can keep anybody else out.
  - *The check.* `POST /api/demo/code` answers a request from the app's own page only (403 otherwise). It compares hashes of what was typed and of the code, with the runtime's constant-time comparison, so neither where they differ nor how long either is can be timed. A wrong code is answered exactly as none is: 401, with nothing else.
  - *The proof.* The right code is answered with 32 random bytes in the cookie `__Host-demo-door` (`HttpOnly`, `Secure`, `SameSite=Strict`, a year). The directory keeps a hash of the proof and the code together (the table `demo_devices`), never the proof or the code. So a proof is as hard to guess as a session and is not made from the code. The reset of the demo data leaves the table alone: a device that typed the code stays open through every deploy, and still presses a name again after each, because a reset ends the sessions. The demo page keeps one mark of its own in the browser, that it last showed the people (`localStorage`, `demo-door`): it says nothing of the code, and only chooses which room the page draws while it waits. A new code ends every proof at once; the rows of the code before cannot be told from the others, since nothing of a code is stored by itself, and go when they are a year old.
  - *A new code forgets the connector.* Whoever knew the code before could have connected an app as a demo person. So a deploy that hands over a new code asks the reset to end what the connector kept, and the reset is the first thing the new version does: nothing approved while the version before still answered outlives it.
  - *The deploy looks behind the door* (question Q45). No test and no recording has the code, so none can show what is behind the door on the preview. The deploy command holds the code while it runs. After the reset it asks first as a stranger does and must be told nobody's name, then types the code, as the preview's own page would, and the deploy fails unless the preview offers the ten demo people and nobody else, signs `alpha.lead` in as a lead of Alpha, and answers 404 for a name that is not in the demo data (`scripts/lib/door-proof.mjs`, tried against a stand-in). The version before may answer for some seconds after a deploy, so its first two requests are made again, six times at most. It signs out again, prints no code, and leaves one line on its job on GitHub, which story 1.5's first criterion reads: from the newest run of an epic branch that reached the deploy step, and from no other (`stepOnGitHub` in `scripts/lib/outside.mjs`). The reset, the look and the line are one function, `resetAndLook`, tried against a stand-in for the preview. What stays of it is one row of `demo_devices` for each deploy: a hash of a proof that was in the command's memory alone.
  - *Its own page only.* The door and the code answer only a request that a page of the app itself made (the `Origin` the browser sends must be the app's own: 403 otherwise), so no other site can sign a visitor in or try codes through a visitor's browser.

Worker tests prove each of these (`apps/worker/src/demo/demo.test.ts`, and `door-code.test.ts` beside it for the code), and that a roster request reaches one store. Nothing else may follow this pattern: a new route that needs it is a question first.

**Starting a chapter and joining one (story 2.2, question Q51).** A chapter that does not exist yet has no member to check, and neither has a person who is about to become one. So two routes write to a store without a membership check, and with the demo routes above they are every way to a store without the membership check: story 2.9's isolation check holds this list whole.

- `POST /api/invitation`, which opens an invitation (`openInvitation` in `apps/worker/src/auth/invitation.ts`; section 6). What bounds it: the chapter comes from the invitation's own row in the directory, found by the token's hash, and never from the request; the invitation's end is checked before any store is reached; `join` is the one method it calls, with the directory's own id for the person, the invitation's email and the id the row names the store's invitation by; and the store makes nobody a member without its own invitation of that id for that email, so a cancelled invitation lets nobody in whatever link is still out. A Worker test spies that it reaches the invited chapter's store and no other.
- `POST /api/operator/chapters` (`apps/worker/src/operator/operator.ts`), which `pnpm chapter:create` asks. The rest of this list is about it.

- **What it runs as.** Nobody. The command holds the operator's token, a secret of the machine like the seed token (`OPERATOR_TOKEN`, made by `pnpm app:setup`, in no committed file, never printed and never logged), and the route takes that and nothing else: no cookie, no session. 401 without it, 404 where the token is shorter than 32 characters. It is the second exception to the own-page rule of section 6, and the reverse of it: a command is not a page, so a request that names any `Origin`, the app's own included, is refused with 403. The token opens this route and no other: a Worker test asks every other route with it and gets what nobody gets.
- **What it can reach.** The handler makes the chapter's id itself, at random, and never takes one from the request. It calls the store's `start`, which refuses a store that holds anything, and it reads no store. So it writes to a chapter once, as the chapter is made, and to no chapter that exists. Its answer holds nothing: no id, no link, no token, no cookie.
- **Nothing half-made.** The store is written first. Then one batch in the directory makes the chapter exist: its row, the invitation, and the email, which is the one thing that could not be taken back. If the batch fails, as it does when the short name is another chapter's, the store is taken back and the answer says `taken`: the short name's unique index is what refuses, not a read before the write. `abandon` takes back only the start it is handed, and only while that start's invitation is all anybody has added, so nobody can empty a chapter that is waiting for its lead. A name, a short name or an email that cannot be used is refused before any store is named (`newChapterSchema`). So are the demo chapters' short names and a demo person's email as the lead, wherever the demo data can be loaded: a reset writes those names, and the demo door would open into a chapter a demo person led.
- **Who can open the chapter afterwards.** Whoever opens the invitation, which is the only way in and is sent to the lead's email. The operator is no member, and the operator's token opens nothing of the chapter. In the local app the outbox stands in for the lead's mailbox, and whoever is at the keyboard can read it with the seed token: that the person who ran the command never sees the invitation is true of a real email only (question Q50).
- **Where it answers.** In the local app only, because an invitation is a row of the outbox (question Q49). For a deployed environment later: the route is named there in `servedIn` once a provider sends email, a person sets the Worker's secret `OPERATOR_TOKEN`, and runs the same command with that address and token given to it. None of that is built.

## 5. Data

### Directory (D1)

Only what is needed to sign someone in and route them. No chapter content.

| Table | Holds |
| --- | --- |
| `users` | id, email, created at |
| `login_tokens` | hashed one-time sign-in tokens with expiry |
| `sessions` | hashed session ids, user, expiry (thirty days after the last use), created at |
| `chapters` | id, short name (slug), display name, status, created at |
| `memberships` | user, chapter: one row while the person can open the chapter. A member a lead pauses or removes loses it, and gets it back when resumed or invited again; where the membership stands is the chapter's store's to keep (story 2.5) |
| `invitations` | email, chapter, hashed token, expiry, and the id the invitation has in its chapter's store, one row for each. The role lives in the chapter |
| `operators` | Not built. Who may start a chapter is the holder of the operator's token (section 4), who is no user and gets no membership from it (question Q51) |
| `releases` | version, notes, published at (for What's new) |
| `connector_records` | what the connector's OAuth library keeps, under keys of its own: registered clients, approvals, hashes of tokens and codes, open consent screens, each with the moment it ends; and, beside each open consent screen, whom it was opened for, which the app writes itself (section 8) |
| `demo_devices` | the browsers that typed the demo door's code, each as a hash of its proof and the code together, with the moment it was typed. Rows on the preview only: no other environment has a door that asks |
| `outbox` | the emails of the local app, where none leaves the machine and a test reads them: the address and the link it carries, whole, a sign-in link's or an invitation's. It has rows in the local app only, because a row is a link that works. Rows older than fifteen minutes go when the next link is asked for |

### Chapter store (SQLite inside each chapter's object)

Grouped by area. Every table has `id`, `created_at` and, where edits happen, `updated_at`. Ids are random, never sequences that leak counts.

| Area | Tables |
| --- | --- |
| People | `members` (user id, name, photo, line, studies or work, skills, time zone, role, status, visibility choices), `teams`, `team_members`, `join_requests` |
| Settings | `settings` (name, time zone, week start, accent, leaderboard mode, XP values, limits), `audit_log` |
| Tasks | `tasks` (title, why, done looks like, team, size, due, state, holder, reviewer, playbook, event), `task_events`, `submissions`, `comments`, `templates`, `links` |
| Feed | `feed_items`, `cheers`, `feed_comments` |
| Notifications | `notifications`, `notification_prefs`, `outbox` (emails and Slack posts waiting to be sent) |
| Playbooks | `playbooks`, `playbook_versions`, `suggestions`, `onboarding_steps`, `onboarding_progress` |
| Events | `events`, `proposals`, `signups`, `crew_roles`, `budget_lines`, `wrapups` |
| Focus | `sessions`, `weekly_goals` |
| XP | `xp_ledger` (append-only), `seasons`, `milestones`, `perks`, `perk_requests` |
| Growth | `record_lines`, `goals`, `one_on_ones`, `one_on_one_notes`, `opportunities`, `saved_opportunities` |
| Leading | `feedback`, `partners`, `partner_contacts`, `partner_touches` |
| Connector | `connector_grants` (which member connected Claude, when, last used), for what a chapter shows of it: Epic 11. Whether a connection stands is asked of the directory (section 8) |

Built so far: `members`; `invitations`, which holds who is invited and has not joined yet, with the role they are invited to; and `playbooks`, `onboarding_steps` and `tasks` as far as a chapter's starting content needs them (story 2.2, `apps/worker/src/chapter/starting-content.ts`): a title each, a playbook's text, a step's place, and a task's mark as an example. The store's methods for them: `start` writes the starting content and invites the first lead, once; `join` makes an invited person a member with the role they were invited to, once for each invitation, named by its id; `abandon` takes back the start it is handed, while nobody has joined. For a lead, and for nobody else (story 2.3): `invite` writes a list of people, each with a role, all of them or nobody, and names every address it refuses (a member already, invited already, or barred by the caller); `invitationsFor` lists who is invited and has not joined, newest first; `cancelInvitations` removes invitations and names those it removed. For a member, about themselves (story 2.4): `profileOf`, `saveProfile`, `keepPhoto` and `removePhoto`; and for any member of the chapter, `personFor` and `photoFor`, and `peopleFor` (story 2.5), both made by one projection of a member as others see them (`seen` in `apps/worker/src/chapter/members.ts`). For a lead (story 2.5): `changeMember`. A member's `status` is `active`, `paused` or `removed`; every method answers a paused or removed member as nobody. Removing keeps the member's row, id and name, so that what they did stays under their name, and forgets the rest of their profile and their photo; invited again, they come back under the same row. No lead can delete a row of a member, so a demo chapter's people stay its mark for the reset.

**Where a profile lives (story 2.4).** A profile is a membership's, not a person's: it is in the `members` row of each chapter's store, and the directory holds nothing of it. A person in two chapters says who they are in each, and what Beta is told is never what they said to Alpha. That is rule 1 as the structure: a profile in the directory would be the one piece of chapter-facing data that every chapter's code could read, and "who may see it" would become a check instead of the shape. What it costs: somebody in two chapters fills in two profiles. Who sees what: the member sees all of it; the other members of that chapter see the name, the photo, the line, both lists of skills and, until question Q54 is answered, what they study or work on, and the email only if its owner chose to show it (`showEmail`, false until they do); nobody else sees anything, and a member who has not said their name yet is not shown at all, so that nobody is ever named by their address. The email is the one the person was invited by, kept with the membership when they join. A name is empty until the member says it; until then the web app asks for it before any screen of that chapter (`ChapterScreen` in `apps/web/src/home-screen.tsx`), and shows the person their own email there, and nothing of it to anybody else. A person's page answers "There is nobody here" alike for nobody, for a member with no name yet and for a chapter not theirs. While `/me` is asked, every screen of a chapter shows the logo and an empty card, as the way in does, because it is not known yet whether the name step follows. Skills are two short lists, at most 20 phrases of at most 40 letters each, for leads to match tasks to in Epic 3 (`packages/shared/src/profile.ts`). The time zone is the member's own setting: a save may leave it null, and it stays null until they choose one, kept by the platform's own name for it (`Europe/Copenhagen`, whatever its capitals were). The web app shows the device's zone until then, and does not save it.

**A photo** is a JPEG of 256 by 256 pixels that the browser draws anew from the person's file before it is sent (`apps/web/src/profile/photo.ts`), so nothing of the file, its place and camera least of all, goes with it; until the server has it, the page shows it from a `data:` address, which the pages' policy allows, and the server takes nothing larger than 100 kB and nothing that does not begin as a JPEG does. It is kept in the chapter's store, in a table of its own (`photos`, one per member), and served only to the chapter's members, at an address named by the photo's own random id, which is new with each photo. Not R2, which section 1 names for photos: the project has no bucket for the app yet, the preview's deploy refuses a binding it does not know (section 11), and a photo this small costs a chapter of 150 people about 3 MB. When exports need R2, photos can move there behind the same two routes.

A chapter's short name has one form, in `packages/shared/src/chapter.ts`: 2 to 32 small letters, digits and hyphens, starting with a letter, and never a word the app keeps for its own addresses. Every answer that names a chapter is read by that form.

Schema and migrations are written with Drizzle. Each chapter object runs pending migrations when it wakes, before serving anything. Migrations only add; a destructive change is a two-step release and needs the product owner.

Three limits of the platform shape the code. A query takes at most 100 parameters, so large inserts are chunked. Transactions inside a chapter object are synchronous: no waiting inside one. Anything that must survive the object going to sleep, such as who is working now, is stored, never held in memory.

Chapter stores, the directory and file storage are created in the EU in preview and production. Local development has no such setting, so the code asks for it only there. It covers stored data, not where a request is processed.

### State machines

Write these as explicit tables of allowed moves in `packages/shared`, with a test per move.

- **Task:** draft → open → in progress → in review → done. In review → in progress (changes asked). In progress → open (given back, or released after going quiet). Any → archived by a lead.
- **Proposal:** proposed → approved | declined | question asked. Approved creates a draft event.
- **Event:** draft → published → done (wrap-up) | cancelled.
- **Partner:** lead → contacted → in conversation → proposal → committed | lost.

### Permissions

One function, `can`, in `packages/shared` (`permissions.ts`), written as a table and tested as a table: every role against every action, plus the "only the owner" and "only the two people" cases when the first action needs a subject. Today it is `can(actor, action)` with two actions, both a lead's: `invite`, which is sending invitations, seeing who is invited, sending one again and cancelling one; and `manage-members`, which is changing a member's role, pausing or resuming their membership and removing them (story 2.5). The rule that a chapter keeps an active lead is the store's, in the transaction that makes the change (`leavesNoLead`), because it depends on every member at that moment, not on the actor's role. Every object method that a role decides calls it. No handler or component decides a permission on its own; the web app calls the same function only to hide what would be refused.

## 6. Sign-in

Email link only, invite only.

- Asking for a link always answers the same way, whether or not the email is invited.
- Tokens are random, stored hashed, single use, valid 15 minutes. The one place that holds a link whole, token and all, is the outbox of the local app.
- The session is a random id in a cookie that is `HttpOnly`, `Secure`, `SameSite=Lax`, stored hashed, valid 30 days and renewed on use (written at most once a day). The cookie is named `__Host-session`: a browser keeps such a cookie for the exact host only, so the preview, a subdomain of production, cannot hand production a session. Signing out deletes the session, and one that has run out is deleted when it is next shown. A cookie that is not 64 hex digits cannot be a session: it is refused and cleared without the directory being asked. The session reads the time from the server's one clock (`apps/worker/src/clock.ts`).
- Asking for links, accepting invitations and the connector's endpoints are rate-limited. Not built yet (question Q48): until there is a limiter, and a provider that sends, the two sign-in routes answer in the local app only (question Q49), and the connector nowhere but in the local app and the preview.
- In the local app, sent emails go to an outbox the tests can read. No email leaves the machine. The preview has no outbox and sends nothing: sign-in by link does not answer there, and the demo door of section 4 is the way in.

Built so far: the session (story 1.3, `apps/worker/src/auth/session.ts`) and the email link (story 2.1, `apps/worker/src/auth/sign-in.ts`). `startSession` is the one way to be signed in: a link and the demo door of section 4 both end there, and it ends the session the browser had and forgets those that ran out. `POST /api/sign-in/links` takes an email and answers 204 before the directory is asked whose it is, so neither its words nor its time say who is invited; an email has an invitation when the directory knows it (question Q47); somebody whose invitation is still unopened comes in by the invitation's own link, which a lead can send again. **An invitation** (stories 2.2 and 2.3, `apps/worker/src/auth/invitation.ts`) is a row of the directory: the hash of a token, the email, the chapter, the id the invitation has in the chapter's store, and the day it ends, fourteen days after it was sent. Its link is `/invitation#<token>`, with a screen and a route of its own, `POST /api/invitation`, so that one that no longer works has words of its own. Opening one makes the person a member of that chapter, in the role the chapter's store kept for them; each step can be made again, and the invitation is deleted with the membership written, in one last step, so it works once. It signs in only somebody the directory did not know until then, for whom a session opens the chapter that invited and nothing else; somebody it knew becomes a member and signs in the usual way, and the way in then leads to the chapter that invited (question Q52). One that was opened, ran out, was cancelled or never existed is answered alike, with 404. The first is sent to a chapter's first lead (section 4); a lead sends the others (story 2.3): sending one again writes a new row in the old one's place, with a new token and fourteen days from then, so the link before it opens nothing; cancelling removes the store's invitation first, and then the row. A sign-in link is `/sign-in#<token>`: the token is in the fragment, which a browser sends to no server, and the page hands it to `POST /api/sign-in`, which deletes it as it reads it. A link that was opened before, has run out or was never made is answered alike, with 404. The two routes answer in the local app only and write nothing anywhere else. The web app is told when it is built whether they answer where it will run (`__SIGN_IN_LINKS__` in `apps/web/vite.config.ts`, from the same word that makes the Worker `local`): where they do not, the sign-in screen says that sign-in links are not switched on, and offers no form. `pnpm check` holds that of the build for the preview. Every request to the API that is not a GET or a HEAD is taken from the app's own page only (`fromOwnPage`, mounted once in `apps/worker/src/index.ts`; the demo routes say for themselves who may ask), and a failure is logged with its route and its statement, never with a value (`apps/worker/src/report.ts`).

This flow is small enough to own. Write it with care and test every branch. Do not add an auth framework for it unless the Epic 1 spike shows a clear gain.

## 7. The web app

- **React, TypeScript (strict), Vite, Tailwind with the tokens from `docs/DESIGN.md`.**
- **Routing:** `/<chapter>/home`, `/board`, `/task/:id` and so on, with TanStack Router. The chapter is always in the address. Each screen loads only its own code.
- **Server state:** TanStack Query. Websocket events invalidate the right queries. Mutations are optimistic and roll back with a toast on refusal.
- **API client:** typed from the Worker's routes, so a changed route is a type error in the app.
- **Today** there are a handful of addresses (a chapter's home, its invitations page, the member's profile and another member's page, the two where a link from an email leads, the consent screen), so none of the three is installed yet. `apps/web/src/app.tsx` reads the address, and `apps/web/src/api.ts` is the one API client, with the one hook that asks it. The invitations page (story 2.3) shows a change at once and takes it back with a toast on refusal, by hand, for its one list; story 2.7, which builds the ways from screen to screen, is where the router is due. An answer is checked against the schema in `packages/shared` that its route is typed by. The router, TanStack Query and a client typed from the routes come with the first story that has screens to move between and data to keep fresh, and replace these two files.
- **Forms:** the same zod schemas as the API.
- **Text:** every string of the product in one catalogue, `apps/web/src/text.ts`. The components page is not part of the product and keeps its sample words beside it. Dates and times through one helper that knows the person's time zone: `packages/shared/src/dates.ts`, which asks the platform for the time zones it knows (`Intl`) and holds no list of its own.
- **Installable and offline:** a manifest and a service worker that caches the shell and the person's last-read tasks and playbooks. Writes made offline queue and replay, or fail loudly.
- **States:** every data view has a skeleton, an empty state and an error state from the first commit of that view.

## 8. The Claude connector

Built in story 1.6 as a spike with one tool; Epic 11 builds the rest on it. What was found is in `docs/spikes/na-18-connector.md`.

- **One Worker, one address.** A remote MCP server at `/mcp`, with OAuth so that each member approves access with their own nucleate.app sign-in. A person gives Claude the app's address with `/mcp` and nothing else. The address must not change once members have added it.
- **Two libraries, each used for one thing.** The MCP server is the protocol's own SDK (`@modelcontextprotocol/server`): its stateless handler, `createMcpHandler`, builds a fresh server for each request, so tools call the chapter stores that already exist and nothing is held between requests. It answers both the 2025 handshake and the revision of 28 July 2026. The OAuth endpoints (discovery, registration, tokens, revocation) and the check of every token are Cloudflare's OAuth library (`@cloudflare/workers-oauth-provider`). `apps/worker/src/connector/connector.ts` joins the two.
- **The consent screen is ours.** `/authorize` is a page of the web app (`apps/web/src/connector/consent-screen.tsx`). It asks `/api/c/:chapter/connector`, which is behind the session and the membership check like every chapter route (`apps/worker/src/connector/consent.ts`). It says that an app asks, as whom the person answers, what the app will be able to see and do, and where its access is sent: only what is checked. What the app calls itself is a stranger's words, so the route tells the screen nothing a client says of itself when it registers but the address the browser is sent on to, which no screen draws; `consentSchema` has no place for a name, and the screen is the same whatever the name was (`docs/DESIGN.md`, section 5; answer A17). Registration still refuses a name that is not letters with the marks that belong to them (five in a row at most), digits, plain spaces, the marks `. , - _ ( ) / : & + # @` and an apostrophe between two letters, at most 60 characters, with a letter or a digit among them (`packages/shared/src/app-name.ts`): what is stored stays fit for the day a screen shows verified names (Epic 11). The answer is the member's own act: taken from a page of the app only, with a handle that works once, for ten minutes, in the browser the screen was opened in, and only from the member it was opened for.
- **What the connector says of itself.** Its name, the app's address and the app's icon (`websiteUrl` and `icons` of the protocol's server info, in `apps/worker/src/connector/tools.ts`). Both are at the origin the connector was asked at, never a fixed host: the protocol asks a client to take an icon from its server's own origin, without credentials. The icon is a file of the web app, `/icon.png`, which answers without a sign-in: a PNG, which the protocol requires a client that draws icons to take, where it only recommends SVG (`docs/DESIGN.md`, section 10). Whether a client draws it is the client's choice.
- **Who may be sent access.** Claude's own callback, `https://claude.ai/api/mcp/auth_callback`, exactly, and an app on the member's own device, which is what Claude Code is. Nothing else can register and nothing else is shown a consent screen (decision S22).
- **A token is for one member in one chapter.** It carries both ids, encrypted, and names the `/mcp` it was approved at. For every request the directory is asked whether the approval still stands and whether the member is still in that chapter; then the tool looks the chapter up among the member's own and opens that one store. Nothing a client sends has a say in which chapter it is. That check is what makes "disconnect" and a removal work at once.
- **What the library keeps is in the directory**, not in KV, which the library was written for: in the table `connector_records`, behind the four calls the library makes on its store (`apps/worker/src/connector/records.ts`, decision S20). The directory is stored in the EU and answers with what was last written. Tokens, codes and handles are kept as hashes only; what an approval is for is encrypted with a key that the token alone unwraps; a record names a member and a chapter by id. Nothing of a request, a token or a person is written to a log. No call reads the whole table: a record is found by its key, a listing by the range of keys its prefix spans, and what has ended by an index, and a registration of more than 4096 bytes is refused before the library reads it.
- **Where it answers.** In the local app and the preview, where there is a way to sign in. Anywhere else its addresses answer 404 (`servedIn`), until production is named there with a rate limiter in place.
- **Withdrawing.** `DELETE /api/c/:chapter/connector/approvals` ends every approval the signed-in member gave in that chapter, from the next request on. It is not yet safe against a client that sets out to stay connected (`docs/SECURITY_PRIVACY.md`, section 5): that, and the screen for it, are Epic 11's.
- On Free, Pro and Max plans a member adds it to their own Claude account as a custom connector. On a Team plan only an owner can add it, once for the organisation, and each member then connects.
- Whether Claude asks before a tool runs is the member's own setting in Claude. Tools are marked read-only or not, which sets Claude's default.
- Tools are few and written for a person's intent, not as a mirror of the API. `who_am_i` is the first. To come: `list_my_tasks`, `list_open_tasks`, `get_task`, `find_playbook`, `list_upcoming_events`, `get_my_record`, and with the person's agreement `claim_task`, `comment_on_task`, `submit_task`. Tool names and descriptions decide whether Claude uses them well, so they are reviewed as carefully as interface text.
- The app does not hold anyone's Google, Slack or Gmail access. In Claude, a member already has those connectors next to this one.
- An assistant inside the app is not part of this build. Anthropic does not let other apps offer sign-in with a Claude account, so an in-app assistant would need the chapter's own API key and a budget. The connector gives members the same help in the account they already have.

## 9. Adapters

Everything outside the Worker is behind a small interface with a fake for tests and local runs:

| Adapter | Real | Local and tests |
| --- | --- | --- |
| Email | Resend. Cloudflare's own sending is in beta and needs a paid plan: look again in Epic 12 | An outbox table the tests read |
| Slack | An incoming webhook address per chapter | A recorded list of posts |
| Feedback to maintainers | A GitHub issue through the API | A recorded list |
| Storage | R2 | Local R2 under Wrangler |

No adapter is called from a request directly. Messages go to the chapter's `outbox` and are sent by its alarm, so a slow provider never slows a person down and nothing is lost on failure.

## 10. Prove these first (Epic 1)

Story 1.1 and story 1.6 double as spikes. Record what you find in `docs/spikes/`.

All nine were checked against the vendors' documentation on 19 November 2026 and hold. What that reading changed is in `docs/PLAN.md`, section 3, and in the notes under each item here. The stories still have to prove them in code.

1. A Durable Object with SQLite storage, Drizzle schema and migrations that run on wake. Declare the class with the `exports` setting; `new_sqlite_classes` is the older form.
2. Full-text search inside that storage (needed for playbooks and search). FTS5 is supported; the search table and its triggers are hand-written SQL in a Drizzle custom migration. Fallback: simple matching, which is capped at 50 bytes per pattern.
3. Hibernating websockets from the chapter object, including "working now".
4. Worker and object tests under Cloudflare's Vitest plugin (the renamed Workers test pool). Storage is isolated per test file, not per test, so each test makes its own chapter. Whether hibernating sockets can be tested in the normal run is the first thing to try: the documentation and Cloudflare's own example disagree, and a separate serial run is the documented way out.
5. One `pnpm dev` that runs the web app and the Worker together with hot reload: Vite with Cloudflare's Vite plugin. The environment is chosen when the app is built.
6. A preview environment: how a Worker with Durable Objects gets a stable preview address, and how demo data is reset there.
7. EU data location for the objects and the directory database (jurisdiction or location settings).
8. The connector: MCP over HTTP with OAuth on a Worker, added to Claude as a custom connector by a person. Story 1.6 proved everything up to the person with a real MCP client (`docs/spikes/na-18-connector.md`). The person's own step is the note's last section.
9. Email: which provider, and that links arrive.

If 1, 3 or 4 fails, stop and propose the single-database fallback.

## 11. Environments

| | Where | Data | Who deploys |
| --- | --- | --- | --- |
| Local | A developer's or agent's machine | Demo chapters Alpha and Beta | Anyone, `pnpm dev` |
| Preview | `dk.nucleate.app` and no other address (the Worker `nucleate-app-preview`) | Demo data only, reset on each deploy | GitHub, when an epic branch changes: `.github/workflows/preview.yml` builds, and then runs the deploy command with the token (answer A9). A cloud session cannot upload a Worker's pages |
| Evidence gallery | `nucleate-app-evidence.pages.dev` | Recordings of the demo data, and nothing else | A build session, `pnpm evidence:publish` |
| Production | `nucleate.app` | Real chapters | A person, from a tagged release, never the session |

Production credentials are never present in a build session. A hook refuses production commands in any case.

**What is built for which environment.** The components page (`/components`, story 1.2), the demo page (`/demo`, story 1.5) and the Worker's demo routes (section 4) are for the local app and the preview only (decision S14). It is decided when the web app and the Worker are built, not by the running app: `apps/web/vite.config.ts` sets one build switch, `__LOCAL_OR_PREVIEW__`, from `scripts/lib/build-switches.mjs`, and where the switch is off their code is not in the build at all. (The Worker's package says its modules have no side effects, which is what lets the build drop the demo module with everything only it uses.) The switch is on for `pnpm dev` and for a build whose Cloudflare environment is named `preview`. It is off for everything else, named or not, so production cannot get them because a build forgot to say what it was for.

The Claude connector is in every build, because it is part of the product. It answers where the Worker runs as the local app or the preview (`servedIn` in `apps/worker/src/environment.ts`), and 404 anywhere else: section 8.

**One reading of the environment's name.** Cloudflare's Vite plugin takes the name from `CLOUDFLARE_ENV` in the process, or else from Vite's settings files for the build's mode. `vite.config.ts` reads it once, the same way (`loadEnv`), decides the switch from it and hands it on to the plugin through the process, which wins over any file. So the plugin and the switch cannot take one build for two environments.

**What says which environment the Worker runs in.** `ENVIRONMENT`, and nothing a deploy can carry says `local`. The Worker's configuration (`apps/worker/wrangler.jsonc`) names no environment at its top level, and no real account. The dev server says `local` itself (`vite.config.ts`), and so do the Worker's tests (`apps/worker/vitest.config.ts`). The preview has a section of its own, `env.preview`: the Worker `nucleate-app-preview` at `dk.nucleate.app` and nowhere else, `ENVIRONMENT` `preview`, the directory `nucleate-directory-preview` (D1, created in the EU jurisdiction), and its own chapter stores, which belong to that Worker and are asked for in the EU jurisdiction wherever the app is deployed (`chapterStore`; the local runtime has no jurisdictions and is not asked). There is no production section yet: a person adds it in Epic 12, with its own names.

**A build goes only where it was made for.** Wrangler refuses to deploy a build to an environment other than the one it was built for. It does not refuse a build for no environment: named `--env preview`, it would send the top level. So `pnpm deploy:preview` asks first (`refusalToDeployToPreview` in `scripts/lib/builds.mjs`): the build must be for `preview`, say so in `ENVIRONMENT`, be the preview's Worker in the project's account, answer at the preview's one address, be bound to the preview's one directory by its id and to chapter stores of its own Worker, and say nothing that a build for the preview is not known to say: a bucket, a queue, another Worker or any kind of binding the list does not name is refused. And the top level names an account that does not exist, so a deploy of it by any other slip has nowhere to go.

**The evidence gallery** is not the app and shares nothing with it. It is an R2 bucket, `nucleate-app-evidence`, in the EU jurisdiction, which holds the gallery's pages and videos, and a Pages project of the same name whose one function (`apps/gallery/_worker.js`) answers every request with a file from that bucket: whole, or in the piece a phone asks for. The function reads one bucket and writes nothing. `pnpm evidence:publish` puts objects in the bucket and, when the function has changed, creates a deployment that is that one file; both are plain requests to Cloudflare's API under the account's token (`scripts/lib/cloudflare.mjs`), which is why a cloud session can publish the gallery and cannot deploy the app. The one place that names a bucket for writing is `placeOf` in `scripts/lib/gallery-store.mjs`, and it names the gallery's. `docs/PREVIEW.md` says how both are published and what exists in the account.

**What holds all this.** Unit tests of the switch and of the deploy's refusal, and `pnpm check` (`scripts/check-builds.mjs`). It builds for the preview first, as a control: each mark of the three must be found there, the build must say `preview`, Wrangler must refuse it to another environment (a dry run), and its pages, served as Cloudflare would serve them, must draw in a browser with nothing refused by their content security policy. Then the build for no named environment takes the control's place: none of the marks, no environment named, and the deploy's refusal must refuse it. The control is made first and removed, so the build left behind, and the note that tells a deploy which build to send, are always the real one's. The browser tests open the pages and sign in through the demo door in the local app; story 1.5's also ask the preview itself.
