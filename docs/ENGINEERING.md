# Engineering standards

The product owner's bar: the app must feel and work like a beautiful piece of engineering. That is a claim about the inside as much as the outside. These standards are what the reviewer holds every change to.

## 1. The bar

- **Cut scope, never quality.** If a story cannot be finished to this standard, say so and propose a smaller story. Do not ship half a feature behind a nice screen.
- **Simple first.** The smallest design that meets the criteria. No abstraction until the second real use. No option nobody asked for.
- **One way to do each thing.** One permissions function, one API client, one date helper, one way to fetch, one way to mutate, one text catalogue. A second way is a review finding. The text catalogue holds the web app's words; three other homes of words exist, and each is named here: the words of the two pages that are not part of the product live beside them (`apps/web/src/components-page/words.ts`, `apps/web/src/demo-door/words.ts`), so that they stay out of production with their pages. What a new chapter starts with (`apps/worker/src/chapter/starting-content.ts`: the welcome playbook's text, the onboarding steps, the example tasks, the templates) is not the app's text but a chapter's content, written into its store once and from then on the chapter's own to change, so it lives beside the store that writes it. And a command's words to the person who runs it are in the command, as `pnpm seed`'s are.
- **Leave it better.** If you touch a file with a problem, fix the problem or write it down in `docs/handoff/questions.md`.

## 2. Code

- TypeScript in strict mode everywhere. No `any`, no non-null `!` without a comment that says why it is safe, no `@ts-ignore`.
- Validate at the edges with zod: every request body, every query, every tool input, every import row. Inside the edge, trust the types.
- Types flow from the schema: database types from Drizzle, API types from the routes, form types from the zod schemas. Never retype by hand.
- Small modules with one job. A file over about 300 lines or a function over about 50 wants splitting.
- Names say what things are in the product's own words: `task`, `playbook`, `session`, `cheer`. The same words as the interface.
- No dead code, no commented-out code, no `console.log`, no TODO without a story key.
- Errors are typed and handled where something can be done about them. A person never sees a raw error.
- Comments explain why, not what. Public functions in `packages/shared` have a one-line doc comment.
- Dependencies are few and deliberate. Adding one needs a line in the commit message: what it is for and why not write it.

## 3. Commits and pull requests

- One story, one branch, one change set small enough to read in one sitting (aim for under 400 changed lines, never over about 600 without saying how it was split).
- Commit messages: a short imperative summary with the story key, then why if it is not obvious. `NA-31 Let members give a task back with a reason`.
- Never commit generated files, secrets, real names, or anything in `.gitignore`.
- Work reaches `main` only through an epic pull request that a person merges.

## 4. Performance budgets

Measured on a mid-range phone profile (4x CPU slowdown, fast 4G) against the preview environment.

| Measure | Budget |
| --- | --- |
| First load, JavaScript, compressed | 180 KB for the shell, 60 KB for any later route |
| Largest contentful paint | under 2.0 s |
| Response to a tap or key | under 100 ms to visible feedback |
| Layout shift | under 0.05 |
| API response at the Worker, 95th percentile | under 150 ms |

`pnpm check` fails when the bundle goes over budget. Lazy-load anything heavy (the editor, charts, the PDF export).

## 5. Interface quality

- Every data view ships with its skeleton, empty and error states. No view is "done" with only the happy path.
- Every action that changes data responds at once and can be undone or rolls back cleanly.
- Nothing typed is ever lost: drafts of comments, submissions and playbooks survive a reload.
- No layout jumps when content arrives. Reserve the space.
- Keyboard: every action reachable, focus always visible, Escape closes, Enter confirms.
- Tested at 360, 390, 768 and 1440 pixels wide.
- Follow `docs/DESIGN.md` for everything a person sees, including the words.

## 6. Local commands

The builder of story 1.1 creates these and keeps them working. Everyone else relies on them.

