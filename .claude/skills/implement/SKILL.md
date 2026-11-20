---
name: implement
description: Take stories from the board to In Acceptance with no human in between. Checks the backlog, then runs implement-story, review-pr and qa-evidence for one story, or for every open story of an epic, then opens the epic for acceptance.
argument-hint: "[story key | --epic N]"
---
# Implement (the orchestrator)

Runs the three stage skills for one story, or for a whole epic, **without stopping for approval between them**. The tests, the review and the QA evidence are the checks. The only human step is acceptance. Usage: `/implement [KEY]` or `/implement --epic N`.

This skill owns only the order, the backlog check, the branches and the send-back cycles, never a stage's own work. You are the orchestrator: you do not write product code yourself.

Each stage runs in a fresh context so that no story fills this conversation and no stage marks its own homework:
- **build:** the `builder` subagent runs `/implement-story <KEY>`
- **review:** you run `/review-pr <KEY>`, which starts the fresh-eyes reviewers
- **QA:** the `qa` subagent runs `/qa-evidence <KEY>`

Tell each one the run is **unattended**. What a stage hands over is on the board, not in a message to you: read the ticket after each stage.

## References
- `reference/handoff-check.md` (in this skill's folder): step 0, the backlog check.
- `docs/tracker/README.md`: reading the board and commenting.
- `docs/ORCHESTRATION.md`: branches, limits and when to stop for a person.

## Step 0: preflight (once per run)
1. Check that `implement-story`, `review-pr` and `qa-evidence` exist and can be run, and that the `builder`, `code-reviewer`, `design-reviewer` and `qa` subagents are listed. If one is missing, stop and say which.
2. Run the backlog check in `reference/handoff-check.md`. A **failure** stops the run: list every failure and change nothing. **Warnings** are listed and the run goes on.
3. `pnpm app:doctor` passes and the local app starts. From Epic 1 story 1.1 onward this is a hard requirement; before it exists, say so and go on.
4. Read `docs/STATE.md` and `docs/handoff/questions.md`. If the product owner answered a question or sent a story back, that comes first.

## Step 1: pick the stories
- **A key** (`/implement NA-17`): that story. If it is In Acceptance or Done, stop and say so.
- **`--epic N`**: every story of epic N that is **New** or **In Progress**, in story order.
- **Nothing:** the first **New** story on the board, in story order.

Epics run in order. Do not start an epic while **two** earlier epics are still waiting for acceptance: stop and tell the product owner what is waiting for them.

## Step 2: branches
- The epic branch is `epic/<n>-<the epic's title in small letters and dashes>`, exactly as the epic's heading links in `docs/epics/` (Epic 1 Foundations is `epic/1-foundations`). The acceptance workflow accepts from that one name only, and a test turns the checks red for an epic branch of any other name (`docs/tracker/README.md`, "Acceptance from GitHub"). It is created from the newest epic branch that is accepted or waiting for acceptance (or from `main` for Epic 1).
- Each story gets `story/<key>` from the tip of its epic branch. When a story reaches In Acceptance, merge its branch into the epic branch with a merge commit and push the epic branch.
- In a cloud session (`docs/ORCHESTRATION.md`, section 11): push the story branch with the board files after every stage, not only at the end, and open the epic's pull request as a draft when the epic branch is first pushed. Watch that pull request.
- Nothing is ever pushed to `main`, and you never merge a pull request. A hook refuses both.

## Step 3: run each story
For each story, in order:
```
builder: /implement-story <KEY>   → In Review    (or stopped: leave it, report, go to the next story only if it does not depend on this one)
you:     /review-pr <KEY>         → In QA        (or back to In Progress: a send-back)
qa:      /qa-evidence <KEY>       → In Acceptance (or back to In Progress: a send-back)
```
- **Evidence before the gallery exists:** when QA passes a story and `pnpm evidence:publish` is not there yet, send the product owner that story's videos as MP4. They are not in git and do not outlive the machine.
- **Send-back:** when review or QA sends a story back to In Progress, run the builder again. It reads the latest comments as its to-do list. Then run review and QA again. Allow **2 send-back cycles** per story. After that, leave the story In Progress, comment `Needs a person`, add it to `docs/STATE.md` under "Needs a human", and move on.
- Check the board after each stage: the next stage runs only if the ticket is in the column it expects. Exit code 9 from the board means a person moved it: leave it and report.
- Stories build on each other. Never start the next one while the current one is mid-stage.
- After each story, update `docs/STATE.md` (see its template) and commit it on the epic branch with the board files.

## Step 4: when every story of the epic is In Acceptance
Run `/epic-gate N`. It checks the epic as a whole and opens it for the product owner.

## Step 5: report
One table: key, title, final column, the factory-loop rounds, send-back cycles and the evidence link. Then list every decision a stage made without asking, the open questions in `docs/handoff/questions.md`, and what a person should look at first.

## Rules
- Never move a ticket to **Done**. Acceptance is a person's decision.
- Never skip or reorder the stages, and never do a stage's work in this skill.
- Ask nothing during the run. The only questions allowed are in step 0, before anything has changed. Everything else goes to `docs/handoff/questions.md` with the choice you made meanwhile.
- If the same kind of failure shows up in three stories, stop the epic. The harness or the architecture needs a fix, not another round. Say what you would change.
