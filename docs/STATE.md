# State of the build

The orchestrator keeps this page true. It is the first thing a new session reads, so keep the top short.

**Updated:** 2026-11-19 by the orchestrator
**Phase:** 1, Epic 1. Phase 0 is done: the plan is `docs/PLAN.md` and the product owner said go.
**Current epic:** 1 Foundations, on `epic/1-foundations`
**Current story:** none yet. Next: NA-13 (story 1.1)
**Waiting for acceptance:** none

## Needs a human

Things only a person can do. Newest first. Remove a line when it is done.

- [ ] Before story 1.5: Cloudflare. Create a free account, add `nucleate.app`, and move its nameservers from Vercel. Steps: `docs/PLAN.md`, section 8, step 6.
- [ ] Before story 1.5: a Cloudflare API token, pasted into the secure form the session opens. Never in the conversation. Steps: `docs/PLAN.md`, section 8, step 7.
- [ ] During story 1.6: add the preview connector in Claude and say what `who_am_i` answers. Steps: `docs/PLAN.md`, section 8, step 8.
- [ ] When you have it: `Nucleate-brand-kit.zip` from the HQ shared drive into `brand/nucleate/`, through GitHub's "Upload files". Until then the app icon is the black rounded square from the design guide.
- [ ] Ask HQ whether the Roobert licence covers a web app. Until then the app uses Arial, the brand's fallback.
- [ ] Optional: GitHub Pro, so that `main` can be protected. You chose against it for now.

## Environment

- A Claude Code cloud session in the `nucleate-app` environment. The machine is temporary: push after every stage. See `docs/ORCHESTRATION.md`, section 11.
- Linux, 4 processors, 16 GB of memory. Node 22.23, pnpm 10.28, git 2.43.
- Playwright 1.63 with Chromium only. `PLAYWRIGHT_BROWSERS_PATH` is already set. Never run Playwright's install command here.
- ffmpeg with H.264 is installed. Arial is not: Liberation Sans stands in.
- GitHub is reached through the session's GitHub tools. The `gh` command has no sign-in.
- No Cloudflare sign-in yet.

## Log

One line per story or event, newest first: date, key, what happened, rounds, send-backs.

| Date | Key | What happened | Rounds | Send-backs |
| --- | --- | --- | --- | --- |
| 2026-11-19 | Phase 0 | Kit installed, harness and machine checked, plan written, four questions answered, `main` created | | |

## Decisions made without asking

Short list, newest first, each with the story key. The detail is in the ticket's hand-over comment.

- Phase 0: the stack choices S4 to S13 in `DECISIONS.md`. The product owner read them in the plan before saying go.

## Things learned

What the next session should know that is not written anywhere else. Move anything lasting into `CLAUDE.md` or the right document, then delete it here.

- The Bash guard reads the text of a command, not what it does. It refuses any command whose text contains `sudo`, a dot-env file name, a bare `env`, `sh -c`, `eval`, or a Wrangler command that touches remote state without `--env preview`. Keep commands plain, and never put those words in an echo or a comment.
- The epic branch was created from `main` without tracking it. Always push with the branch name: `git push -u origin epic/1-foundations`.
