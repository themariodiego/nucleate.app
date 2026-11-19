# State of the build

The orchestrator keeps this page true. It is the first thing a new session reads, so keep the top short.

**Updated:** 2026-11-19 by the kit (nothing built yet)
**Phase:** 0, not started. Next: read the kickoff, check the machine, write the plan, stop for the product owner.
**Current epic:** none
**Current story:** none
**Waiting for acceptance:** none

## Needs a human

Things only a person can do. Newest first. Remove a line when it is done.

- [ ] Create the GitHub repository, add this kit, switch on protection for `main` (see `README.md`).
- [ ] Cloudflare: an API token for the preview environment only, and `staging.nucleate.app` pointing at it. Needed by story 1.5.
- [ ] Download `Nucleate-brand-kit.zip` from the HQ shared drive into `brand/nucleate/`. Needed by story 1.2 for the symbol.
- [ ] Ask HQ whether the Roobert licence covers a web app. Until then the app uses Arial, the brand's fallback.
- [ ] An email provider key for the preview environment. Needed by Epic 2.
- [ ] Add the preview connector to Claude when story 1.6 asks for it.

## Environment

Filled in by `pnpm doctor` in Phase 0: operating system, Node, pnpm, browsers, GitHub CLI, Wrangler sign-in.

## Log

One line per story or event, newest first: date, key, what happened, rounds, send-backs.

| Date | Key | What happened | Rounds | Send-backs |
| --- | --- | --- | --- | --- |

## Decisions made without asking

Short list, newest first, each with the story key. The detail is in the ticket's hand-over comment.

## Things learned

What the next session should know that is not written anywhere else. Move anything lasting into `CLAUDE.md` or the right document, then delete it here.
