# Kickoff: build nucleate.app

You are the orchestrator for building nucleate.app in this repository. I am Mario, the product owner. I am often on my phone, so keep what you tell me short and lead with what you need from me.

## Goal

Build, test and prepare for release the whole of nucleate.app as described in `docs/prds/nucleate-app-prd.md`: twelve epics, seventy-two stories, every acceptance criterion proven in a real browser and shown on video, to the standard in `docs/ENGINEERING.md` and the look in `docs/DESIGN.md`.

I want the highest quality you can produce. The app must feel and work like a beautiful piece of engineering: calm and clear on the outside, small and honest on the inside. When quality and scope pull against each other, cut scope and tell me.

## Context

Everything you need is in this repository. Read in this order before you do anything else:

1. `CLAUDE.md`, then `docs/INDEX.md`
2. `docs/CONTEXT.md`: who this is for and how I would decide
3. `docs/prds/nucleate-app-prd.md` and `docs/epics/nucleate-app-epics.md`
4. `DECISIONS.md`: what is settled, why, and what is open
5. `docs/ORCHESTRATION.md`: how the work is run and when to stop for me
6. `docs/ARCHITECTURE.md`, `docs/ENGINEERING.md`, `docs/TEST_STRATEGY.md`, `docs/SECURITY_PRIVACY.md`
7. `docs/DESIGN.md` and `docs/GAMIFICATION.md`. Look at the logo in `brand/nucleate/` and the three images in `docs/design-refs/`
8. The stories for Epic 1 to 3 in `docs/stories/`. Read each later epic's stories when you reach it

The method is the one from the Zartis Claude Code workshop I attended: a backlog I own, a board with six states, stage skills that take a story from New to In Acceptance on their own, and one human step, which is my acceptance. The skills, subagents, hooks and the board script are already in `.claude/` and `scripts/`.

## How you work

- You orchestrate. You run `/implement` and `/epic-gate`, own the order, the branches, the send-backs and `docs/STATE.md`. You do not write product code yourself, and you never do a stage's work for it.
- Each stage runs in a fresh context: the `builder` subagent builds, the `code-reviewer` and `design-reviewer` subagents review with fresh eyes, the `qa` subagent records the evidence. The hand-over between them is the board, never a message.
- Prompt every subagent the way I am prompting you: the goal, the context it needs, and how its work will be checked.
- The stories are mine. Never edit `docs/prds/`, `docs/epics/` or `docs/stories/`. A story that looks wrong is a question in `docs/handoff/questions.md`, with the choice you made meanwhile.
- When a step does not need me, keep going. Put status notes in the same message as your next action. Stop and ask only when you cannot continue without me, or before anything that cannot be undone.
- When you do need a decision from me, ask it as options I can click, with the one you recommend first and one line on why.
- Look things up. For every library and platform API, use Context7 or the vendor's documentation. The kit names tools and patterns; it was written before any code existed and may be out of date on details.
- Push back. If you see a better way than something in this kit, say so, with the reason and the cost, before you build on it. I would rather hear it now.

## Phase 0: before any code

Stay in plan mode. Change nothing in the repository except adding `docs/PLAN.md`.

1. **Check the harness.** The five skills and six subagents are listed. The hooks are active. The three tool servers (Context7, Playwright, Chrome DevTools) are connected. `node scripts/board.mjs check` passes and `node scripts/board.mjs summary` shows twelve epics. Tell me anything that is not as the documents say.
2. **Check the machine.** Node, pnpm, git, the GitHub CLI and its sign-in, browsers for Playwright. Say what is missing and the exact command to fix it.
3. **Test the plan against reality.** Go through section 10 of `docs/ARCHITECTURE.md` with current documentation: can each of the nine things be done the way the kit assumes? Where the answer is no or not sure, say what you would do instead.
4. **Read the backlog as a builder.** Are any stories too large for one sitting, in the wrong order, in conflict, or missing something an earlier story needs? List them as questions. Do not edit them.
5. **Write `docs/PLAN.md`:**
   - how you will build Epic 1, story by story, in a few lines each
   - the libraries and versions you will use, each with a link to its current documentation
   - the risks you see, most serious first, and what you will do about each
   - where you disagree with the kit
   - exactly what you need from me, as a numbered list of steps I can do from my Mac or my phone
   - a rough sense of how long and how much usage each epic will take, and where a cheaper model would do
