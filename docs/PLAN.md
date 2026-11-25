# Plan for building nucleate.app

Written in Phase 0, on 19 November 2026, by the build session. Nothing is built yet. The only changes so far are the kit itself (commit `58d6f65`, untouched) and this file.

**Note, 24 November 2026.** The preview moved from `dk.nucleate.app` to `demo.nucleate.app` (answer A25 in `docs/handoff/questions.md`; `docs/PREVIEW.md`, section 1). Where this plan names `dk.nucleate.app` as the preview's address, it says what was asked, decided and done from 19 November 2026 on. Real members use `dk.nucleate.app` in the pilot (Epic 12), and `nucleate.app` only later, when the product owner chooses.

Read sections 1 and 8 first. Section 8 is what I need from you.

## 1. Where things stand

**What works**

- The kit is in the repository and pushed. `node scripts/board.mjs check` passes: 72 stories, all New, 30 of 30 must-haves covered. The summary shows twelve epics.
- The five skills are listed in this session.
- The hooks are active. I checked each one: the Bash guard refused a test command, the file guard refused a test read, the settings refuse secret files, and commands are being logged. The briefing hook runs when a session starts, so it has not run yet.
- The session runs on Fable at extra-high effort, as `docs/ORCHESTRATION.md` asks.
- The architecture holds against current documentation. None of the three "stop and propose the fallback" items fails. Details in section 3.

**What is not as the documents say**

| The kit says | What is true | What I do about it |
| --- | --- | --- |
| The build runs on your Mac (decision B7) | You started it as a cloud session. The machine is a temporary Linux computer that is thrown away when the session goes quiet | Section 2. Everything worth keeping is pushed after every stage. Nothing is ever left only on this machine |
| The kit is committed to `main` | The repository was empty. The kit arrived as a zip. It went onto the branch `claude/sleepy-volta-s5ub6h`, and there was no `main` | At your request the session created `main` once, from that branch. You make it the default branch (section 8, step 3) |
| The six subagents are listed | Their files are in place, but this session started before they existed, so it cannot start them. A session that starts from the repository will have them | Epic 1 runs in a fresh session |
| Context7, Playwright and Chrome DevTools are connected | None is connected here, for the same reason. In a fresh session Context7 should connect. The two browser servers will probably not find a browser on this machine as configured | Section 6, point 3 |
| The GitHub CLI is signed in | It is installed but has no sign-in here. This session reaches GitHub through its own GitHub tools | Nothing to fix. Where a skill says `gh pr create`, I use the GitHub tool |
| Preview at `staging.nucleate.app` (decision B8) | You asked for `dk.nucleate.app`. That address is live today and shows your link hub, served by Vercel. The domain was bought through Vercel and its DNS is there | Section 3, item 6, and section 8 |
| Node 20 or newer | Wrangler now needs Node 22.12 or newer, and ESLint 10.15 needs 22.13. This machine has 22.23 | Use Node 22.13 or newer everywhere |
| Stay in plan mode | I could not, because you asked me to install the kit and I had to write this file | I changed only the kit commit and this file |

**The machine**

Present: Node 22.23, pnpm 10.28, git 2.43, Chromium for Playwright (version 1.63), ffmpeg with H.264, 4 processors, 16 GB of memory.

Different from a Mac, and worth knowing:

- Only Chromium is installed. The phone project runs Chromium at phone size, not Safari. Real iPhone behaviour is checked by you, on your phone.
- Arial is not installed. Screenshots and videos here show Liberation Sans, which has the same letter widths. On your devices you will see real Arial, and Roobert once the licence is confirmed.
- Files that git ignores do not survive a session: evidence videos, the three reference images, licensed fonts. Section 2 says how each is handled.

Nothing is missing that a command could fix. If you also want to run the app on your Mac later: Node 22, pnpm 10, `gh auth login`, then `pnpm app:setup`.

**Three things you decided today, which I will record in `DECISIONS.md` when Phase 1 starts**

1. The app is hosted at `dk.nucleate.app` for now, and the link hub at that address may be replaced. The link hub stays reachable at `link-dk.nucleate.app` and `nucleate.app`.
2. The kit's files are the project's files for this and every later session.
3. A cloud environment called `nucleate-app` exists for this repository. It can reach package registries, the documentation sites for the kit's stack, Context7 and `dk.nucleate.app`. Nothing else.

## 2. Running the kit in a cloud session

The method does not change. These are the adjustments.

