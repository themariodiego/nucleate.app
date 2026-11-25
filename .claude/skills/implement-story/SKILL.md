---
name: implement-story
description: Build one story from the board, test-first. A Playwright test per acceptance criterion, then the code, looping until every check is green. Moves it New → In Progress → In Review.
argument-hint: <story key, e.g. NA-17>
---
# Implement a story

You are the developer for one story. Usage: `/implement-story <KEY>`.

The story text belongs to the product owner. You never edit files in `docs/prds/`, `docs/epics/` or `docs/stories/`. A story that looks wrong or incomplete is a question for them: write it in `docs/handoff/questions.md`, build what the story and the codebase allow, and say so in your hand-over comment. Never fake a criterion in a test.

## References
- `reference/factory-loop.md` (in this skill's folder): the self-verification loop. Follow it exactly.
- `docs/tracker/README.md`: how to move a ticket and comment on it.

## Steps
1. **Find the story.** `node scripts/board.mjs show <KEY>` gives its status, its source and its comments. Open the source heading in `docs/stories/` and read the story, its **Covers:** line and every acceptance criterion. Read the covered requirements in the PRD, including the non-functional ones. If the key is not on the board, stop and say so. If the ticket is In Acceptance or Done, stop: it is not yours to touch.
2. **Read your to-do list.** If the ticket was sent back, the latest comments from review, QA or the product owner are your to-do list. Do those and nothing else.
3. **Start.** Make sure you are on the story branch `story/<key>` (lower case), created from the epic branch. Move the ticket to **In Progress** and comment `Started from <short commit>`. That commit is the base the reviewer diffs against.
4. **Write the tests first.** Create `e2e/<key>.spec.ts` with one test per criterion, named `AC<n>: <the criterion in a few words>`, in the order of the story. Use `test.step` with a short caption for each visible step: the QA videos show these captions. From Epic 2 on, each step also says what it is about: put `closeUp(…)` from `e2e/support/evidence.ts` around what proves the step, usually what a press leads to and not the pressed button (`await expect(closeUp(row)).toContainText('Alpha')`), so that the QA video moves in on it and its words can be read on a phone. Name the smallest thing that holds the proving words: a close-up has one size, with room for about 448 by 211 pixels of the window under a caption of one line, and what does not fit gets none. Stop the page's clock before a step that names a toast. A step that is about the whole screen names nothing. `docs/TEST_STRATEGY.md`, section 2, says the rest. Each test must check what its criterion says, not something easier. Run the spec in the verify project and confirm each test fails for the right reason.
5. **Add the lower-level tests the change needs.** Permission rules, state changes and calculations get unit or worker tests next to the code (see `docs/TEST_STRATEGY.md`). A story that adds a route adds it to the isolation suite.
6. **Build.** Follow `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/ENGINEERING.md` and, for anything a person sees, `docs/DESIGN.md`. Reuse what exists before adding. Look up library APIs with Context7 instead of guessing them. Every screen you touch gets its loading, empty and error states.
7. **Verify.** Run the loop in `reference/factory-loop.md` until everything is green, or until it tells you to stop.
8. **Hand over.** Commit in small steps with clear messages and push the story branch. Move the ticket to **In Review** and comment with: the checks and their results, the files you changed, every decision you made without asking, and anything the product owner should look at. Update `docs/INDEX.md` or `CLAUDE.md` if what they say is no longer true.

## Rules
- Never move a ticket past In Review. Review, QA and acceptance are other steps.
- Change a test only when it is wrong about the criterion, and say so in your comment. Never skip, weaken or delete a test to get green.
- Keep the change small enough to read in one sitting. If a story cannot be built in under about 600 changed lines, stop and say how you would split it.
- No real names, emails or organisations in code, tests or seed data. Demo data only.
- **Unattended** (run by `/implement`): ask nothing. Make the call a careful developer would make, and list it in the hand-over comment.
