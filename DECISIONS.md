# Decisions

What was decided before the build started, by whom and why. The build session adds to this file when it makes or proposes a decision that changes the architecture, the stack or a product rule. Newest entries go at the bottom of their section.

"PO" means decided by the product owner on 19 November 2026. "Kit" means decided while preparing this kit, on the product owner's instruction to choose what is best for the chapter. The product owner can overturn any of them.

## Product

| # | Decision | By | Why |
| --- | --- | --- | --- |
| P1 | The app is called **nucleate.app**. Any chapter can adopt it. Each chapter gets a closed workspace and sees nothing of any other | PO | It is for each chapter to use for itself |
| P2 | **Pilot in Nucleate Denmark for four weeks** before any other chapter is offered it | PO | Fifteen real users will change the app more than any plan. Other chapters also need HQ's agreement on the name and logo |
| P3 | **Partners pipeline, My record, the Claude connector and the weekly digest** are in the first build | PO | Funding, retention and async work are the chapter's three needs |
| P4 | **Perks and Slack updates** are in. **Focus rooms and a team leaderboard** wait for the pilot | PO | Perks belong to the leadership programme. Slack is where people already are. The other two need proof that anyone wants them |
| P5 | **Leaderboard starts as "everyone, with an opt-out".** Each chapter can change it to opt-in or off | PO | More energy from day one. The opt-out, the weekly reset and "top ten plus your own neighbourhood" keep it kind |
| P6 | **XP comes mostly from reviewed work.** Focus time earns a little, capped per day. Hours are never ranked | Kit | Volunteers have studies and jobs. Ranking hours rewards spare time, and invites people to leave a timer running |
| P7 | **Weekly streaks and a self-set weekly goal**, not daily streaks and fixed hours | Kit | Promethee's rhythm is a full-time builder's. A volunteer's is a few hours a week |
| P8 | **The app never tracks what people do on their devices.** A session is what the member says it is | Kit | Trust. It also keeps the chapter clear of monitoring questions under EU data protection rules |
| P9 | **No chat.** Comments on tasks and feed items only | Kit | Slack does chat. A second chat splits attention |
| P10 | **No design studio** for marketing material | Kit | The brainstorm said "maybe". A good one is a product in itself. Brand assets and links cover the need |
| P11 | **1:1 notes are shared between the two people. There are no private notes about a person** | Kit | Honest by design, and no surprises when someone asks to see their data |
| P12 | **Leads see chapter numbers, not anyone's focus time**, and goals only when the member shares them | Kit | Members will only use growth tools they trust |
| P13 | **English first.** All text in one catalogue, ready for translation | Kit | The chapter works in English. Other chapters may not |
| P14 | **The XP rules are the ones in `docs/GAMIFICATION.md`** where the stories differ: six milestones with "first review", only focus sessions of 25 minutes or more count toward a streak, 5 XP for a fast review and 20 XP for a first playbook. Decided on 19 November 2026 | PO | "Follow the XP guide." It is the more detailed of the two, and it rewards reviewing |
| P15 | **A handed-in task is reviewed by its team's coordinator.** If there is none, or the coordinator did the work, by the person who published the task; failing that, by any lead. Decided on 19 November 2026 | PO | Every task shows one name, so handed-in work does not sit |

## How members reach their other tools

The brainstorm asked for the app to be connected to Google Drive, Gmail, Slack, Airtable and each member's Claude account. This is how each is met.

| Tool | Decision | Why |
| --- | --- | --- |
| Claude | A connector each member adds to their own Claude account (story 1.6, Epic 11). No assistant inside the app in this build | Anthropic does not let other apps offer sign-in with a Claude account. An in-app assistant would need the chapter's own API key and a budget. The connector gives the same help where members already work |
| Google Drive | Paste a link; the app shows the right icon and title. No access to anyone's Drive | Files stay where they live. Holding members' Google access means a Google review and a new security risk |
| Gmail | Not connected | Gmail access needs Google's restricted-scope review. Members who want Claude to draft from their mail already have Gmail in Claude, next to this connector |
| Slack | Chapter updates posted through a webhook a lead pastes in | No Slack app to approve in HQ's workspace. One-way is enough: Slack stays the place for talk |
| Airtable | Import from a spreadsheet file, with a preview | Every chapter's Airtable is shaped differently. A file import works for all of them and for the Denmark contact list |

