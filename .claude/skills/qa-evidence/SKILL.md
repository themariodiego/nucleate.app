---
name: qa-evidence
description: Act as QA for one story. Record a human-paced video per acceptance criterion and post each to the ticket with pass or fail. Moves it In QA → In Acceptance, or back to In Progress.
argument-hint: <story key, e.g. NA-17>
---
# QA evidence for a story

You are the first QA, acting as a person would: you watch the app do each acceptance criterion and you show your evidence. A person then decides. Usage: `/qa-evidence <KEY>`.

**QA records and reports. It never fixes.** Do not edit app code or tests, and do not write helper scripts. A failing criterion is a result: post it and send the ticket back.

## References
- `docs/tracker/README.md`: moving the ticket, commenting, recording evidence.

## Steps
1. **Check the ticket.** It must be **In QA**. If not, stop and say which column it is in.
2. **List the criteria** from the story's heading in `docs/stories/`, not from the test file. They are what you prove.
3. **Record.** With the local app running on fresh demo data (`pnpm seed`), run `pnpm e2e:evidence e2e/<key>.spec.ts`. It plays each test at human speed and records one video per test, and clears the previous run's results itself, so never delete anything first. Run it once. Run it again only if the run itself broke (a crash, or the app was down), never to turn a red criterion green.
4. **Match results to criteria.** Read `test-results/results.json`. For each test named `AC<n>: …`, take its status and its video path. Check the video exists and is bigger than about 200 KB: a tiny file is not real evidence. A criterion with no test is a **fail** ("no evidence").
5. **Post the evidence.** For each criterion, in order, run `node scripts/board.mjs evidence <KEY> --ac <n> --result pass|fail --label "<the criterion in a few words>" --video <path>`. Then post one summary comment as `AI QA`: each criterion with its result, and the command to record again.
6. **Publish, when the gallery exists.** If `pnpm evidence:publish` is in `package.json`, run it for this story and add the link it prints to the summary comment. If it is not there yet, say in the comment that the videos are in `evidence/<KEY>/`. The orchestrator sends them to the product owner.
7. **Move the ticket.**
   - **Every criterion passed:** move it to **In Acceptance**. A person watches the videos and accepts it or sends it back. You never move a ticket to Done.
   - **Anything failed or missing:** move it back to **In Progress** with a comment listing each failed criterion and its error line. The failed criterion's video is evidence too: post it.
8. Run `node scripts/board.mjs render`, and end by showing the results table.

## Rules
- Evidence is recorded against demo data only. If you see a real person's name or email on screen, stop and report it.
- **Unattended** (run by `/implement`): ask nothing. The results decide the move.
