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

Under each epic's heading the page says first, in bold, which of its stories wait for the product owner, each with the link to its videos, and what to do. The page says nothing of when it was written, and every line that is worked out from stories stands with the epic they belong to. So two branches that changed the board for different epics never change the same line, git joins them without a conflict, and the page it joins is the page the board would write: `scripts/acceptance.test.mjs` merges two such branches in both orders.

Commit `docs/tracker/board.json` and `docs/tracker/board.md` together with the work they describe.

## Acceptance from GitHub
**After you merge an epic's pull request, two presses are left.** GitHub answers on the pull request you merged with a comment that has a link.

1. Press the link, **Open its pull request**, and then **Create pull request**.
2. When its check is green, press **Merge pull request**.

From then on the board on `main` says Done. Until both are pressed it still shows the stories as waiting, and nothing merges by itself. The same two presses follow a story that is returned after its epic was merged.

That is all the product owner does. The rest of this section is for whoever builds or repairs this: how it works, and what to press in the less usual cases.

**How it works.** `.github/workflows/acceptance.yml` runs `scripts/acceptance.mjs` when the product owner merges an epic's pull request, and when he comments `send back NA-<number>: <reason>` on one. The script acts for a person, so it runs on GitHub only. Anywhere else it works only on a demo board whose `origin` is a folder of the same machine, which is what its tests and the workflow's rehearsal make; in a checkout of the real repository it refuses.

**A merge accepts.** Every story of the epic that waits for acceptance moves to Done under the name of whoever merged. `main` takes nothing but a pull request that a person opens (answers A10 and A11 in `docs/handoff/questions.md`), so the job does not push to `main`, opens no pull request and merges nothing:

1. It takes the newest `main`, changes the board there with the board's own commands, and writes one commit that holds `docs/tracker/` alone to a branch of its own, `accept/epic-<number>`.
2. It says in a comment on the pull request that was merged, and in the run's summary, that two presses are left, with the link, and then which stories it marked, under whose name and on which branch.

The link opens GitHub's "Open a pull request" page for that branch with the title and text filled in. A pull request that a person opens starts the checks, which is why the first press is a person's.

It accepts from one branch only: the epic's own, in this repository, whose name is `epic/<number>-<the epic's title in small letters and dashes>`, as the epic's heading links in `docs/epics/`. A pull request from `epic/1-anything-else` fails the run and accepts nothing. A test fails on an epic branch of any other name, so that nobody finds this out at the merge.

**A comment returns.** `send back NA-14: the reason`, by the repository's owner, on the pull request of the story's epic. While that pull request is open, the board's truth is on the epic's own branch: the story returns to In Progress there, in one commit pushed to that branch, and the job says so on the pull request. That push is made with GitHub's own token, and GitHub's documentation says the checks of the pull request then wait for a person to press **Approve workflows to run**; the builder's next push starts them too. On a pull request that is already merged the board's truth is on `main`, so the return waits on a branch `return/na-14` with a link, exactly as an acceptance does. A comment that starts with "send back" and is not the whole command, names a story of another epic, or names one that is not waiting or Done, fails the run and changes nothing. A comment on a pull request that is no epic's, or one that was closed without being merged, fails too.

GitHub starts a workflow for a comment only from the copy on the default branch. Until this workflow is on `main`, a comment does nothing.

**The less usual cases.**

| What happened | What the job does | What to press |
| --- | --- | --- |
| An epic is merged while the branch of an earlier epic's acceptance still waits | It writes a second branch, `accept/epic-<the other number>`, from the newest `main`. The two hold different stories and change no line in common: a test merges them in both orders | Open and merge both, in any order |
| A story is returned after its epic was merged | The return is written to `return/<key>`, built on the newest `main`. If the epic's acceptance still waits unmerged, it is built on top of that branch instead and says so: the one pull request then brings both, and neither is left to conflict with the other | Open and merge the return. A pull request that was open for the acceptance is then merged with it |
| The job is run again while its branch waits and `main` has not moved | Nothing: the branch is left as the pull request has it, and the job says where it waits | Nothing new |
| The job is run again after its branch was merged | Nothing is left to do, and it says so | Nothing |
| `main` has moved on since the branch was written | GitHub merges a branch that is behind `main` as long as the two do not conflict: the ruleset does not ask for an up-to-date branch | Merge as usual |
| GitHub says the branch conflicts with `main`, so its pull request gets no check | Run again, the job builds the branch anew on the newest `main` and replaces it | On the run's page, **Re-run all jobs**. If a pull request was open on the branch, GitHub then asks you to **Approve workflows to run** there |
| Two changes arrive at once | The two jobs that write wait their turn, and none is dropped (`queue: max`). A push that GitHub refuses because something else arrived first is tried again from the newest, three times | Nothing |

A branch of this kind is never one that a deploy or an acceptance starts from: its name does not begin with `epic/`, and a push made with GitHub's own token starts no workflow.

**What only the first real merge can show.** No merge of an epic and no comment can be tried before the product owner's own. The workflow has a rehearsal, which runs the same two steps on GitHub's machine whenever they change, on a demo board with a stand-in for GitHub in a folder. It proves the steps there. It does not prove that GitHub starts the real jobs, lets them write a branch, or posts what they say. `docs/TEST_STRATEGY.md`, section 6, says what the story's tests make of that.

After the merge of an epic, read the run **Acceptance** that a `pull_request` started (the repository, Actions): its job "A merge accepts" is green, its summary names the stories and the branch, and the same words are a comment on the merged pull request. Red means nothing was written, and the first line of the failed step says why.