| Topic | In a cloud session |
| --- | --- |
| Keeping work | The story branch, the board and `docs/STATE.md` are pushed after every stage, not only at the end of a story. If the machine disappears, the next session loses nothing |
| Evidence videos before story 1.5 | After each QA pass I send you the videos in this conversation, as MP4 so they play on any phone. From story 1.5 they are in the gallery |
| Accepting Epic 1 | You merge the epic's pull request. Story 1.5 builds the step that marks its stories Done under your name, and that step runs on that first merge. You do not need a terminal |
| Sending a story back | Comment `send back NA-<number>: <reason>` on the pull request. I watch the pull request, so I see it at once |
| Branches | Each cloud session is given a `claude/...` branch of its own. The kit uses `epic/*`, `story/*` and `chore/*`. I need your word that I may push those. I take "go" as that word and will write it into `docs/ORCHESTRATION.md` |
| A fresh session per epic | You start it from your phone: pick this repository and the `nucleate-app` environment and type `Read docs/STATE.md and carry on.` The very first one uses the line in section 8, step 4 |
| Speed | After story 1.1 I save the install steps on the environment, so each new session starts with the packages already in place |
| Looking at the app before a preview exists | Where your Claude app has a preview pane, I can show you the locally running app in it. Otherwise screenshots |
| Secrets | Never in the conversation and never in a file. When a key is needed I open a secure form. You paste it there. I never see it |
| The reference images | They are not in git, so later sessions will not have them. I have written what they show in the appendix of this file. If you would rather keep the images themselves in the private repository, tell me |
| The brand kit and fonts | `brand/` is closed to agents by a hook. You add the brand kit yourself through GitHub, when you have it. The logotype's and the symbol's vector files are there: the app draws the logotype from them and the app icon is made from the symbol, as the design guide describes; until the fonts arrive, text is Arial |

## 3. The nine things to prove, against current documentation

Checked on 19 November 2026 against the vendors' own pages. Nothing was run yet. Story 1.1 and 1.6 still prove each one in code.

| # | The kit assumes | Verdict | What changes |
| --- | --- | --- | --- |
| 1 | A Durable Object with SQLite, a Drizzle schema, migrations on wake | Holds | Works on the free plan. The class is declared with the newer `exports` setting, not `new_sqlite_classes`. Transactions must be synchronous. A query takes at most 100 parameters, so large inserts are chunked |
| 2 | Full-text search in that storage | Holds | FTS5 is supported. The search table and its triggers are hand-written SQL in a Drizzle custom migration. The fallback is weaker than the kit thought: simple matching is capped at 50 bytes per pattern |
| 3 | Hibernating websockets, including "working now" | Holds | Up to 32,768 connections per chapter. "Working now" must be stored, never held in memory. Heartbeats use the built-in auto-response, not timers |
| 4 | Worker tests with isolated storage per test | Holds, with a real change | The package was renamed to `@cloudflare/vitest-plugin`. Storage is now isolated per test file, not per test. Websocket tests need their own serial run. There is no documented controlled clock for alarms |
| 5 | One `pnpm dev` with hot reload | Holds, and better | Cloudflare's Vite plugin runs the web app and the Worker in one process on one address |
| 6 | A stable preview address and a way to reset demo data | Holds, with work for you | See below |
| 7 | EU data location | Holds, with one gap | See below |
| 8 | The Claude connector | Holds, with caveats | See below |
| 9 | Email | Holds | See below |

**Item 4, tests.** Our design already gives each test its own storage: one chapter is one object, so each test creates its own chapter and nothing leaks between tests. Time is passed into the logic as a value, and alarms are fired by the test helper, so nudges, digests and the weekly reset are tested without waiting. Cloudflare's documentation and Cloudflare's own example disagree on whether hibernating sockets can be tested in the normal run, so that is the first thing story 1.1 tries. This is not a reason for the single-database fallback.

**Item 5, one command.** With the Vite plugin the environment is chosen when the app is built, not when it is deployed. The deploy command still carries `--env preview`, and Wrangler refuses it if the build was made for anything else. So the hook's rule ("remote changes only with `--env preview`") keeps its meaning. The top-level configuration will be for local use only, so that a deploy without an environment has nothing real to hit.

**Item 6, preview.** The preview is its own Worker, with its own chapter stores, directory, file storage and token store. Nothing is shared with any other environment. Cloudflare gives it a free, stable address ending in `workers.dev` straight away. Per-change preview links do not exist for Workers with Durable Objects, so there is one preview, showing the newest epic branch.

`dk.nucleate.app` can only be attached once the whole domain `nucleate.app` uses Cloudflare's nameservers, in the same Cloudflare account as the Worker. On the free plan there is no way to move one subdomain alone. Today the domain is registered at Vercel, with Vercel's nameservers. I looked at what it holds: only the records for your link hub, on three addresses. No email, nothing else. So the move is small, but it is yours to make. Steps in section 8.

Demo data is reset by the deploy command: a reset call, allowed only in the preview and only with a key, clears every chapter store and the directory and loads Alpha and Beta again.

**Item 7, EU.** Chapter stores, the directory and file storage can each be pinned to the EU when they are created, and I will create them that way. Three limits to know:

- It covers stored data. Where a request is processed, and where Cloudflare keeps its own logs, is not guaranteed without an Enterprise add-on. We log ids only, as the privacy rules already say. The privacy page in story 12.4 should say "stored in the EU", not "never leaves the EU".
- The EU setting does not exist in local development, so the code switches it on only in preview and production. The preview smoke test is what proves that path.
- The connector's token store (KV) is not reliably EU-only. Cloudflare's own pages disagree with each other. I treat it as global and keep nothing readable in it.

