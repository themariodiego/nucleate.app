# nucleate.app build kit

Everything a Claude Code session needs to build and test nucleate.app: the prompt to start from, the product documents, the backlog, and the harness from the Claude Code workshop (skills, subagents, hooks, a board). The session writes the app, story by story.

## Run the app

With Node 22.18 or newer and pnpm 10:

```sh
pnpm app:setup   # installs, writes local settings, loads the demo chapters Alpha and Beta
pnpm dev         # the app and its API on http://localhost:5173
```

The building blocks of the interface, in the Nucleate look, are on one page: http://localhost:5173/components.

If something is missing, `pnpm app:doctor` says what and how to fix it. The other commands are in `docs/ENGINEERING.md`, section 6.

## Set up a new chapter

Follow the [Chapter setup guide](docs/CHAPTER_SETUP.md) to bring a new chapter workspace live with its first lead invited and starter content ready to edit—either in ~5 minutes on a shared deployment or in under 30 minutes on your own Cloudflare account, with every account, setting and cost listed.

Prepared 19 November 2026 for Mario Alzamora Fernández, Nucleate Denmark.

**Since the kit was written:** the build runs in Claude Code cloud sessions, not on a Mac. Where this page says "your Mac" or "your terminal", `docs/ORCHESTRATION.md`, section 11, says what happens instead. The five steps below were done differently and are finished: the plan is `docs/PLAN.md`.

## Start in five steps

1. **Create a private GitHub repository** called `nucleate-app` and clone it to your Mac.
2. **Unzip this kit into it** from the terminal, so the hidden folders (`.claude`, `.mcp.json`, `.gitignore`) come along and `CLAUDE.md` sits at the top level:
   ```sh
   cd nucleate-app
   unzip ~/Downloads/nucleate-app-build-kit.zip -d .
   git add -A && git commit -m "Add the build kit" && git push -u origin main
   ```
3. **Protect `main`** in the repository's settings: require a pull request, require status checks once they exist, and do not allow force pushes. This is what makes "only you accept" true on GitHub's side. The settings are listed under "Protect `main`" below.
4. **Check your tools:** Node 22 or newer, pnpm 10 or newer, the GitHub CLI signed in (`gh auth status`), and Claude Code up to date.
5. **Start the session** from the repository's top folder:
   ```sh
   claude --permission-mode plan
   ```
   Approve the three tool servers when asked (Context7, Playwright, Chrome DevTools). Check `/model` says `fable` and `/effort` says `xhigh`. Then type:
   ```
   Read KICKOFF_PROMPT.md and follow it.
   ```

The session reads everything, checks your machine, writes `docs/PLAN.md` and stops with questions. Nothing is built until you say go.

## Your part

| When | What you do |
| --- | --- |
| After the plan | Read the two-minute summary, answer the questions, say go |
| During an epic | Nothing, unless `docs/STATE.md` lists something under "Needs a human" |
| At each epic's pull request | Open it on your phone. Try the preview, watch the videos. Merge to accept, or comment `send back NA-<number>: <reason>` to return one story |
| After you merge | GitHub answers on the pull request with a link. Open it, press **Create pull request** and, when its check is green, **Merge pull request** |
| When asked a question | Pick an option |

**Where to look.** Each epic's pull request names both addresses.

- The preview, with demo data only: https://demo.nucleate.app. Press "Try it with demo data" and choose a person. It shows the newest epic branch, and exists from the first deploy on, which is the merge of story 1.5 into its epic branch.
- The evidence videos, a page for each story: https://nucleate-app-evidence.pages.dev.
- The board, with a "watch" link for every story that has videos, and under each epic what waits for you: `docs/tracker/board.md`.

**What a merge does.** Merge an epic's pull request with a merge commit, and GitHub marks every story of that epic that waits for acceptance Done under your name. `main` takes nothing but a pull request that you open, so that change to the board waits on a branch of its own, `accept/epic-<number>`, and GitHub says so in a comment on the pull request you merged, with a link. Press the link, press **Create pull request**, and when its check is green, **Merge pull request**. Two presses for each epic, and nothing merges by itself. Until you have, the board on `main` still shows those stories as waiting.

**What a comment does.** `send back NA-14: the reason`, as a comment of its own on the epic's pull request, returns that story to In Progress with your reason as the builder's to-do list, and GitHub answers on the pull request. While the pull request is open there is nothing more to do. On one you have merged already, the return waits on a branch `return/na-14`, with a link, as an acceptance does. A comment that starts with "send back" and is not the whole command returns nothing: the run fails, and GitHub's message about it says why.

**Not yet on Epic 1's pull request.** GitHub starts a workflow for a comment only from the copy on `main`, and `main` gets this workflow with the merge of Epic 1. Until then a `send back` comment on Epic 1's pull request does nothing at all, and nothing tells you so: tell the session what to return instead. The merge of Epic 1 is the first time GitHub runs the accepting job for real. GitHub's documentation says it runs from the merged work, so it should; nothing before that merge can try it.

`docs/tracker/README.md`, under "Acceptance from GitHub", says what happens in the less usual cases and what to press when something goes wrong.

You can always accept a story yourself, without GitHub:

```sh
node scripts/board.mjs accept NA-13 --author "Your name"
```

