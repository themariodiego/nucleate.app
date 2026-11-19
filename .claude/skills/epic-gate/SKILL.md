---
name: epic-gate
description: Check a finished epic as a whole and open it for the product owner. Full regression, isolation, accessibility and budgets, a security pass where the epic calls for one, a preview deploy with demo data, the evidence gallery, and one pull request to accept.
argument-hint: <epic number, e.g. 3>
---
# Epic gate

Usage: `/epic-gate <N>`. Run when every story of epic N is In Acceptance. The product owner accepts a whole epic by merging one pull request, so that pull request has to make their decision easy and safe.

You check and report. If a check fails, the story that caused it goes back to In Progress as QA with the reason, and the gate stops.

## Steps
1. **Confirm the epic is ready.** `node scripts/board.mjs list --epic <N>`: every story In Acceptance. If not, stop and say which are not. The one exception is a story the product owner has agreed to build later, as listed under "Held stories" in `docs/ORCHESTRATION.md`, section 11: name it in the gate report under "Known gaps" and go on.
2. **Whole-product checks on the epic branch**, from a clean install:
   - `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e` (the whole suite, desktop and phone projects)
   - `pnpm check` (backlog, isolation, bundle budget)
   - the accessibility check on every screen the epic touched
3. **Security pass.** If the epic touches sign-in, roles, private data, the connector, imports or anything listed in `docs/SECURITY_PRIVACY.md` under "Always review", start the `security-reviewer` subagent on `git diff main...epic/<n>-<name>`. Any high finding sends its story back.
4. **Design pass across the epic.** Start the `design-reviewer` subagent on the epic's screens as a set: do they look and read like one product next to the epics before? Must-fix findings send their story back.
5. **Preview.** `pnpm deploy:preview` puts the epic branch on the preview environment with demo data only. Check the smoke test against the preview address.
6. **Evidence gallery.** `pnpm evidence:publish --epic <N>` publishes one page with every story's videos. Record the link on each ticket.
7. **Gate report.** Write `docs/gates/epic-<N>.md` from `docs/gates/_TEMPLATE.md`: what was built in plain words, how to try it (preview link and which demo person to sign in as), the evidence link, each check with its result, the decisions made without asking, known gaps, and anything the product owner must do by hand.
8. **Open the pull request** from the epic branch to `main` with `gh pr create`. In a cloud session the draft is already open: update it with the GitHub tool and mark it ready. Title: `Epic <N>: <title>`. Body: the gate report, with a checklist of the epic's stories and their keys. Do not merge it. Do not ask a person to review code: ask them to try the preview and watch the videos.
9. Update `docs/STATE.md`: the epic is waiting for acceptance, with the pull request link. Run `node scripts/board.mjs render`. Commit and push.

## What the product owner does
- **Accept:** merge the pull request with a merge commit. Its stories move to Done under their name.
- **Send one back:** comment `send back NA-<number>: <reason>` on the pull request. That story returns to In Progress with the reason as its to-do list, and the rest stay where they are.

Until story 1.5 has built that automation, the product owner accepts by running `node scripts/board.mjs accept <KEY> --author "<name>"` themselves. No agent can run it. For Epic 1 in a cloud session, the workflow that story 1.5 builds is part of the pull request being merged, and it runs on that merge.

## Rules
- Never merge, never approve, never move anything to Done.
- A red check is never explained away in the report. It stops the gate.
- The preview and the gallery hold demo data only.