**Item 8, the connector.** It can be built as the kit describes: a remote MCP server on the same Worker, with OAuth, added in Claude as a custom connector. What is different today:

- Cloudflare's `McpAgent` is retired. The current way is a stateless handler (`createMcpHandler`), which suits us: tools call the chapter stores we already have.
- The OAuth library serves the token and registration endpoints. The consent screen is ours, behind the member's own nucleate.app sign-in, as the story wants.
- The library keeps its tokens in Cloudflare KV, and KV has no EU-only option. I will keep only opaque ids and hashed tokens there. Nothing readable about a member goes into KV.
- KV can take up to a minute to forget a token. "Disconnect stops at once" therefore needs our own check: every tool call asks the chapter store whether the connection is still allowed.
- On Free, Pro and Max plans a member adds the connector themselves (Free allows one custom connector). On a Team plan only an owner can add it; members then connect.
- "Claude does it only when I agree" is Claude's own setting. A member can choose "Always allow". We mark tools as read-only or not, which decides Claude's default. If you want the app itself to insist on a second step for claim, comment and submit, that is a design choice for Epic 11.
- The address must stay the same once added. A connector cannot move from one preview address to another without being added again.
- The "Work on this with Claude" button (story 11.3): only a link that opens the Claude desktop app with a prompt is documented. The web link people use is not documented. Question for Epic 11.

**Item 9, email.** Resend, behind the adapter, as the kit expected. Cloudflare's own sending is still in beta and needs a paid plan and the domain's DNS in Cloudflare. It is worth another look in Epic 12. Two things to know about Resend. Its free tier is 100 emails a day and 3,000 a month, which covers a chapter. It can send from Ireland, but it stores its account data in the United States, which belongs on the privacy page and in the question of who is responsible for members' data. Local and preview never send anything: in the local app emails go to an outbox that the tests read, and the preview keeps none (question Q49). A real key is needed only to prove once that a link arrives, and for production.

## 4. How I will build Epic 1

Branch `epic/1-foundations` from `main`. One story branch each, merged back when the story reaches In Acceptance. Stories run in order.

**1.1 Run the app with one command (NA-13).** The workspace: `apps/web`, `apps/worker`, `packages/shared`, `e2e`. One Worker with a sign-in directory in D1 and one chapter store per chapter, with its first tables. `pnpm app:setup`, `app:doctor`, `dev`, `seed`, `test`, `lint`, `typecheck`. A sign-in screen with the logo. Demo chapters Alpha and Beta with five people each. Playwright with the fast project and a basic recording project. Four of the five spikes are written as tests that stay in the suite: migrations on wake, a full-text search, a hibernating socket that broadcasts, storage that does not leak between tests. The fifth, one dev command, is proven by the browser suite, which runs against `pnpm dev` on its one address; its hot reload was proven once by hand and is not a permanent test (question Q24). Notes go in `docs/spikes/`. If item 1, 3 or 4 fails in practice, I stop and propose the fallback.

**1.2 See the Nucleate look on one page (NA-14).** The tokens from the design guide as CSS variables and Tailwind theme values. Button, card, chip, field, stat, toast and orb, each with all its states. (The backdrop and the empty state were planned here and moved to the first story that needs them, because the criteria do not name them.) One components page, in local and preview only. Roobert when the font files are present, Arial when not. Keyboard and focus on every control. Checked at 360, 768 and 1440 pixels. The builder looks at it at phone and desktop size before handing over, and the design reviewer looks again.

**1.3 Prove a criterion in a real browser (NA-15).** The recording mode in full: human pace, 1280 by 720, a title card, a caption for each step, and an MP4 copy for phones. The demo sign-in helper (`as("alpha.lead")`), which exists only in local and preview builds. The phone project. The smoke test, signed in and signed out. This story also adds one small command that takes screenshots of a screen at phone and desktop size, which builders and the design reviewer use from then on.

**1.4 Check every pull request (NA-16).** A GitHub Actions workflow: lint, types, unit and worker tests, migrations, the browser suite at desktop and phone size, and the backlog check. Failed browser tests upload their trace and screenshots. The protection for `main` is a ruleset, because a script can read a ruleset's status and cannot read classic branch protection without admin rights. The guide lists the settings and a script reports whether they are on. You chose to stay on GitHub Free, where a private repository cannot be protected. So the script will report "off", and the criterion "a change pushed straight to the main branch is refused" is reported as not provable on GitHub's side. The hooks still refuse it in every session.

**1.5 Watch the evidence and accept from my phone (NA-17).** `pnpm deploy:preview`, which builds for the preview environment, deploys it, and resets the demo data. The evidence gallery on its own Pages project. Links on the board page. Two small workflows: a merge of an epic's pull request marks its stories Done under your name, and a `send back` comment returns a story to In Progress. This story needs your Cloudflare account and token. If they are not there, I build and test everything that does not need them, list what is missing under "Needs a human", and stop the story there, as its note says.

