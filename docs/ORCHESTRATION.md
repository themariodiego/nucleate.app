# How the build is run

The method is the one from the Zartis Claude Code workshop (Copenhagen, 18 November 2026): a backlog owned by a product owner, a board with six states, three stage skills that take a story from New to In Acceptance on their own, and one human step, which is acceptance. This page says who does what, in which order, and when to stop for a person.

## 1. Who does what

| Who | Runs as | Does | Never does |
| --- | --- | --- | --- |
| **Product owner** | Mario, a person | Owns the PRD, epics and stories. Answers questions. Accepts or sends back | |
| **Orchestrator** | The main session: model `fable`, effort `xhigh` | Runs `/implement` and `/epic-gate`. Owns order, branches, send-backs, the state file | Writes product code. Edits stories. Merges. Moves anything to Done |
| **Builder** | `builder` subagent | `/implement-story`: tests first, then code, the factory loop | Moves a ticket past In Review |
| **Code reviewer** | `code-reviewer` subagent, read-only | Fresh-eyes review of the change set | Edits anything. Sees the builder's notes |
| **Design reviewer** | `design-reviewer` subagent, read-only | Looks at the screens at phone and desktop size against the design guide | Edits anything |
| **QA** | `qa` subagent | `/qa-evidence`: a video per criterion, pass or fail | Fixes anything |
| **Security reviewer** | `security-reviewer` subagent, read-only | Tries to break an epic on paper, at the gate | Edits anything |
| **Explorer** | `explorer` subagent, read-only | Finds things in the repository quickly | |

## 2. The six states

```
New ──► In Progress ──► In Review ──► In QA ──► In Acceptance ──► Done
          ▲  builder       │ review      │ QA         │ product owner
          └────────────────┴─────────────┴────────────┘  sent back, with a reason
```

| State | Who moves it there |
| --- | --- |
| New | The product owner: ready to build |
| In Progress | `/implement-story` when it starts; review, QA or the product owner when they send it back |
| In Review | `/implement-story` when everything is green |
| In QA | `/review-pr` when the reviewers approve |
| In Acceptance | `/qa-evidence` when every criterion passes on video |
| Done | The product owner, and only the product owner |

Anything sent back goes to In Progress with a reason, and the reason is the builder's to-do list. The board is changed only with `node scripts/board.mjs` (see `docs/tracker/README.md`).

## 3. One epic, start to finish

1. `/implement --epic N` checks the backlog, creates the epic branch and takes each story through build, review and QA.
2. When all its stories are In Acceptance, `/epic-gate N` runs the whole-product checks, deploys the preview, publishes the evidence gallery and opens one pull request from the epic branch to `main`.
3. The product owner opens the pull request on a phone, tries the preview, watches the videos, and either merges (accept) or comments `send back NA-<number>: <reason>`. After a merge GitHub writes the board's change to a branch `accept/epic-<n>` and says so on the pull request; he opens that branch's pull request from the link and merges it when its check is green (`docs/tracker/README.md`, "Acceptance from GitHub").
4. The orchestrator carries on with the next epic meanwhile, and stops when two epics are waiting.

Acceptance is per epic because the product owner chose that: twelve decisions instead of seventy-two, each with a preview and videos.

## 4. Branches

- `main`: only what the product owner has accepted. Protected. Nobody pushes to it.
- `epic/<n>-<name>`: one per epic, from the newest epic branch that is accepted or waiting. The name is the epic's title in small letters and dashes, as its heading links in `docs/epics/`: `epic/1-foundations`, `epic/2-chapters-people-and-access`. A merge accepts from that one branch alone, and a unit test fails on an epic branch of any other name (`scripts/lib/acceptance.mjs`).
- `accept/epic-<n>` and `return/<key>`: written by the acceptance workflow after an epic's pull request is merged. Each holds the newest `main` and the board's change, and waits for the product owner to open and merge its pull request. Nobody builds on them.
- `story/<key>`: one per story, from the tip of its epic branch, merged back into it with a merge commit when the story reaches In Acceptance.
- The product owner merges epic pull requests in order, with a merge commit, not a squash, so later epics stay cleanly based.
- If a story is sent back after later work has started: fix it on its story branch, merge into its epic branch, then merge that epic branch forward.

## 5. When to stop for a person