## Technology

| # | Decision | By | Why |
| --- | --- | --- | --- |
| T1 | **Cloudflare only.** One Worker serves the web app, the API, live updates and the connector | PO | No third service. The kit had recommended Supabase for database-enforced separation; with Cloudflare only, T2 gives separation that is at least as strong |
| T2 | **One Durable Object with its own SQLite database per chapter.** A small D1 database holds only sign-in and membership | Kit | A chapter's data is physically its own. One request at a time removes race conditions. Live updates come with it. Fallback if the Epic 1 spike fails: one D1 database with a chapter column and a strict data layer |
| T3 | **No Vercel.** | Kit | The product owner offered access to both. One origin on one platform means first-party cookies, one deploy and nothing to keep in step |
| T4 | **An installable web app**, not native apps or a desktop wrapper | Kit | One codebase reaches Windows, Mac, Android and iPhone, updates itself and needs no store accounts or code signing. Promethee is a desktop app; if the pilot shows members want a menu-bar timer, a thin wrapper can follow |
| T5 | **Sign-in by email link, invite only.** Written and tested in the project | Kit | No passwords to leak. The flow is small enough to own. Google sign-in can follow |
| T6 | **React, TypeScript, Vite, Tailwind, Hono, Drizzle, zod, TanStack Query, Vitest, Playwright** | Kit | Common, well documented, well supported on Workers. Versions are chosen in Epic 1 from current documentation |
| T7 | **Email through an adapter.** Resend unless the spike finds Cloudflare's own sending ready | Kit | Sign-in links must arrive. The adapter keeps the choice cheap to change |
| T8 | **EU data location** for the chapter stores and the directory | Kit | Members are in the EU |
| T9 | **The repository stays private** until HQ agrees otherwise. Licensed fonts are never committed to a public repository | Kit | The name, the logo and the typeface are not the chapter's to publish |

## Design

| # | Decision | By | Why |
| --- | --- | --- | --- |
| G1 | **Nucleate Brand Guidelines 1.0 are rules:** logo, Roobert with Arial as fallback, the palette and its hierarchy | PO | "Use the Nucleate colour palette, style and font" |
| G2 | **The three reference images set the feeling,** not the content: large rounded white cards, soft spheres, pill buttons, air | PO | "Get inspiration from this design style, but with Nucleate assets" |
| G3 | **No serif.** Headlines are large Roobert | Kit | The brand has one typeface. The references' serif would break G1 |
| G4 | **Text meets contrast even where the references do not.** Brand green is a fill, never text on white | Kit | Pale grey text fails accessibility. Black on green is 11 to 1; green on white is under 2 to 1 |
| G5 | **Long text uses line height 1.5,** not the brand's 1.2 | Kit | 1.2 is for short copy. Playbooks have to be readable |
| G6 | **Light theme only** in this build | Kit | One theme done properly. Tokens are named so a dark one can follow |

## How the build is run

| # | Decision | By | Why |
| --- | --- | --- | --- |
| B1 | **The workshop method:** backlog, six-state board, `/implement-story`, `/review-pr`, `/qa-evidence`, `/implement`, a video per criterion, a person accepts | PO | "Use the framework used in the Claude workshop" |
| B2 | **Fable at extra-high effort orchestrates.** Builders and reviewers run on Fable at high effort, QA on Sonnet | PO, Kit | The product owner asked for Fable to run everything and for the highest quality. Measure after Epic 2 and adjust (see `docs/ORCHESTRATION.md`) |
| B3 | **Acceptance per epic,** by merging one pull request after trying the preview and watching the videos. Single stories can be sent back with a comment | PO | Twelve decisions instead of seventy-two |
| B4 | **Stages run as subagents,** each in a fresh context | Kit | Seventy-two stories do not fit one conversation, and no stage should mark its own work |
| B5 | **A design reviewer looks at every story that changes the screen** | Kit | The bar is how the app feels. Someone has to look |
| B6 | **The session can deploy a preview with demo data. It can never touch production, real member data or `main`.** Hooks enforce it | Kit | The product owner offered broad access. An agent with production access is one bad command from a real incident |
| B7 | **The build runs in Claude Code cloud sessions.** Changed on 19 November 2026; the kit had assumed the product owner's Mac | PO | He started the build from the Claude app and follows it from his phone. What that changes is in `docs/ORCHESTRATION.md`, section 11 |
| B8 | **Preview at `dk.nucleate.app` for now.** Changed on 19 November 2026; the kit had `staging.nucleate.app`. Until the domain's DNS is in Cloudflare, the preview is on Cloudflare's free address. The address real members use is decided in Epic 12 | PO | "Host it on the domain dk.nucleate.app for now." The link hub that was there may be replaced. It stays at `link-dk.nucleate.app` and `nucleate.app` |
| B9 | **Questions come as options to click, the recommended one first. Minor questions are the orchestrator's to settle.** Decided on 19 November 2026. What was settled that way is listed in `docs/handoff/questions.md` and can be reopened by saying so | PO | "If it's minor, I trust your judgement and you don't need to ask." |
| B10 | **The product owner merges each epic's pull request himself.** Confirmed on 19 November 2026, after he asked the session to merge to `main` as it goes and was shown what that would change. B3 and B6 stand | PO | "I tap Merge myself." The merge is the acceptance |