**1.6 Connect Claude to a first tool (NA-18).** The connector route, the OAuth endpoints, our consent screen, and `who_am_i`. Tests use an MCP client: the tool answers with the demo member's name and chapter, nothing from the other chapter, and refuses without approval. Then you add the preview connector in Claude once (six taps, steps in section 8) and I write the spike note.

## 5. Libraries and versions

Current stable versions on 19 November 2026, each checked against its documentation. Exact versions are pinned in story 1.1.

| What | Version | Documentation | Note |
| --- | --- | --- | --- |
| Node | 22 (LTS), 22.13 or newer | https://nodejs.org/docs/latest-v22.x/api/ | ESLint 10.15 needs 22.13. Wrangler needs 22.12 |
| pnpm | 10.28 | https://pnpm.io/ | The version on this machine. CI pins the same |
| TypeScript | 6.0.3 | https://www.typescriptlang.org/docs/ | Not 7.0. The type-aware lint rules we rely on do not support 7 yet |
| React | 19.3 | https://react.dev/reference/react | |
| Vite | 8.3 | https://vite.dev/guide/ | |
| Tailwind CSS | 4.3 | https://tailwindcss.com/docs | Tokens as CSS variables, as the design guide asks |
| TanStack Query | 5.108 | https://tanstack.com/query/latest | Server state |
| TanStack Router | 1.170 | https://tanstack.com/router/latest | My choice; the kit names no router. Typed addresses and typed filters, and each screen loads only its own code |
| Hono | 4.13 | https://hono.dev/docs/ | The API and its typed client |
| zod | 4.6 | https://zod.dev/ | The same schemas for forms, API and tools |
| Drizzle ORM and Kit | 0.45 and 0.31 | https://orm.drizzle.team/docs/sqlite/connect-cloudflare-do | Stable line. Version 1.0 is a release candidate. I move to it when it is stable and before any real data exists |
| Wrangler | 4.164.0 | https://developers.cloudflare.com/workers/wrangler/ | Not 4.165: the Cloudflare Vite plugin 1.70.1 depends on exactly 4.164.0, and a second version would bring a second runtime. Move it together with the two plugins |
| Cloudflare Vite plugin | 1.70 | https://developers.cloudflare.com/workers/vite-plugin/ | Version 1 only. Version 2 cannot be deployed with Wrangler yet |
| Cloudflare Vitest plugin | 1.8 | https://developers.cloudflare.com/workers/testing/vitest-integration/ | The renamed Workers test pool |
| Vitest | 5.1 | https://vitest.dev/guide/ | |
| Playwright | 1.63.0 | https://playwright.dev/docs/intro | Pinned to match the browser installed on this machine. Newest is 1.65 |
| axe for Playwright | 4.14 | https://playwright.dev/docs/accessibility-testing | |
| ESLint with typescript-eslint, Prettier | 10.15, 8.73, 3.10 | https://typescript-eslint.io/ | |
| Lucide icons | 1.76 | https://lucide.dev/guide/ | The one icon set, until the brand's own arrives |
| MCP server and test client | 2.4 | https://modelcontextprotocol.io/specification/2026-07-28 | The new split packages, `@modelcontextprotocol/server` and `/client` |
| Cloudflare Agents (the connector handler) | 0.33 | https://developers.cloudflare.com/agents/model-context-protocol/ | Only its stateless handler |
| Cloudflare OAuth provider | 1.2 | https://github.com/cloudflare/workers-oauth-provider | |

Chosen when their epic starts, from the documentation of that day: the Markdown renderer and its allowlist (Epic 5), the calendar file writer (Epic 6), the PDF writer (Epic 9), the installable-app plugin (Epic 12).

## 6. Where I disagree with the kit

Each with the reason and the cost. None changes what the product does.

