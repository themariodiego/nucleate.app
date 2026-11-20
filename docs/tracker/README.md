# The board

`node scripts/board.mjs` is the only way anyone changes the board. Never edit `docs/tracker/board.json` by hand; a hook refuses it. Run it from the repository root.

## Read
```sh
node scripts/board.mjs show NA-17        # status, source and every comment
node scripts/board.mjs next --epic 2     # the story to work on next in an epic
node scripts/board.mjs summary           # one line per epic
```

## Move a ticket
```sh
node scripts/board.mjs move NA-17 "In Progress" --from "New" --role Developer --author Claude
```
- Status is one of `New`, `In Progress`, `In Review`, `In QA`, `In Acceptance`, `Done`.
- `--from` is the column you expect the ticket to be in now.
- `--role` is `Developer` for `/implement-story` and `QA` for `/review-pr` and `/qa-evidence`. The board enforces who may move what: a Developer moves between New, In Progress and In Review; QA moves between In Review, In QA and In Acceptance, and pushes back to In Progress; only the product owner, a person, moves a ticket to Done.
- Pushing back to In Progress needs `--comment` with the reason. It becomes the builder's to-do list.
- **Exit code 9** means the ticket is not where you expected: a person moved it since you looked. Stop work on that ticket, leave it where it is, and report it. Never move it back.

## Comment on a ticket
```sh
node scripts/board.mjs comment NA-17 --role "AI Dev" --author Claude --body "Started from a1b2c3d."
```
Use the role of the step: `AI Dev` (implement), `AI Review` (review), `AI QA` (QA evidence). For anything longer than a line, write it to a file under `test-results/` (ignored by git) and pass `--body-file <path>`.

## Record evidence (QA only)
```sh
node scripts/board.mjs evidence NA-17 --ac 2 --result pass \
  --label "An old link shows a clear message" --video test-results/<folder>/video.webm
```
The video is copied to `evidence/NA-17/ac2.webm`. Add `--url <link>` once the gallery is published.

## Link a story to its published videos
`pnpm evidence:publish` does this for each story it publishes:
```sh
node scripts/board.mjs gallery NA-17 --url https://nucleate-app-evidence.pages.dev/na-17/
```
The board page then shows the link as "watch" in the story's row.

## After every change
Every command that changes the board also writes `docs/tracker/board.md`, the page the product owner reads on a phone. `node scripts/board.mjs render` writes it without changing anything. In its Evidence column a criterion counts as its newest recording says.

Commit `docs/tracker/board.json` and `docs/tracker/board.md` together with the work they describe.

## Acceptance from GitHub
`.github/workflows/acceptance.yml` runs `scripts/acceptance.mjs` when the product owner merges an epic's pull request (its stories that wait for acceptance move to Done under his name) and when he comments `send back NA-<number>: <reason>` on it (that story returns to In Progress with the reason as its to-do list). The script acts for a person, so it runs on GitHub only: in a checkout on anyone's machine it refuses.