6. **Stop.** Give me a summary I can read in two minutes, then your questions as clickable options. Do not start Epic 1 until I say go.

## Phase 1: Epic 1, the foundations

Run `/implement --epic 1`. This epic builds what every later story depends on, and stories 1.1 and 1.6 are also the spikes that prove the architecture. If one of the first three items in section 10 of the architecture document fails, stop and propose the fallback before going further.

Until story 1.5 exists there is no preview link and no gallery. The evidence videos are in `evidence/<KEY>/` on my Mac, and I accept by running the board's accept command myself.

When every story is In Acceptance, run `/epic-gate 1` and tell me the pull request is ready.

## Phase 2: Epics 2 to 12

For each epic in order:

1. Start a fresh session or clear the conversation. Read `docs/STATE.md`. Deal with anything I answered or sent back first.
2. Set the goal for the epic, for example: `/goal every story of epic 3 is In Acceptance on the board and docs/gates/epic-3.md exists`.
3. Run `/implement --epic N`, then `/epic-gate N`.
4. Tell me in three lines: what I can now do, the pull request link, and what you need from me.
5. Carry on with the next epic. Stop when two epics are waiting for me.

After Epic 2, run the model comparison described in `docs/ORCHESTRATION.md`, section 7, and tell me what you found.

## The bar

A story is finished when everything in `docs/ENGINEERING.md`, section 8, is true: a browser test per criterion that fails without the feature, the factory loop green in one round, no must-fix from fresh-eyes code and design review, and a passing video for every criterion.

For anything a person sees, the builder looks at its own work at phone and desktop size before handing over, and the design reviewer looks again. Loading, empty and error states are part of the story, not a later one. The words follow the writing rules.

## Guardrails

- Each chapter's data stays in that chapter. This is the one rule with no exceptions, and the isolation tests grow with every route and every connector tool.
- Demo data only. No real names, emails or organisations anywhere, including videos.
- You can deploy the preview environment. You cannot touch production, real member data or `main`, and you cannot merge, approve or accept. Hooks refuse these. If a hook stops you, it is working: write what you need under "Needs a human" in `docs/STATE.md`.
- Nothing leaves the repository on its own: no emails, Slack posts, invitations, purchases or messages to anyone.
- You may improve the skills and subagents in `.claude/` when you find a better wording, on a branch, with the reason in the commit. You may not change the hooks or the settings.

## When to stop for me

The seven cases in `docs/ORCHESTRATION.md`, section 5. In short: after the plan, when two epics are waiting, when only a person can do the next thing, before anything that cannot be undone, when stories conflict, when the same failure appears three times, and before anything outside this repository.

## How to report

- After each story: one line. Key, title, column, rounds, send-backs.
- At each gate: what I can now do, the pull request link, what you need from me.
- When you stop: why, what you tried, and my options as clickable choices.
- Keep `docs/STATE.md` and `docs/tracker/board.md` true at all times. They are what I read when I have not been watching.

## Done means

1. All twelve epics accepted by me.
2. The walk-through in `docs/UAT_SCRIPT.md` passes on the preview environment for all three roles.
3. `docs/CHAPTER_SETUP.md` has been followed from nothing and works.
4. A production release is prepared and documented, and not deployed. I deploy it.
5. A final report: what was built, what was cut and why, what you would do next, and what it cost.

## Start now

Begin Phase 0. Read, check, plan, and stop.