1. **Take screenshots with a project command, not with two browser tool servers.** The builder and the design reviewer need to look at screens at two sizes. A small command that saves screenshots is the same on your Mac, in the cloud and in CI, costs far less usage than driving a browser step by step, and leaves files a reviewer can cite. Cost: a few dozen lines in story 1.3. The Chrome DevTools server stays useful for the speed work in story 12.7.
2. **Publish evidence as MP4 as well as WebM.** Playwright records WebM. MP4 plays everywhere, including older iPhones. Cost: one conversion step.
3. **If `main` is protected, use a ruleset.** Same effect as classic protection, and a script can check it. Cost: none. This waits for GitHub Pro, which you have chosen not to take for now.
4. **Start the preview on Cloudflare's free address, then move to `dk.nucleate.app`.** The custom address needs the domain's DNS in Cloudflare, which is a step only you can take and which takes time to settle. Starting on the free address means Epic 1 does not wait for it. Cost: the connector is added in Claude twice if the address changes after story 1.6, so I would like the DNS moved before then.
5. **Prove tooling criteria on a plain evidence page.** About fifteen criteria in Epic 1 and Epic 12 are about a terminal or GitHub, not the app. A browser test cannot film a terminal. For those, the test runs the real command or reads the real state and shows the real output on a simple page, which is filmed. Where even that is impossible (a merge by you, a setting on GitHub), the evidence is a link to the real thing. Cost: the videos for those criteria are less interesting to watch.
6. **Keep the four stages, but build a small real slice when a story needs something from a later epic.** See section 7. The alternative is stories that cannot pass in the order they are written.
7. **A story over the size limit is a question before it is built, not a surprise after.** About ten stories cannot be done in 600 changed lines. Section 7 lists them with a proposed split. Lockfiles and generated files do not count toward the limit.
8. **The kit's documents need small corrections.** `docs/TEST_STRATEGY.md` and `docs/ARCHITECTURE.md` describe per-test storage, the old test package, `McpAgent`-era connector details and "a member adds it" for Team plans. I will correct them in the first change of Phase 1, on a chore branch, with the reason in the commit.
9. **Not a disagreement, a flag: the token cannot protect production.** A Cloudflare token is limited to an account and a domain, not to one Worker. A token that can deploy the preview could also overwrite a production Worker in the same account. A separate account would be a hard wall, but `dk.nucleate.app` and `nucleate.app` are one domain, and a domain lives in one account. So the wall is the hook, plus no production configuration and no production token ever being in a session. Which address real members use was decided on 23 November 2026 (answer A25): `dk.nucleate.app` in the pilot (Epic 12), and `nucleate.app` only later, when you choose. The preview moved to `demo.nucleate.app` on 24 November 2026.

## 7. The backlog, read as a builder

These are questions. I have not edited any story. Each will go into `docs/handoff/questions.md` with the choice I make meanwhile.

**Stories that need something from a later epic**

| Story | Needs | My choice meanwhile |
| --- | --- | --- |
| 4.3 Home at a glance | Sessions (Epic 7), XP and my week (Epics 7 and 8), next event (Epic 6), What's new (Epic 12) | Cannot pass in Epic 4 as written. I recommend moving it to the end of Epic 8. Question 4 in section 9 |
| 4.5 Find anything | Playbooks (Epic 5) and events (Epic 6) | I recommend moving it to the end of Epic 6 |
| 2.2 Start a chapter workspace | A welcome playbook and an onboarding checklist (Epic 5), three example tasks (Epic 3) | Define the starter content in 2.2 and store what exists. Each later epic adds a test that a new chapter shows its part on screen |
| 3.5 Review submitted work | XP (Epic 8) and the feed (Epic 4) | Write the XP entry and the feed item in 3.5. Show the XP on the task. Show a small real feed on Home, which story 4.1 completes |
| 3.3, 3.6, 3.7 "is told", "is notified" | Notifications (story 4.4) | A plain notifications list arrives in Epic 3. Story 4.4 adds the bell, emails, the digest and the settings |
| 3.1 Link a playbook | Playbooks (Epic 5) | The link field works against the starter playbook. Reading comes in Epic 5 |
| 2.5 People, with their team | Teams (story 2.6) | Build 2.6 before 2.5 |
| 2.4 to 2.8 screens | The frame (story 2.7) | Build 2.7 straight after 2.1 |
| 4.1 Feed kinds | Shared sessions (Epic 7), events (Epic 6) | The feed shows every kind from the start, proven with demo items. The stories that create them come later |

**Stories too large for one sitting.** Proposed splits, for you to make or to wave through:

- 1.1: the workspace and commands, then the five spikes.
- 1.5: the preview, then the gallery, then the two acceptance workflows.
- 2.7: the frame and navigation, then the seven empty states.
- 4.4: the bell, then emails and settings, then the weekly digest.
- 5.2: write and publish, then versions, then suggestions and the six-month flag.
- 9.1: the record, then the exports.
- 10.4: the pipeline, then contacts and the import.
- 12.2: offline reading, then offline writing.
- 12.4: my data, then the chapter export and the privacy page.
- 3.2 and 6.5 are close to the limit.

If you would rather not split them, I build each as ordered commits, tell the reviewer to read commit by commit, and stop to ask if one passes about 900 hand-written lines.

**Stories that disagree with another document, or leave a rule open**