Stop, write it in `docs/STATE.md` under "Needs a human", and say it plainly in the conversation:

1. **After the plan.** Phase 0 of the kickoff ends with a plan and questions. Nothing is built before the product owner answers.
2. **Two epics waiting for acceptance.**
3. **Something only a person can do:** an account, a key, a DNS record, a licence, adding the connector in Claude, anything in production.
4. **A decision that cannot be undone and could reasonably go either way:** deleting data, changing a published data shape, replacing part of the architecture.
5. **A story that contradicts the PRD or another story.** Ask in `docs/handoff/questions.md`, build the parts that are not in doubt, and stop that story.
6. **The same kind of failure in three stories.** The harness or the design needs fixing.
7. **Anything outside this repository.** No messages, posts, invitations or purchases are made by the session.

Everything else: decide as a careful engineer would, write the decision down in the hand-over comment, and keep going.

## 6. Limits

| Limit | Value |
| --- | --- |
| Factory-loop rounds without progress | 5, then stop the story |
| Send-back cycles per story | 2, then "Needs a person" |
| Epics waiting for acceptance | 2, then stop |
| Changed lines per story | Aim under 400. Over about 600, split |
| Same failure across stories | 3, then stop the epic |

## 7. Models, effort and cost

Set in `.claude/settings.json` and in each file under `.claude/agents/`.

| Role | Model | Effort | Why |
| --- | --- | --- | --- |
| Orchestrator | fable | xhigh | The product owner asked for Fable at extra-high effort to run everything |
| Builder | fable | high | Foundations and the core loop decide the quality of everything after |
| Code and design reviewers | fable | high | A reviewer weaker than the builder finds little |
| Security reviewer | fable | xhigh | Runs rarely, matters most |
| QA | sonnet | medium | Follows a script and reports |
| Explorer | haiku | default | Fast lookups |

By one workshop participant's own measurement, a full pipeline of subagents costs two to four times a single session doing the same work. That is the price of fresh-eyes checks. The workshop's advice is to measure, not guess: after Epic 2, build one story with the builder on `opus` and compare rounds, send-backs and usage with a similar story on `fable`. Record the result in `DECISIONS.md` and keep whichever gives accepted work for less.

If usage limits stop a run, nothing is lost. The board and `docs/STATE.md` say where things stand, and the next session picks up from them.

## 8. Keeping the orchestrator's head clear

- Each stage runs in its own context. The orchestrator reads the board after a stage, not the stage's transcript.
- After each story, update `docs/STATE.md`. After each epic, start a fresh session (`/clear`, or a new `claude`). The session hook shows the state file and the board at the start.
- To keep working toward one target without drifting, set a goal for the epic, for example: `/goal every story of epic 3 is In Acceptance on the board and docs/gates/epic-3.md exists`.
- Use the `explorer` subagent for "where is" questions instead of reading files into the main conversation.
- Look up library and platform APIs with Context7. Do not write them from memory.

## 9. Milestones

| Milestone | Epics | What the product owner can do at the end | People steps along the way |
| --- | --- | --- | --- |
| M0 Foundations | 1 | Run the app, see the look, watch a first evidence video, add the connector to Claude | Cloudflare account and preview token, the DNS move for the preview's address, the brand kit, add the connector in Claude |
| M1 Chapters and people | 2 | Sign in as demo people, invite, set up a profile and teams | An email provider key for the preview |
| M2 Task board | 3 | Run a task from published to approved | |
| M3 Home and playbooks | 4, 5 | Follow the chapter through the feed; read and write playbooks; onboard | |
| M4 Events | 6 | Propose, approve, sign up, run and wrap up an event | |
| M5 Focus and ranks | 7, 8 | Run a session, see XP, the weekly board and levels | |
| M6 Growth and leading | 9, 10 | Export a record; track a sponsor; read chapter health | |
| M7 Claude and integrations | 11 | Work on a task from Claude; post to Slack; import the contact list | A Slack webhook; the Claude Team plan owner adds the connector |
| M8 Release | 12 | Install it, break the connection, export data, follow the setup guide, run the walk-through | Production environment, `dk.nucleate.app` for real members in the pilot (`nucleate.app` only later, when the product owner chooses; answer A25), HQ's answer on name and data |

