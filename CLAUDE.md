# nucleate.app

The place where a Nucleate chapter's volunteer team works: clear tasks, a feed of finished work, playbooks, events, focus sessions, XP and a weekly board, growth tools, a partners pipeline and a Claude connector. Any chapter can adopt it. Each chapter has its own closed workspace and never sees another's data.

This file is short on purpose. It tells you where things are. The documents it points to tell you how.

## Read before you act

- `docs/INDEX.md` lists every document and the question it answers. Open the one you need.
- `docs/STATE.md` says where the build stands and what is waiting for a person.
- For anything a person will see: `docs/DESIGN.md`, and the components page, `/components` in the local app, which shows every token and shared component (`apps/web/src/ui/`). For anything that stores or checks data: `docs/ARCHITECTURE.md`. For how good is good enough: `docs/ENGINEERING.md`.
- The build runs in cloud sessions. `docs/ORCHESTRATION.md`, section 11, says what that changes: how to read documentation, which browser exists, and to push after every stage.

## How work moves

A backlog owned by the product owner, a board with six states, and stage skills that take a story from New to In Acceptance. A person accepts.

| Skill | Does |
| --- | --- |
| `/implement [KEY \| --epic N]` | Orchestrates: backlog check, then build, review and QA for each story |
| `/implement-story <KEY>` | Builds one story test-first with the factory loop. New → In Review |
| `/review-pr <KEY>` | Fresh-eyes code and design review. In Review → In QA, or back |
| `/qa-evidence <KEY>` | A video per acceptance criterion. In QA → In Acceptance, or back |
| `/epic-gate <N>` | Whole-product checks, preview, evidence gallery, one pull request for the product owner |

The board: `node scripts/board.mjs` (`show`, `next`, `move`, `comment`, `evidence`, `check`, `render`). See `docs/tracker/README.md`.

## Layout

```
apps/web/          React app
apps/worker/       Cloudflare Worker: API, sign-in, chapter store (one Durable Object per chapter), connector
apps/gallery/      the evidence gallery's one function: it serves the gallery's bucket, and is not part of the app
packages/shared/   schemas, permissions, XP rules, date helpers
e2e/               Playwright specs, one per story: e2e/<key>.spec.ts
scripts/           board.mjs and the project's own commands
.github/workflows/ what GitHub runs: checks.yml, the checks on every pull request; preview.yml, which deploys the preview when an epic branch changes; deploy-production.yml, manual 1-click production deploy to dk.nucleate.app from main; and acceptance.yml, where a merge accepts an epic's stories and a comment returns one
docs/              see docs/INDEX.md
brand/nucleate/    logo and licensed fonts. Read-only for agents
```

## Commands

`pnpm app:setup` · `pnpm app:doctor` · `pnpm dev` · `pnpm seed` · `pnpm chapter:create` · `pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm test:related <files>` · `pnpm e2e [spec]` · `pnpm e2e:evidence <spec>` · `pnpm look <path>` · `pnpm db:check` · `pnpm check` · `pnpm protection` · `pnpm build:preview` · `pnpm build:production` · `pnpm deploy:preview` · `pnpm deploy:production` · `pnpm evidence:publish`

These exist. GitHub runs the checks among them on every pull request (`.github/workflows/checks.yml`; `docs/TEST_STRATEGY.md`, section 6). `pnpm build:production` builds for `env.production` (`dk.nucleate.app`, stripping `CLOUDFLARE_API_TOKEN` and validating production config; deploys nothing). `pnpm deploy:production` deploys that build via **Actions → Deploy production** (`.github/workflows/deploy-production.yml`, manual `workflow_dispatch` on `main` only, split into a secret-free `build` job and an isolated `deploy` job in the `production` environment), verifying EU jurisdiction on the `DIRECTORY` D1 database, applying migrations, preserving `SESSION_SECRET`, checking live health and demo `404`, and optionally creating a chapter using the three non-PII chapter inputs plus the encrypted `FIRST_LEAD_EMAIL` environment secret (`docs/CHAPTER_SETUP.md`). `pnpm deploy:preview` and `pnpm evidence:publish` put the preview and the evidence gallery on the internet. `pnpm evidence:publish` works from a cloud session. `pnpm deploy:preview`, which puts the build of `pnpm build:preview` on the preview, does not finish from one: GitHub runs both when an epic branch changes. `docs/PREVIEW.md` says how both work. `pnpm chapter:create` starts a chapter and invites its first lead locally (outbox) or against a live deployment with `--origin https://<domain>` (`docs/CHAPTER_SETUP.md`). The first two are `app:setup` and `app:doctor` because `pnpm setup` and `pnpm doctor` are pnpm's own commands and would never run a project script. What each does: `docs/ENGINEERING.md`, section 6.

## Rules that hold everywhere

1. **Each chapter on its own.** Every route and connector tool checks membership before it touches a chapter's store, and reaches only that store. This is the one rule that must never have an exception.
2. **The stories belong to the product owner.** Never edit `docs/prds/`, `docs/epics/` or `docs/stories/`. A story that looks wrong is a question in `docs/handoff/questions.md`.
3. **Tests first, one per acceptance criterion,** named `AC<n>: …`. Never weaken, skip or delete a test to get green.
4. **Only a person accepts.** Never move a ticket to Done, merge a pull request or push to `main`.
5. **Demo data only.** No real names, emails or organisations in code, tests, seed data, screenshots or videos. No production credentials in the session.
6. **Nothing leaves the repository on its own.** No messages, posts, invitations, purchases or production deploys.
7. **Small changes.** One story, one branch, readable in one sitting.
8. **Look things up.** Use Context7 or the vendor's documentation for library and platform APIs. Do not write them from memory.
9. **One way to do each thing.** One permissions function, one API client, one text catalogue (`apps/web/src/text.ts`), one date helper. The components page and the demo page keep their own words beside them, because they are not part of the product and are left out of production with them.
10. **Design tokens only.** No raw colours or sizes in components. Nucleate brand rules are rules.
11. **Keep the documents true.** If you change how something works, where it lives or how it is run, update this file or the document that says otherwise, in the same change.

These rules are also enforced where it matters: hooks in `.claude/hooks/` refuse reading secrets, pushing to `main`, merging, production commands, editing the stories and moving tickets to Done. If a hook stops you, it is working. Do not look for a way around it; write what you need in `docs/STATE.md` under "Needs a human".

## When you are stuck

Ask Claude Code for ideas before you ask a person: restate the problem, list three approaches, argue against your favourite. If you are still stuck after five rounds without progress, stop and report what you tried.