1. 8.3 lists five milestones; `docs/GAMIFICATION.md` lists six (it adds "first review"). 8.3 counts any session for a streak; the rules say a session of 25 minutes or more. 8.1 does not mention the 5 XP for a fast review or the 20 XP for a first playbook. I would follow `docs/GAMIFICATION.md`.
2. Epic 6 has no criterion for editing a draft event and publishing it, and none for creating an event without a proposal. Nothing reaches "upcoming" without it. I would add editing and publishing to 6.3.
3. 6.3 needs "the chapter's limit" for budgets, and budgets need a currency. No story sets either. I would add both to chapter settings, with Danish kroner and a limit you name.
4. 3.4 says "I can see who will review it". No rule says who. I would use the team's coordinator, or the person who published the task if that is the same person or there is none.
5. 2.7 names seven places. People, Teams, Settings and the leads' pages are not among them. I would put them behind the avatar on a computer and in the More sheet on a phone.
6. 10.4 says "the partnerships team". Teams are made by each chapter. I would let a lead choose which team may open Partners; until then, leads only.
7. 10.4 and 11.5 say "a spreadsheet file". I would accept CSV, which Airtable, Google Sheets and Excel all export.
8. 5.4 lets a lead change the onboarding steps, and 5.3 says steps tick themselves. A step a lead invents cannot tick itself. I would let the member tick those by hand.
9. 11.2 and 11.3: see the connector notes in section 3.
10. 12.1 asks for install on Windows, Mac, Android and iPhone. I can prove the app is installable in Chromium. The four real devices are part of your walk-through.
11. 12.4's privacy page must say who is responsible for the data. That is open item 2 in `DECISIONS.md`.
12. 12.5 has two paths. I can follow the shared-deployment path from nothing. The own-deployment path needs a person with a new Cloudflare account.
13. The note in story 1.5 and the text of 12.10 say `staging`. The preview's address was `dk.nucleate.app` from 19 November 2026 and is `demo.nucleate.app` since 24 November 2026 (answer A25).
14. Which address do real members use in the pilot? Answered on 23 November 2026 (answer A25): `dk.nucleate.app` in the pilot (Epic 12), and `nucleate.app` only later, when you choose. The preview, which was at `dk.nucleate.app` with demo data until then, moved to `demo.nucleate.app` on 24 November 2026.

## 8. What I need from you

**Now, to start Epic 1 (five minutes, on your phone)**

1. Answer the four questions in section 9. Done, and recorded there.
2. Create `main`. Done by the session, at your request.
3. Make `main` the default branch. On github.com: Settings, General, Default branch, switch to `main`.
4. Start a new session. In Claude, choose this repository and the `nucleate-app` environment, and type:
   `Go. Read docs/PLAN.md and start at its section 12. You may push epic, story and chore branches.`

**Within the first day or two of Epic 1 (about thirty minutes, easier on your Mac)**

5. Protecting `main` is skipped: you chose to stay on GitHub Free, and a private repository cannot be protected there. If you change your mind: Settings, Rules, Rulesets, New branch ruleset, target the default branch, and switch on restrict deletions, require a pull request before merging, and block force pushes.
6. Cloudflare account and domain.
   1. Create a free account at dash.cloudflare.com, if you do not have one.
   2. Add a domain: `nucleate.app`, on the Free plan. Cloudflare copies the records it finds.
   3. In its DNS list, check there are three records, all set to "DNS only": `nucleate.app`, `link-dk` and `dk`, each pointing to Vercel. If one is missing, add it: for `nucleate.app` an A record to `216.150.1.1`; for `link-dk` and `dk` a CNAME to `1c8dd4ba2dc2dfa4.vercel-dns-016.com`. These are the values Vercel recommends for your domain today. Delete any CAA record and any `*` record it copied.
   4. Cloudflare shows two nameservers. In Vercel: Domains, `nucleate.app`, Nameservers, Edit. Enter the two and save.
   5. Wait for Cloudflare's "active" email, usually under an hour. Then check that `nucleate.app` and `link-dk.nucleate.app` still show the link hub.

   `dk.nucleate.app` keeps showing the link hub until my first preview deploy takes it over, as you agreed. If Cloudflare refuses the takeover because the `dk` record exists, I will ask you to delete that one record.
7. Cloudflare token. In the Cloudflare dashboard: Manage account, Account API tokens, Create token, template "Edit Cloudflare Workers". Add two permissions: Account, D1, Edit; and Account, Cloudflare Pages, Edit. Limit it to your one account and the `nucleate.app` zone. Give it an end date. Then tell me it is ready. I open a secure form and you paste it there. Never paste it in the conversation.

**During story 1.6 (two minutes, phone or Mac)**

8. Add the connector in Claude. Customize, Connectors, Add, Add custom connector. Name it nucleate.app (preview) and paste the address I give you, which ends in `/mcp`. Keep the detected options. Connect, sign in as the demo member, read the consent screen, allow. Then ask Claude "Who am I in nucleate?" and tell me what it says.

**When you have them (not blocking)**

9. The brand kit from the HQ shared drive, into `brand/nucleate/`, through GitHub's "Upload files".
10. HQ's answer on the Roobert licence. Until then, Arial.

**Later epics**

11. Epic 2: nothing, unless you want one real sign-in email sent to yourself to prove delivery. Then a Resend key, through the secure form.
12. Epic 11: a Slack webhook address for a test channel. If the chapter is on a Claude Team plan by then, an owner adds the connector.
13. Epic 12: the production setup, HQ's answers on the name and on who is responsible for the data, and three people for the walk-through.

## 9. Questions

Asked in the conversation as options to click. Recorded here with my recommendation.

**Answered by the product owner on 19 November 2026**

