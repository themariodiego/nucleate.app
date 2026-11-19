---
name: review-pr
description: Fresh-eyes review of one story's change set against its acceptance criteria, the PRD's non-functional requirements, the code conventions and, for anything a person sees, the design. Moves it In Review → In QA, or back to In Progress.
argument-hint: <story key, e.g. NA-17>
---
# Review a story's change set

Usage: `/review-pr <KEY>`. The review is done by reviewers who never saw the build. You run them, save what they find and decide the move. You fix nothing.

## References
- `reviewers/code-reviewer.md` (in this skill's folder): what the code reviewer checks and how it reports.
- `reviewers/design-reviewer.md` (in this skill's folder): what the design reviewer checks and how it reports.
- `docs/tracker/README.md`: how to move a ticket and comment on it.

## Steps
1. **Check the ticket.** It must be **In Review**. If not, stop and say which column it is in.
2. **Find the change set.** The ticket's `Started from <commit>` comment names the base. The change set is `git diff <base>...story/<key>`. If there is no such comment, diff the story branch against its epic branch.
3. **Review with fresh eyes.** Start the `code-reviewer` subagent, not a fork of this conversation. Give it only: the story key, the path of the story in `docs/stories/`, the base commit and the branch. It reads `reviewers/code-reviewer.md` for the rest. It must not see this conversation or the builder's hand-over comment.
4. **Look at it, too.** If the change set touches anything a person sees (files under the web app's `src/`, styles, wording), start the `design-reviewer` subagent in parallel with the same inputs. It reads `reviewers/design-reviewer.md`.
5. **Save the review** to `docs/reviews/<key>-review.md` (key in lower case): the verdict first, then the criteria-to-tests map, then findings ranked must-fix, should-fix and nit, each with a file and line or a screenshot.
6. **Run the checks before an approval.** The code reviewer reads and does not run. When no reviewer has a must-fix, run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e` and `pnpm check` once on the branch's head, and write what they printed into the review. A red check is a must-fix.
7. **Decide.**
   - **Approve** (no must-fix): move the ticket to **In QA** as QA. Comment with the verdict and the should-fix items, which the builder may take in a later story.
   - **Send back** (any must-fix): move the ticket to **In Progress** as QA with `--comment` listing each must-fix in one line. That list is the builder's to-do list.

## Rules
- A missing or weak test for a criterion is a must-fix. So is any way to reach another chapter's data, any secret in the change set, and any skipped or weakened test.
- Should-fix and nits never block.
- If subagents are not available, do the review yourself by following the reviewer files to the letter, and say in the review that it was not a fresh-eyes review.
- **Unattended** (run by `/implement`): ask nothing. The findings decide the move.