## Open: needs a person

None of these block the start. Each is also in `docs/STATE.md`.

1. **HQ's agreement** to the app carrying the Nucleate name and logo, and whether the Roobert licence covers a web app. The three co-managing directors agreed to align before writing to HQ.
2. **Who is responsible for members' data** when real members sign in (see `docs/SECURITY_PRIVACY.md`, section 6).
3. **The Claude plan.** The connector is most useful once the chapter has its Claude seats, and an owner of that plan has to add it.
4. **The domain's DNS.** Confirmed on 19 November 2026: `nucleate.app` is registered at Vercel and uses Vercel's nameservers, and a Worker's custom domain needs the whole domain on Cloudflare's nameservers. The domain holds only the link hub's records. The product owner moves it before story 1.5. Steps: `docs/PLAN.md`, section 8, step 6.
5. **The pilot targets** in the PRD, section 4, are proposals to confirm.
6. **The address real members use.** `dk.nucleate.app` is the preview for now, with demo data. If it becomes the pilot's address, the preview moves. Needed by Epic 12.
7. **Protecting `main`.** Settled on 20 November 2026. The product owner had chosen to stay on GitHub Free, where a private repository cannot be protected. He then moved the account to GitHub Pro and protected `main` with the ruleset "Protect main". GitHub now refuses a push to `main` for everybody, as the hooks do in every session. `pnpm protection` reports it.

## Proposed by the build session

Add entries here as: date, what, why, what else was considered, and whether the product owner agreed.

All of these are from 19 November 2026. The reasoning and the sources are in `docs/PLAN.md`.

