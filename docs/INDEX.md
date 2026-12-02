# Documentation index

Start here. Read the document that answers your question, not all of them. Keep this list true: a new document gets a line, a removed one loses it.

## What we are building

| Document | Answers |
| --- | --- |
| `docs/CONTEXT.md` | Who is this for, and how would the product owner decide? |
| `docs/prds/nucleate-app-prd.md` | What must the app do? Requirement IDs (R, N, NF) |
| `docs/epics/nucleate-app-epics.md` | The twelve epics, their order and their stories |
| `docs/stories/nucleate-app-epic-<n>-stories.md` | Each story and its acceptance criteria. Owned by the product owner |
| `docs/GAMIFICATION.md` | Exact rules for sessions, XP, the leaderboard, levels and perks |
| `DECISIONS.md` | What was decided, why, and what is still open |

## How it is built

| Document | Answers |
| --- | --- |
| `docs/ARCHITECTURE.md` | The shape of the system, the data, permissions, sign-in, the connector, environments |
| `docs/ENGINEERING.md` | The quality bar, code rules, budgets, commands, definition of done |
| `docs/DESIGN.md` | Brand rules, tokens, components, screens, wording, accessibility |
| `docs/TEST_STRATEGY.md` | Which test goes where, how browser tests are written, demo data |
| `docs/SECURITY_PRIVACY.md` | Threats, privacy rules, what always gets a security review, what the Cloudflare token in GitHub can do |
| `docs/PREVIEW.md` | How the preview and the evidence gallery are published, what the product owner sets up in GitHub and Cloudflare once, where he reads the code that opens the preview's demo page, how sign-in by link and invitations are tried there in its demo inbox, what the preview's move to `demo.nucleate.app` changed and what a person does once after it, what exists in the Cloudflare account |

## How the work is run

| Document | Answers |
| --- | --- |
| `KICKOFF_PROMPT.md` | The instructions the build session starts from |
| `docs/PLAN.md` | What was checked before any code, what it changed, and what the product owner has to do |
| `docs/ORCHESTRATION.md` | Roles, the six states, branches, when to stop for a person, limits, models |
| `docs/tracker/README.md` | How to read and change the board |
| `docs/tracker/board.md` | Where every story stands (generated; read it on a phone) |
| `docs/STATE.md` | Where the build is right now and what needs a person |
| `docs/handoff/questions.md` | Open questions for the product owner, with the choice made meanwhile |
| [Epic 6 event integration staging](handoff/epic-6-events-integration.md) | Which combined proposal, registration and crew revision passed the member checks and migration replay |
| `docs/reviews/` | One review file per story |
| `docs/gates/` | One gate report per epic |
| `docs/spikes/` | What was learned from the Epic 1 spikes |

## For people

| Document | Answers |
| --- | --- |
| `README.md` | What this repository is and how to start |
| `docs/UAT_SCRIPT.md` | The walk-through before real members use the app |
| `docs/CHAPTER_SETUP.md` | How another chapter starts its own workspace |

## Reference material (not instructions)

- `brand/nucleate/`: logo files. Add the brand kit and licensed fonts here.
- `docs/design-refs/`: the product owner's three reference images. Kept out of git. `docs/design-refs/NOTES.md` says in words what they show, for sessions that do not have the images.