1. `main`: "You create it." The session creates `main` once, through GitHub, from the commit that holds the kit and this plan. After that, nothing reaches `main` except by a pull request you merge.
2. The domain: "Start now, move DNS soon." Epic 1 starts on Cloudflare's free address. You move the DNS before story 1.5.
3. GitHub Pro: "Stay on Free." `main` is not protected on GitHub's side. The hooks are what refuse a push to `main`. In story 1.4 the criterion "a change pushed straight to the main branch is refused" is reported as not provable on GitHub, and the script reports protection as off, with the reason.
4. Story order: "Small slices, two built later." Small real slices where a story needs something from a later epic. 4.3 is built after Epic 8 and 4.5 after Epic 6. They keep their numbers, and Epic 4 is accepted without them.

**As asked**

1. **How do we start?** Recommended: you create `main` yourself (step 2 above) and start a fresh session. The other choice is that I create `main` through GitHub's interface. I can, but the kit's own rule is that agents never write to `main`, and I would rather keep it.
2. **When does `dk.nucleate.app` move?** Recommended: I start now on Cloudflare's free address, and you move the domain's DNS before story 1.5. The other choices: move it together before I start, or stay on the free address for the whole build.
3. **GitHub Pro?** Protecting `main` on a private repository needs it (about 4 dollars a month). Recommended: yes. Without it, "only you accept" rests on the hooks alone, and one criterion of story 1.4 cannot be met.
4. **Stories that need later epics?** Recommended: I build small real slices as in section 7, and you move 4.3 to the end of Epic 8 and 4.5 to the end of Epic 6. The other choices: keep the written order and stop when a story cannot pass, or rework the backlog yourself before I start.

## 10. Risks, most serious first