Type it in your own terminal, or in Claude Code with `!` in front. The session cannot run it for you. That is on purpose.

To change a story, an epic or the PRD yourself with Claude's help, start that session with `NUCLEATE_PO_EDIT=1 claude`. Without it, a hook keeps the stories read-only so that builders cannot adjust the target they are aiming at.

## What you will need along the way

The session tells you when, with exact steps. Roughly:

- A Cloudflare account, an API token for the preview, and the DNS move that lets the preview's address point at it (Epic 1).
- The current brand kit from the HQ shared drive, unzipped into `brand/nucleate/` (Epic 1).
- An email provider key for the preview (Epic 2).
- You, adding the preview connector in Claude (story 1.6, and once more after the preview moved to `demo.nucleate.app` on 24 November 2026: `docs/PREVIEW.md`, section 1), and later an owner of the Claude plan adding the real one (Epic 11).
- A Slack webhook address for a test channel (Epic 11).
- Before real members: HQ's agreement on the name, logo, typeface and data responsibility, and the production setup (Epic 12).

Never paste a production key into the session.

## What is in the kit

```
KICKOFF_PROMPT.md        the prompt the session starts from
CLAUDE.md                the short project memory every session loads
DECISIONS.md             what was decided, by whom, why, and what is open
docs/
  INDEX.md               every document and the question it answers
  CONTEXT.md             the chapter, its goals, how the product owner decides
  prds/                  the PRD with requirement IDs
  epics/  stories/       12 epics, 72 stories, 236 acceptance criteria
  ARCHITECTURE.md  ENGINEERING.md  DESIGN.md  GAMIFICATION.md
  TEST_STRATEGY.md  SECURITY_PRIVACY.md  ORCHESTRATION.md
  UAT_SCRIPT.md  CHAPTER_SETUP.md
  STATE.md               where the build stands and what needs you
  tracker/               the board (board.json, board.md, how-to)
  handoff/ reviews/ gates/ spikes/
  design-refs/           your three reference images (kept out of git)
brand/nucleate/          the Nucleate logo, black and white
scripts/board.mjs        the board
.github/workflows/       what GitHub runs: the checks, the deploy of the preview, acceptance
.claude/
  settings.json          model, effort, permissions, hooks
  skills/                implement, implement-story, review-pr, qa-evidence, epic-gate
  agents/                builder, code-reviewer, design-reviewer, qa, security-reviewer, explorer
  hooks/                 guard-bash, guard-files, log-bash, session-start
.mcp.json                Context7, Playwright, Chrome DevTools
```

## What the hooks guarantee

`CLAUDE.md` asks. The hooks decide. No session started in this repository can:

- read `.env`, `.dev.vars`, key files or saved sign-ins
- push to `main`, force push, or merge or approve a pull request
- move a ticket to Done, or act as product owner on the board
- edit the PRD, the epics or the stories
- run a production deploy, change secrets, or touch any Cloudflare environment but the preview
- edit the hooks or the settings themselves

Every shell command is logged to `.claude/logs/bash.log`.

## Protect `main`

The hooks hold for sessions started in this repository. Protection on GitHub holds for everybody: with it, a change pushed straight to `main` is refused, and a pull request can be merged only when its checks have passed.

`main` has been protected since 20 November 2026, by a branch ruleset named "Protect main". GitHub protects a private repository only on a paid plan, which for a personal account is GitHub Pro. If the plan ever goes back to Free, the rules stop holding, and a push to `main` is again refused by the hooks of a build session and by nothing else.

The ruleset is in the repository's **Settings**, under **Rules**, then **Rulesets**. These are its settings, and what to choose if it ever has to be made again:

- Enforcement status: **Active**
- Bypass list: nobody
- Target branches: **Include default branch**
- **Restrict deletions**
- **Require a pull request before merging**, with 0 required approvals. You are the only person here, and nobody can approve a pull request of their own
- **Require status checks to pass**, with the check `Checks`. That is the job of `.github/workflows/checks.yml`, which runs lint, types, the unit and worker tests, the database check, the backlog check and the browser tests on every pull request
- **Block force pushes**

It is a ruleset and not classic branch protection because anyone who can read the repository can read which rules apply to a branch, so a script can say whether they are on:

```sh
pnpm protection
```

It asks GitHub and reports each of the four rules as on or off. It ends with code 0 when all four are on, 1 when not, and 2 when GitHub could not be asked. A rule counts only while the ruleset is active: GitHub leaves out the rules of one that is not. The script does not see the bypass list, which GitHub shows only to someone who may change the ruleset, and says so under its verdict: look at that list yourself, on the ruleset's page.

The ruleset on GitHub also has **Restrict creations** switched on. It changes nothing while `main` exists, and the script does not ask for it.

## If something goes wrong

- **The session stops or runs out of usage.** Start a new one and type `Read docs/STATE.md and carry on.` The board and the state file hold everything.
- **A hook blocks something you want.** If you agree it should be allowed, change the hook yourself. Agents cannot.
- **A story keeps bouncing.** After two send-backs it is marked "Needs a person". Read the ticket (`node scripts/board.mjs show NA-<number>`), then either clarify the story or tell the session what to do.
- **You disagree with a decision in the kit.** Tell the session. It is told to push back on the kit too.
