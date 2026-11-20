# The preview and the evidence gallery

How the two things the product owner opens on a phone get onto the internet, who puts them there, and what has to be set up once. Story 1.5 built it. Why it is built this way is in `docs/spikes/na-17-preview.md`; what the token in GitHub can do is in `docs/SECURITY_PRIVACY.md`, section 6.

| | Address | What it shows | Who publishes | With |
| --- | --- | --- | --- | --- |
| Preview | `https://dk.nucleate.app` | The app as the newest epic branch has it, with the demo chapters Alpha and Beta, loaded afresh by each deploy | GitHub, when an epic branch changes | `.github/workflows/preview.yml`, which runs `pnpm deploy:preview` |
| Gallery | `https://nucleate-app-evidence.pages.dev` | A page per story with the video of each acceptance criterion | The build session, after a story is recorded | `pnpm evidence:publish` |

Both hold demo data and recordings of it, and nothing real. Both ask search engines to leave them alone.

## 1. The preview is deployed by GitHub

A build session cannot deploy the app. Cloudflare takes a Worker's pages in two steps, and the second must carry a short-lived token of Cloudflare's own in the place where a session's proxy writes the account's token. So the product owner chose that GitHub deploys (answer A9 in `docs/handoff/questions.md`).

The workflow is named **Preview**. It runs when a branch named `epic/…` is pushed, and when a person starts it by hand. It installs what the lockfile names, and runs `pnpm deploy:preview`, which builds for the preview, refuses a build that is not the preview's own or that carries a secret, brings the preview's directory up to date, deploys, and loads the demo data afresh. When it is green, the preview shows that branch, and GitHub lists the deployment, with its address, on the epic's pull request.

One deploy runs at a time. A push that arrives while one is under way waits, and of several waiting only the newest is kept.

A run fails, in one plain sentence and without deploying anything, when the secret is missing, and when it was started by hand on a branch that is not an epic branch.

### What the product owner sets up once

**In Cloudflare: a token for GitHub.** A second token, so that GitHub's and the session's can be revoked apart.

1. Dashboard, Manage account, Account API tokens, Create token, template "Edit Cloudflare Workers".
2. Add one permission: Account, D1, Edit.
3. Remove what a deploy does not use, if the form allows it: Workers KV Storage, Workers R2 Storage, Workers Tail. The gallery's bucket and the bucket that is not ours are then out of this token's reach. Not tried: no deploy has run with a smaller token yet. If the first deploy is refused for want of a permission, the run names it.
4. Limit it to the one account and to the zone `nucleate.app`. Give it an end date.
5. Copy the token. It is shown once.

**In GitHub, on GitHub Pro: an environment.** The secret then exists for epic branches only, and GitHub holds that rule itself.

1. The repository, Settings, Environments, New environment. Name it `preview`.
2. Deployment branches and tags: choose "Selected branches and tags", Add deployment branch or tag rule, Branch, and enter `epic/*`.
3. Environment secrets, Add secret. Name `CLOUDFLARE_API_TOKEN`, and paste the token.
4. Do not also add it under Settings, Secrets and variables, Actions: a repository secret is readable from every branch.

**In GitHub, on GitHub Free:** a private repository has no environments there. Settings, Secrets and variables, Actions, New repository secret, name `CLOUDFLARE_API_TOKEN`. The workflow still deploys from epic branches only: the job that reads the secret does not start for any other branch. But that is the workflow's own rule and no longer GitHub's, and a repository secret can be read by any workflow file on any branch that somebody with write access pushes. Not tried on Free: GitHub's documentation says a workflow that names an environment which does not exist creates it, empty, and reads the repository's secrets.

**Then:** push to the epic branch, or start it by hand: the repository, Actions, Preview, Run workflow, choose the epic branch. The first deploy also creates the DNS record for `dk` and its certificate, which can take a few minutes; the command waits up to five.

### When it fails

- "GitHub holds no secret named CLOUDFLARE_API_TOKEN that this branch may use": the steps above are not done, or the environment's branch rule does not match the branch.
- "The preview shows an epic branch, and … is not one": it was started by hand on another branch. On Pro, GitHub may refuse first, in its own words: the branch is not allowed to deploy to `preview`.
- "This build does not go to the preview: …": the Worker's configuration was changed so that the build names another Worker, account, address or database. That refusal is the point; fix the configuration.
- Anything Cloudflare says is printed as Wrangler said it, with the seed token blanked.

## 2. The gallery is published by the session

The gallery is two things in Cloudflare under one name, `nucleate-app-evidence`:

- **an R2 bucket**, in the EU jurisdiction, which holds the pages, the still pictures and the videos;
- **a Pages project** with one function, `apps/gallery/_worker.js`, which answers every request to the gallery's address with a file from that bucket. It reads that one bucket, writes nothing and knows no secret. It serves a video in the pieces a phone asks for, so a phone can seek, and sets the headers: not to be indexed, nothing loaded from anywhere else.

Both take the account's token in a plain request, which a session can send. The videos in the gallery are therefore the files that were recorded and judged, not a second recording made elsewhere.

```
pnpm seed
pnpm e2e:evidence e2e/na-15.spec.ts     # about seven minutes, nothing else running in the checkout
pnpm evidence:publish
```

`pnpm evidence:publish` takes the MP4 of every passed test named `AC<n>: …` from the last recording, and:

1. makes the gallery's home if it is missing: the bucket, the project's permission to read it, and the function as the repository has it. A function that has not changed is not deployed again;
2. sends the story's videos and still pictures to the bucket;
3. writes every page anew: the index, each story's page, and the page for an address that has nothing. The stories published before are the ones the bucket's own list (`gallery.json`) names, and their videos stay where they are;
4. asks the gallery itself for each story it sent, and only then notes the story's link on the board.

It can send to no bucket but the gallery's own, and it deletes nothing: a video of a criterion that a story no longer has stays in the bucket, unlisted, until a person removes it in the dashboard.

`pnpm evidence:publish NA-13` sends a story again from `evidence/gallery/`, where an earlier run on the same machine placed it, without a new recording.

## 3. What exists in the Cloudflare account

| What | Name | Made by | Note |
| --- | --- | --- | --- |
| D1 database | `nucleate-directory-preview` | The session, 20 November 2026 | The preview's directory. EU jurisdiction |
| R2 bucket | `nucleate-app-evidence` | The session, 20 November 2026 | The gallery's files. EU jurisdiction |
| Pages project | `nucleate-app-evidence` | The session, 20 November 2026 | The gallery's function. `nucleate-app-evidence.pages.dev` |
| Worker | `nucleate-app-preview` | The first deploy by GitHub | With its chapter stores. Not there until then |
| DNS record | `dk` in `nucleate.app` | Cloudflare, at the first deploy | Not there until then |

The account also holds one R2 bucket that is not this project's. Nothing here names it.