| Command | Does |
| --- | --- |
| `pnpm app:setup` | Installs, generates local settings and loads demo data. Safe to run again |
| `pnpm app:doctor` | Says what is missing on this machine and how to fix it: Node, pnpm, the packages, Chromium, `ffmpeg` and `ffprobe` for the videos, and `unzip` for the trace of a failed browser test. Without pnpm: `node scripts/doctor.mjs` |
| `pnpm dev` | The whole app on one local address, with hot reload |
| `pnpm seed` | Resets the demo chapters Alpha and Beta, through the running app or one it starts for the moment |
| `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:related <files>` | The checks of the factory loop |
| `pnpm e2e [spec]` | Browser tests, fast: every spec at desktop size, and the smoke test and tests tagged `@phone` at phone size. Story 1.3's spec records a few short videos and reads them back, so it needs `ffmpeg` and `ffprobe` |
| `pnpm e2e:evidence <spec>` | The same tests at human pace, one at a time, each with a 1280 by 720 video that has a title card, captions and, where a step names what it is about (`closeUp`, from Epic 2 on), a close-up of it, as WebM and as MP4. Needs `ffmpeg` with H.264 and VP9 |
| `pnpm look <path> [--as <demo person>]` | Saves a picture of a screen at phone size (390 by 844) and at desktop size (1440 by 900) in `look/`, which git ignores and no test run clears. The pictures are named by screen and by person: `pnpm look /alpha/home --as alpha.lead` saves `look/alpha-home.alpha.lead.phone.png` and `.desktop.png`. Starts the app for the moment if it is not running |
| `pnpm db:check` | Runs the directory's migrations on an empty database, and fails when the schema has a change that no migration holds: it writes that migration and says so |
| `pnpm check` | Backlog check, the database check above, the isolation check, the builds and the bundle budget. It is four parts in a row, and each also runs alone: `pnpm check:backlog`, `pnpm db:check`, `pnpm check:isolation` and `pnpm check:budgets` (the builds and what is measured on the last of them). The builds (`scripts/check-builds.mjs`): a build for the preview is made first, as the control. It must carry the components page, the demo page and the Worker's demo routes, say it runs in `preview`, be refused by Wrangler for any other environment, be served with every header of `packages/shared/src/headers.ts`, on a page, on each file a page loads and on an answer of the API, forbid changing it on the way (`no-transform`) on a page and nowhere else, and draw its pages in a browser under them. Next, a build for `production` is verified: zero demo/components marks, valid `env.production` configuration (`dk.nucleate.app`, Resend, required secrets, separate directory DB), refused for preview deploy, passes Wrangler dry-run and bundle budgets, enables sign-in links and invitations without preview notices, and serves production headers without `noindex`. Then the build for no named environment takes its place: it must carry none of the three and name no environment, and the deploy command must refuse it. Needs Chromium. The isolation check (`scripts/check-isolation.mjs`, story 2.9) holds each chapter on its own, in two parts that both always run. It reads the Worker's source: only `apps/worker/src/chapter/doors.ts` names the chapter stores' binding, no file names the runtime's loopback bindings (`exports`) or uses the store's class as a value outside the two that must, and the door with no member to check is called in the three known files, as often as `scripts/lib/isolation.mjs` lists, and used in no other way. Then it runs the isolation suite (`apps/worker/src/isolation.test.ts`): every route the Worker lists and every tool the connector lists, asked as Alpha's lead for Beta's records. It fails, and names the file or the route, when a route reaches chapter data without checking membership first. About six seconds. `docs/ARCHITECTURE.md`, section 4, "How it is held" |
| `pnpm protection` | Asks GitHub which rules apply to `main` and reports each setting of the README's "Protect `main`" as on or off. Ends with 0 when all are on, 1 when not, 2 when GitHub could not be asked |
| `pnpm build:preview` | Builds the app for the preview, in place of whatever build was there, and says whether the deploy command would take it. Needs no secret, and on GitHub is a step that is given none |
| `pnpm build:production` | Builds the app for `production` (`dk.nucleate.app`), stripping `CLOUDFLARE_API_TOKEN` from the build environment and checking that the built Worker configuration satisfies `refusalToDeployToProduction`. Deploys nothing |
| `pnpm deploy:preview` | Builds nothing. Takes the build that is there, refuses one that is not the preview's own or that carries a secret, keeps the demo door's code that the preview has or makes one, brings the preview's directory up to date, deploys to `demo.nucleate.app` with that code and a seed token made for that one deploy, loads the demo data afresh, asking again for two minutes while the version before still answers, then goes in through the demo door with the code and fails unless the demo people and a sign-in are there. Prints the address. GitHub runs both when an epic branch changes (`.github/workflows/preview.yml`), the second as `node scripts/deploy-preview.mjs`, the one step with the Cloudflare token; a cloud session cannot finish it |
| `pnpm deploy:production` | Builds nothing. Takes the build made by `pnpm build:production`, refuses any build that fails `refusalToDeployToProduction` or carries a secret, requires a real `CLOUDFLARE_API_TOKEN` (no proxy stand-in), enforces EU jurisdiction (`jurisdiction === 'eu'`) on the existing or newly created `nucleate-directory-production` D1 database and applies its remote migrations, validates any optional `MAINTAINER_EMAIL`, preserves any existing `SESSION_SECRET` while uploading required secrets from a `0o600` temp file, writes the trusted `.wrangler/deploy/config.json` redirect and deploys directly via Node + Wrangler in a minimal allowlisted environment to `dk.nucleate.app`, verifies `/api/health` (`200`), `/api/demo/people` (`404`) and `/` (no `noindex`), and optionally creates a chapter when `CHAPTER_NAME`, `CHAPTER_SLUG`, `CHAPTER_COUNTRY` and the encrypted `FIRST_LEAD_EMAIL` secret are set. GitHub runs this as two separate jobs on manual `workflow_dispatch` on `main` (`.github/workflows/deploy-production.yml`, **Actions → Deploy production**): a secret-free `build` job uploading `apps/web/dist/` and an isolated `deploy` job in the `production` environment (`--ignore-scripts --filter @nucleate/worker`) |
| `pnpm evidence:publish [KEY]` | After `pnpm e2e:evidence <spec>`: sends the MP4 of every passed test named `AC<n>: …` to the evidence gallery's bucket, writes a page per story and the index anew, keeps the stories published before, asks the gallery itself for what it sent, and notes each story's link on the board. Makes the gallery's bucket and function if they are missing. With a story's key, sends that story again from `evidence/gallery/` without a new recording. Prints the gallery's address |
| `pnpm chapter:create --name "<Chapter>" --slug <short-name> --country <two letters> --lead <email> [--origin <https://domain>]` | Starts a chapter's workspace with its starting content, in the currency of its home country (the two letters of its ISO 3166-1 code, `DK` or `SE`; answer A50), and invites its first lead. Without `--origin`, asks the local app (starting it for the moment if needed) using `OPERATOR_TOKEN` from `apps/worker/.dev.vars`, writing the invitation to the local outbox so no email leaves the machine. With `--origin https://<domain>`, reads `process.env.OPERATOR_TOKEN`, skips the local dev server, and creates the chapter against the live production deployment where Resend emails the first lead (`docs/CHAPTER_SETUP.md`). Prints no link and no token |