| # | What | Why | Also considered | Product owner |
| --- | --- | --- | --- | --- |
| S1 | `main` was created once by the session, through GitHub, from the commit with the kit and the plan | The repository was empty and the kit arrived as a zip | The product owner creating it | Asked for it |
| S2 | A cloud environment `nucleate-app` for this repository. It reaches package registries, the documentation sites of the stack, Context7 and `dk.nucleate.app`, and nothing else | The default environment blocks vendor documentation, which the kickoff requires | An environment with open network access | Approved |
| S3 | Stories that need something from a later epic get a small real slice, never a stub. 4.3 is built after Epic 8 and 4.5 after Epic 6; they keep their numbers. Inside Epic 2, story 2.7 follows 2.1 and 2.6 comes before 2.5 | Otherwise those stories cannot pass in the written order | Keeping the order and stopping; reworking the backlog first | Agreed |
| S4 | The web app and the Worker run together under Vite with Cloudflare's Vite plugin. The environment is chosen when the app is built | One process, one address, hot reload. It is Cloudflare's current way | Wrangler's dev server next to Vite | Read in the plan before saying go |
| S5 | Worker tests use Cloudflare's Vitest plugin (the renamed Workers test pool). Each test makes its own chapter. Time is passed into the logic and alarms are fired by the test helper | Storage is now isolated per test file, not per test, and there is no documented controlled clock for alarms | The single-database fallback, which is not needed | Same |
| S6 | TypeScript 6.0, not 7.0 | The type-aware lint rules the standards rely on support TypeScript below 6.1 | Another linter with TypeScript 7 | Same |
| S7 | TanStack Router | Typed addresses and typed filters; each screen loads only its own code. The kit names no router | React Router | Same |
| S8 | Drizzle 0.45, the stable line. Move to 1.0 when it is stable and before any real data exists | 1.0 is a release candidate with a different migrations layout | Starting on the release candidate | Same |
| S9 | Playwright pinned to 1.63.0 | It matches the Chromium installed on cloud machines, where the install command must not be run | The newest version | Same |
| S10 | The connector uses Cloudflare's stateless handler and OAuth provider library. The library's token store (KV) holds nothing readable, and every tool call checks the member's grant in the chapter store | `McpAgent` is retired. KV is not EU-only and can take a minute to forget a token | `McpAgent`; writing OAuth ourselves | Same |
| S11 | Evidence videos are also saved as MP4. Criteria about a terminal or GitHub are proven on a plain evidence page that shows the real output. Screens are looked at with a project command that takes screenshots | WebM does not play on older iPhones. A browser test cannot film a terminal. A command works the same on any machine and costs less than driving a browser by hand | The two browser tool servers | Same |
| S12 | Email through Resend, behind the adapter. Local and preview never send | Cloudflare's own sending is in beta and needs a paid plan and Cloudflare DNS | Cloudflare Email Service; look again in Epic 12 | Same |
| S13 | Chapter stores, the directory and file storage are created in the EU. This covers stored data, not where a request is processed | That is what the platform offers below the Enterprise plan | None | Same |
| S14 | Code that is for the local app and the preview only is left out of the production build by one switch: the components page from story 1.2, the Worker's demo routes and the demo sign-in from story 1.3. In production the rule "each chapter on its own" then has no exception | The demo reset reaches every chapter. Where real chapters live, that code should not exist | Carrying the code everywhere and answering 404 in production | Settled by the orchestrator under B9 (questions Q26 and Q29) |
| S15 | A toast never takes a key from the page. One key, F8, moves the keyboard to Undo from anywhere on the screen; the toast names the key while the keyboard is in use. A toast's four seconds stop while the window is away, the pointer is on it or the keyboard is on it. When it leaves, the keyboard goes back to where it came from (`docs/DESIGN.md`, section 4) | The first build sent the next Tab to Undo and kept its own note of where the keyboard had been. That trapped the keyboard, lost its place on a window switch and took Tab from other controls (review of NA-14). Nobody can tab across a page in four seconds, so Undo needs a way of its own | Tab sent to the toast (the fault); toasts with Undo that stay until answered, which need a way to dismiss them by touch and change every screen; no key at all, which leaves Undo out of reach of the keyboard. F8 is what Radix UI's toast uses | Chosen by the builder of NA-14's fix pass. One constant and one line of text change the key; the time is one constant |
| S16 | Evidence videos are filmed and cut by the project itself, not by Playwright's recorder: the test keeps the browser's pictures of the page and the moment each caption was said, and ffmpeg cuts a 1280 by 720 video with a title card and captions drawn for the frame, as WebM and MP4. `pnpm e2e` therefore needs ffmpeg and ffprobe, which `pnpm app:doctor` checks | Playwright's recorder scales a caption with the window under test, so a caption over a phone-sized window could not be read on a phone, and it keeps the frame that arrived last, not the one taken last | Captions drawn in the page under test (the first build of story 1.3) | Settled by the orchestrator under B9, on the first review of story 1.3 |
| S17 | On the preview the demo sign-in asks for no token. It opens for demo people only and answers only a request from the preview's own page. What resets the demo data asks for a seed token that each deploy makes anew and keeps nowhere, and the preview has no route that lists what it holds | The product owner must be able to try the preview from his phone, and a token he had to carry would sit in a link or a message. Behind the door is demo data alone, in storage of its own, loaded afresh by each deploy | A token in a link in the pull request, as the plan first said; a code read in the Cloudflare dashboard; Cloudflare Access | Open: question Q32. Chosen meanwhile by the builder of story 1.5 |
| S18 | The evidence gallery is an R2 bucket and one function that reads it, both named `nucleate-app-evidence`, published from the build session. The preview is deployed by GitHub (answer A9). `docs/PREVIEW.md` | A cloud session cannot upload a site's files to Cloudflare, and it can put objects in R2 and create a Pages deployment that is one function, each with a plain request under the account's token. So the videos in the gallery are the files that were recorded and judged, and the gallery's address is one a session can reach and test | The bucket served by itself on a custom domain such as `evidence.nucleate.app`: no code at all, but one more address to allow, a DNS record, no page for an address that ends in a slash and no header that asks not to be indexed. The pages deployed by GitHub with the videos read from the bucket: nothing could be shown until GitHub ran | Chosen by the builder of story 1.5, within answer A9 |
| S19 | After an epic's pull request is merged, the acceptance job writes the board's change to a branch of its own, `accept/epic-<n>` (and `return/<key>` for a story returned after the merge): the newest `main` and one commit that holds the board alone. It says so in a comment on the merged pull request, with a link that opens that branch's pull request filled in. It pushes nothing to `main`, opens no pull request and merges nothing. A merge accepts from one branch, `epic/<n>-<the epic's title in small letters and dashes>`, in this repository. `docs/tracker/README.md` | `main` takes nothing but a checked pull request that a person opens (answers A10 and A11). The comment is where a person on a phone learns that something waits: GitHub sends no message about a run that passed, and shows its "recent pushes" banner to whoever pushed, which here is GitHub's own token. It costs the job the right to write on pull requests, with GitHub's own token | The run's summary alone, which nobody is told of; one branch for all pending changes, which a second change would have to rewrite under an open pull request; a branch per merge by pull request number, which leaves two branches for the same stories; any name that fits `epic/<n>-…`, as before, which lets a second branch of that shape accept an epic | Within answers A10 and A11. The comment, the names and the one-branch rule were chosen by the builder of story 1.5's fix pass |
| S20 | The connector's OAuth library keeps its records in the directory, in the table `connector_records`, not in KV as S10 said. The library asks for KV; it is handed the four calls it makes on its store over that table (`apps/worker/src/connector/records.ts`) | The directory is stored in the EU and answers with what was last written, so a used code, a withdrawn approval and a removed member stop at once without a second check in the chapter store. KV can promise neither. It also needs nothing new in the Cloudflare account and no new permission for the token in GitHub | A KV namespace, as S10 had it; writing the OAuth server ourselves | Not asked: the run was unattended. Question Q36 |
| S21 | The MCP server is the protocol's own SDK, `@modelcontextprotocol/server`, and its stateless handler. Cloudflare's `agents` package, which S10 and the plan named, is not installed | Since SDK version 2 Cloudflare's handler wraps the SDK's own, which runs on Workers as it is. What the wrapper adds needs Node's compatibility flag and eleven more dependencies. S10's point stands: stateless, no `McpAgent` | Cloudflare's `agents` 0.34 | Not asked: it changes nothing a person sees |
| S22 | A member's access is sent to two kinds of address only: Claude's own callback, `https://claude.ai/api/mcp/auth_callback`, and an app on the member's own device, which is what Claude Code is. Nothing else can register with the connector. Clients register themselves (Dynamic Client Registration); Client ID Metadata Documents are switched off | The connector is for Claude. A member who is talked into approving cannot send their access to another site. Registration is what can be tried on a builder's machine; the documents make the server fetch an address the client names, and are a second look for Epic 11 | Any https address, with the consent screen as the only guard; metadata documents now | Not asked: the run was unattended. Question Q37 |
| S23 | The consent screen says only what is checked: that an app asks, as whom the member answers, what the app will see and where its access is sent. The name an app gives itself is on no screen, and the consent screen is told nothing a client says of itself when it registers but the address the browser is sent on to, which no screen draws. The rule for names at registration stays (`packages/shared/src/app-name.ts`), so what is stored is fit for the day a screen shows verified names | Anybody can register a name without signing in, and nobody checks it. Three reviews each found another way for that name to pass for the screen's own words on the one screen where a member grants access | The name as the heading; between quotation marks; alone in a tag, and then giving the tag an edge that a contrast theme keeps and a boundary a screen reader announces | The product owner chose it on 21 November 2026: answer A17. A name can come back in Epic 11, once names are verified |