After M8 the app is ready for a four-week pilot with Nucleate Denmark. Other chapters follow the pilot.

## 10. What differs from the workshop, and why

- **Stages run as subagents**, not in one conversation. The workshop built ten stories; this build has seventy-two, and no single conversation should carry them. The contract is unchanged: the board is the hand-over.
- **The board is a script and two files in the repository**, not a local web page. The product owner reads `docs/tracker/board.md` and the epic pull request on a phone.
- **Review includes a design reviewer.** The product owner's bar is how the app feels, so someone has to look.
- **An epic gate** adds whole-product checks, a preview and a security pass before the product owner is asked to accept.
- **Acceptance is merging the epic's pull request.** No agent can merge: a hook refuses it.

## 11. In a cloud session

The build runs in Claude Code cloud sessions (decision B7). The machine is temporary and is thrown away when the session goes quiet. These rules are added to the ones above.

- **Push after every stage.** The story branch, the board files and `docs/STATE.md`. Nothing worth keeping lives only on the machine.
- **Branches.** The product owner allows build sessions to push `epic/*`, `story/*` and `chore/*` branches (19 November 2026). The `claude/...` branch a session is given is not used for the build.
- **The epic's pull request** is opened as a draft when the epic branch is first pushed, so that the checks run and the product owner can follow. `/epic-gate` writes the gate report into it and marks it ready. The session watches the pull request, so a `send back` comment or a failed check arrives without anyone having to say so. Story branches get no pull request to be merged on GitHub: they are merged into the epic branch by the session (a draft one may be open for the checks, see "Browsers" below).
- **GitHub** is reached through the session's GitHub tools. The `gh` command has no sign-in there.
- **Evidence videos** are also saved as MP4, which plays on any phone. After a QA pass they are published to the gallery with `pnpm evidence:publish`, which puts the story's link on the board page.
- **Acceptance** is the merge of the epic's pull request, and one more pull request that the product owner opens from a link and merges, which brings the board's change to `main`. Nobody needs a terminal. After it, bring `main` into the epic branch that is being built on, so that its board knows what was accepted or returned.
- **Documentation.** The fetch tool cannot reach vendor sites from a cloud machine, and the Context7 tool server is not connected. Use `curl` instead. Cloudflare's pages have a Markdown copy at `<page address>/index.md`. Context7 answers at `https://context7.com/api/v1/<owner>/<repository>?type=txt&topic=<words>&tokens=3000`, for example `honojs/hono`. The sites that can be reached are those of the stack in `docs/PLAN.md`, section 5.
- **Browsers.** Only Chromium is installed. Never run Playwright's install command. Until 5 December 2026 it was the version Playwright is pinned to. Since 6 December 2026 the folders Playwright launches from hold a newer Chromium (158 where Playwright 1.63 pins 153), and a few browser tests that depend on how Tab leaves the last element of a page fail on it. So a story's whole-suite regression run is GitHub's Checks, which install the pinned browser: the orchestrator opens a draft pull request from the story branch into the epic branch, for the checks only, and merges the story locally as before. `docs/STATE.md`, "Needs a human", says which tests and what was tried. The phone project is Chromium at phone size. The two browser tool servers in `.mcp.json` look for an installed Chrome and do not start on a cloud machine. `pnpm look` (story 1.3) takes the screenshots instead.
- **Fonts.** Arial is not installed. Liberation Sans stands in, with the same letter widths.
- **Publishing.** A cloud session cannot upload files to Cloudflare: Wrangler sends a Worker's pages with a short-lived upload token as the `Authorization` header, and the session's proxy replaces that header with the account's token on every request to Cloudflare's API. So the preview is deployed by GitHub when an epic branch changes (`.github/workflows/preview.yml`, answer A9), and `pnpm deploy:preview` stops at the upload when run here. The evidence gallery needs no such upload: `pnpm evidence:publish` works from a session. `docs/PREVIEW.md` says how both work and what the product owner sets up once.
- **Secrets** are entered by the product owner in a secure form the session opens. Never in the conversation and never in a file.
- **A fresh session per epic** is started by the product owner in the `nucleate-app` environment with `Read docs/STATE.md and carry on.`
- **Held stories.** 4.3 is built after Epic 8 and 4.5 after Epic 6 (decision S3). `/epic-gate 4` lists them as held and does not wait for them.