`pnpm setup` and `pnpm doctor` are pnpm's own commands, which is why the first two carry `app:`. The table also lists commands that a later story builds: `CLAUDE.md` says which exist today.

**On every pull request** GitHub runs the same commands on machines of its own (`.github/workflows/checks.yml`): three parallel Stage 1 jobs (`pnpm lint` and `pnpm typecheck`; `pnpm test`; and `pnpm db:check` with the other three parts of `pnpm check`), then ten parallel `pnpm e2e` shards once Stage 1 passes, then the `Checks` summary job that requires all four upstream jobs to succeed. A part added to `pnpm check` has to be added to the workflow too, and `scripts/workflows.test.mjs` fails until it is. `docs/TEST_STRATEGY.md`, section 6, says what those machines have and what a failed shard keeps.

**Lint has two rules of the project's own** (`eslint.config.js`, tried in `scripts/lint-rules.test.mjs`): no class name in `apps/web/src/` takes a value in brackets (`p-[13px]`, `bg-[#123456]`, a whole property as in `[padding:13px]`, either one marked important with `!`), and no file in `e2e/` but the one that makes it takes `test` from Playwright itself, by name, as Playwright's default or with everything Playwright exports.

The two commands that publish call Cloudflare, with a token from `CLOUDFLARE_API_TOKEN`; in a cloud session the session's proxy adds the token and no variable holds it. `pnpm evidence:publish` works from a cloud session. `pnpm deploy:preview` stops there at the upload of the app's files, for a reason that is the session's and not Cloudflare's, so GitHub runs it: `docs/PREVIEW.md`.

Local settings are generated by `pnpm app:setup` into a file the agents cannot read (`apps/worker/.dev.vars`, next to the Worker's configuration). Names of settings live in `.dev.vars.example`. A second run never writes over a value that is there, a person's own included; a name with no value gets one (`settingsToWrite` in `scripts/lib/local-settings.mjs`). The app answers on the `APP_ORIGIN` named there; set `APP_ORIGIN` in the environment to run a second checkout beside the first. An agent that needs a real value asks a person through `docs/STATE.md`.

## 7. Documentation

- `CLAUDE.md` stays short and true. If you change how something is run or where something lives, update it in the same change.
- `docs/INDEX.md` lists every document and what it answers. A new document gets a line there.
- A decision that changes the architecture, the stack or a product rule gets an entry in `DECISIONS.md`: what, why, what else was considered.
- The setup guide for a new chapter is tested by following it from nothing (story 12.5).

## 8. Definition of done for a story

1. Every acceptance criterion has a browser test named for it, and the test fails without the feature.
2. The factory loop is green in one round: types, lint, unit and worker tests, the story's spec, the whole suite, the checks.
3. Fresh-eyes code review and, for anything on screen, design review found no must-fix.
4. QA recorded a passing video for every criterion.
5. The board, the review file and the state file say what is true.

Done on the board is not on this list. That is the product owner's decision.