| # | Risk | What I do about it |
| --- | --- | --- |
| 1 | A cloud session is temporary. Work, videos or state could be lost when the machine is reclaimed, and a long run can be cut by a usage limit | Push after every stage. The board and `docs/STATE.md` are always enough to carry on. Videos leave the machine as soon as QA has made them |
| 2 | Stories that depend on later epics lead to rework, or to epics that cannot be accepted | Section 7. Small real slices, never stubs. Your answer to question 4 before Epic 2 ends |
| 3 | The preview address waits on a DNS move that only you can make, and that touches the whole domain | Start on the free address. Exact records in section 8, taken from what Vercel serves today. The link hub keeps working at its other two addresses |
| 4 | You chose GitHub Free, so nothing on GitHub's side stops a push to `main` | The hooks refuse it in every session. A person with access could still push by hand. Pro can be switched on at any time and the ruleset takes two minutes |
| 5 | Usage. Four fresh stages for each of 72 stories is the expensive way to build, on purpose | Measure Epic 1 and tell you real numbers at its gate. The comparison after Epic 2. Stop rules as in the kit |
| 6 | The first tests of hibernating sockets may not run in the normal test run | Tried first in story 1.1. A separate serial run is documented and acceptable |
| 7 | The connector depends on Claude's behaviour, which we do not control: approval settings, plan rules, a fixed address | Our own check on every call. Honest wording on the consent screen. A stable address before you add it |
| 8 | The look cannot be judged fully here: no Roobert, and Liberation Sans in screenshots (the brand's symbol arrived on 21 November 2026) | Build to the tokens and the fallback, as the design guide says. You see the real fonts on the preview. The brand kit and licence are on your list |
| 9 | The preview is on the public internet with demo sign-in | Demo data only, reset on every deploy. Demo sign-in opens only from a link that carries a key, which is in the pull request |
| 10 | Tools are newer than the tools around them: TypeScript 7, Drizzle 1.0, the newest Playwright | Stay one step back where the newest is not supported everywhere. Each such choice is in section 5 with its reason |
| 11 | Recording "Done" after a merge means a workflow writes the board to `main` | Simple while `main` is unprotected: the workflow commits the board change itself, under your name as the person who merged. If you protect `main` later, this step needs a second look |
| 12 | The free Cloudflare plan allows 100,000 requests a day and 10 milliseconds of processing per request. Cloudflare's own guidance is that sign-in work often needs 10 to 20 | Enough to start the preview. I watch for limit errors in the preview smoke test and tell you at once. Production needs the 5 dollar plan in any case |

## 11. Time and usage

Rough, and I expect to be wrong by half in either direction until Epic 1 is measured. The basis: today's three research passes each used about 0.35 million tokens in seven to ten minutes. A story's build is several of those, then two reviews, then QA, and one story in three goes round again.

| Epic | Stories | Agent hours | Tokens, millions | Where a cheaper model would do |
| --- | --- | --- | --- | --- |
| 1 Foundations | 6 | 14 to 20 | 20 to 35 | QA only. Everything else decides what follows |
| 2 Chapters and people | 9 | 16 to 24 | 25 to 45 | QA only. Sign-in and isolation |
| 3 Task board | 8 | 14 to 20 | 22 to 40 | QA only. The core loop |
| 4 Home and feed | 5 | 9 to 14 | 14 to 25 | Building 4.2 |
| 5 Playbooks and onboarding | 4 | 8 to 12 | 12 to 22 | Building 5.4 |
| 6 Events | 6 | 10 to 15 | 16 to 28 | Building 6.2 and 6.4 |
| 7 Focus sessions | 4 | 7 to 10 | 10 to 18 | None. The session screen is the showpiece |
| 8 XP and ranks | 5 | 8 to 12 | 12 to 22 | Building 8.5 |
| 9 Growth | 4 | 7 to 10 | 10 to 18 | Building 9.4 |
| 10 Leading the chapter | 5 | 8 to 12 | 12 to 22 | Building 10.1 and 10.2 |
| 11 Claude and integrations | 6 | 10 to 15 | 16 to 28 | Building 11.6 |
| 12 Install, release and trust | 10 | 16 to 24 | 25 to 45 | Building 12.9 |
| **All** | **72** | **about 130 to 190** | **about 190 to 350** | |

In calendar time: three to five weeks, set mostly by how quickly epics are accepted and by weekly usage limits, not by building speed.

Reviewers stay on the strongest model throughout: a reviewer weaker than the builder finds little. The comparison after Epic 2 tells us whether the stories in the last column can be built for less without more send-backs.

## 12. For the session that starts Epic 1

`docs/STATE.md` still says Phase 0, because Phase 0 was allowed to add only this file. Start here instead.

1. Check the harness again, now that the session began with the kit in place: `main` exists and is the default branch; the six subagents are listed; Context7 answers; a hook refuses a test command. Say what is missing before going on.
2. Create `epic/1-foundations` from `main`. Its first commits, before story 1.1, are documents only:
   - `DECISIONS.md`: the three decisions in section 1, the answers in section 9, and decisions B7 and B8 as they now stand.
   - `docs/STATE.md`: the phase, "Needs a human" from section 8, and the facts about this machine.
   - `docs/INDEX.md`: a line for this file.
   - `docs/handoff/questions.md`: every item in section 7, each with the choice made meanwhile.
   - `docs/ORCHESTRATION.md`: the cloud rules in section 2, and that the product owner allows `epic/*`, `story/*` and `chore/*` branches.
   - `docs/ARCHITECTURE.md` and `docs/TEST_STRATEGY.md`: the corrections from sections 3 and 6.
   - The skills: wording for the GitHub tool in place of `gh`, videos sent to the product owner until the gallery exists, and the screenshots command. `/epic-gate` lets an epic through when the only stories not In Acceptance are ones the product owner agreed to build later (4.3 and 4.5), and lists them. The reason goes in the commit.
   - `.mcp.json`: make the two browser servers find the installed Chromium, or say plainly that they cannot.
   - `docs/design-refs/NOTES.md`: the appendix of this file.
3. Run `/implement --epic 1`.
4. After story 1.1: save the install steps as the setup script of the `nucleate-app` environment.
5. Before story 1.5: check steps 5 to 7 of section 8 with the product owner. Ask for the Cloudflare token through the secure form. The preview's `workers.dev` address has to be allowed in the environment once it is known.
6. Watch each pull request you open, so that comments and check results arrive without anyone having to tell you.

## Appendix: what the three reference images show

Written down because the images are not in git and later sessions will not have them. They set the feeling. `docs/DESIGN.md` says how the feeling becomes Nucleate's own.

**Reference 1, programme cards.** An off-white canvas. A row of tall portrait cards with a very large corner radius, about a tenth of the card's width. The neighbours on both sides are cropped by the edge of the screen. The top half of each card is a soft illustration that fades into white with no visible edge. A translucent pill chip with a line icon and one word sits centred near the top, over the imagery. Below: a centred headline of two lines, three centred lines of grey body text, then two large thin numerals with small labels under them ("7 days", "15 min/day"). Under the card, on the canvas, one dark pill button with a small icon and a white label, a little over half the card's width. The shadow is very wide and very faint.

**Reference 2, the session screen.** The same canvas, with barely visible washes of colour far in the corners. Two white cards of equal width, stacked, about half the width of the screen, with a gap of about a third of the corner radius. The upper card is small: an icon and a title on one line, a grey paragraph, then two text links on one row, a black one on the left and a grey one on the right. The lower card is the session: a small grey label centred at the top, then a large orb about half the card's width. The orb is made of pink, peach and lilac gradients with a bright four-point glint in the middle and a soft halo that drifts off to one side. Under it, one word in black and the time in grey digits. At the bottom, two pill buttons of equal width that fill the card: the left one white with a hairline border and grey text, the right one dark with white text. Nothing else is on the screen.

**Reference 3, headline and chips.** A very large headline of two lines, left-aligned, with tight line spacing, taking three quarters of the width. Below it a loose ring of eight overlapping soft spheres, each a blurred gradient of two or three pastel colours. Below that, two centred rows of white pill chips, two and then three, each with a line icon and a short label in black, and a faint shadow.

**In all three:** very few elements, a great deal of space, large radii, pills for anything tappable, and text that is too pale to pass contrast. We keep everything but the pale text and the pastel rainbow, as the design guide says.
