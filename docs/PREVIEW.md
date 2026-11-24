# The preview and the evidence gallery

How the two things the product owner opens on a phone get onto the internet, who puts them there, and what has to be set up once. Story 1.5 built it. Why it is built this way is in `docs/spikes/na-17-preview.md`; what the token in GitHub can do is in `docs/SECURITY_PRIVACY.md`, section 6.

| | Address | What it shows | Who publishes | With |
| --- | --- | --- | --- | --- |
| Preview | `https://demo.nucleate.app` | The app as the newest epic branch has it, with the demo chapters Alpha and Beta, loaded afresh by each deploy. Going in as a demo person asks each device once for a code, and the emails it would have sent are read in its demo inbox, behind the same code (section 1) | GitHub, when an epic branch changes | `.github/workflows/preview.yml`: `pnpm build:preview`, then the deploy command |
| Gallery | `https://nucleate-app-evidence.pages.dev` | A page per story: each acceptance criterion with the video that proves it, or "No video yet" | The build session, after a story is recorded | `pnpm evidence:publish` |

Both hold demo data and recordings of it, and nothing real. Both ask search engines to leave them alone.

## 1. The preview is deployed by GitHub

A build session cannot deploy the app. Cloudflare takes a Worker's pages in two steps, and the second must carry a short-lived token of Cloudflare's own in the place where a session's proxy writes the account's token. So the product owner chose that GitHub deploys (answer A9 in `docs/handoff/questions.md`).

The workflow is named **Preview**. It runs when a branch named `epic/…` is pushed, and when a person starts it by hand. It installs what the lockfile names and builds the app for the preview (`pnpm build:preview`), in steps that are never given the Cloudflare token. Its last step alone has the token: `node scripts/deploy-preview.mjs`, which is what `pnpm deploy:preview` runs. It builds nothing, refuses a build that is not the preview's own or that carries a secret, reads the demo door's code from the preview's settings (or makes one where there is none), brings the preview's directory up to date, deploys, loads the demo data afresh, and goes in through the demo door with the code to see that the demo people are there. When it is green, the preview shows that branch, and GitHub has recorded the deployment with the preview's address. Whether the epic's pull request then shows that deployment by itself is read at the first deploy (section 4); the link the first criterion is proven on is the line in the pull request's text.

One deploy runs at a time. A push that arrives while one is under way waits, and of several waiting only the newest is kept.

A run fails, in one plain sentence and without deploying anything, when the secret is missing, and when it was started by hand on a branch that is not an epic branch.

### What the product owner sets up once

**In Cloudflare: a token for GitHub.** A second token, so that GitHub's and the session's can be revoked apart.

1. Dashboard, Manage account, Account API tokens, Create token, template "Edit Cloudflare Workers".
2. Add one permission: Account, D1, Edit.
3. Remove what a deploy does not use, if the form allows it: Workers KV Storage, Workers R2 Storage, Workers Tail. The gallery's bucket and the bucket that is not ours are then out of this token's reach. Not tried: no deploy has run with a smaller token yet. If the first deploy is refused for want of a permission, the run names it.
4. Limit it to the one account and to the zone `nucleate.app`. Give it an end date.
5. Copy the token. It is shown once.

The token the product owner made on 20 November 2026 is smaller than this recipe: Workers Scripts Edit, D1 Edit and Account Settings Read for the account and, for the zone, Workers Routes Edit if the form took it. No deploy has run with it yet. Section 4 says where a missing permission would show.

**In GitHub, on GitHub Pro: an environment.** The secret then exists for epic branches only, and GitHub holds that rule itself.

1. The repository, Settings, Environments, New environment. Name it `preview`.
2. Deployment branches and tags: choose "Selected branches and tags", Add deployment branch or tag rule, Branch, and enter `epic/*`.
3. Environment secrets, Add secret. Name `CLOUDFLARE_API_TOKEN`, and paste the token.
4. Do not also add it under Settings, Secrets and variables, Actions: a repository secret is readable from every branch.

**In GitHub, on GitHub Free:** a private repository has no environments there. Settings, Secrets and variables, Actions, New repository secret, name `CLOUDFLARE_API_TOKEN`. The workflow still deploys from epic branches only: the job that reads the secret does not start for any other branch. But that is the workflow's own rule and no longer GitHub's, and a repository secret can be read by any workflow file on any branch that somebody with write access pushes. Not tried on Free: GitHub's documentation says a workflow that names an environment which does not exist creates it, empty, and reads the repository's secrets.

**Then:** push to the epic branch, or start it by hand: the repository, Actions, Preview, Run workflow, choose the epic branch. A deploy that brings the preview a new address also creates that address's DNS record and its certificate, which can take a few minutes; the command waits up to five. The first deploy did so for `dk`, and the first after 24 November 2026 does so for `demo`: "The preview's address moved", below.

### Going in: the code for the demo page

A stranger who finds the preview cannot go in as a demo person (answer A18). The product owner can, on each of his devices, after typing a code there once. The code is in the Cloudflare dashboard and nowhere else: not in the repository, not in GitHub, not in a log or a message.

1. Open the Cloudflare dashboard, on a computer or on the phone: Workers & Pages, then the Worker `nucleate-app-preview`.
2. Settings, then Variables and Secrets. The variable `DEMO_CODE` is plain text, so its value is shown: twelve letters and digits in three groups, like `k7mq-x2vd-9hpn` (an example, which opens nothing).
3. On the device to try the preview on, open `https://demo.nucleate.app/demo`. Type the code into the field as it is shown, or copy it there. Press Open the preview. The field forgives a capital letter, a space, and a hyphen left out.
4. The demo people appear. Press a name.

That device, in that browser, is not asked again for a year. A deploy signs everybody out, empties the preview's directory and loads the demo data afresh, and the device then opens `/demo`, presses a name and is in: the code and the device's proof of it outlive a deploy. Another device, another browser or a private window is asked once, the same way. The code has no letter i, l, o or u, so a round sign is always the digit 0 and a stroke the digit 1; the field reads a typed o as 0, and i or l as 1.

What the field says, and what to do:

- "That is not the code. Check it and try again.": a letter is off. Nothing counts tries, so try again at once.
- "The code has changed. Enter the new one.": the page showed its people, and since then the code was changed in the dashboard or by a deploy. Read it again and type the new one.

**To change the code,** because somebody else has seen it or a device is lost: in the same place in the dashboard, delete `DEMO_CODE` and deploy the change there, and then start a deploy of the preview at once, by hand: the repository, Actions, Preview, Run workflow, the epic branch. Deleting shuts the door for every device, but whoever went in with the old code stays signed in, and an app they connected stays connected, until that deploy has loaded the demo data afresh; it is also what makes the new code. Every device types the new code once. A new code also ends what the Claude connector kept, since whoever knew the old one could have connected an app: add the connector in Claude again. Do not write a code yourself. The door checks the form of a code and nothing more: a text of another form opens nothing, and the next deploy replaces it and says so; a text of the right form, such as twelve zeros in three groups, opens the door and is kept, and is as easy to guess as it was to think up. Only a code a deploy made is sixty random bits.

**The first time, with the change that closed the door:** the first deploy makes the code (its last lines say where it is), and it clears what the Claude connector kept while anybody could go in: once before the new version is sent, and once more as the new version first answers, so that nothing approved in the seconds between outlives it. So, once: read the code and type it on each device, and if Claude was connected to the preview, remove that connector in Claude and add it again (`docs/spikes/na-18-connector.md` has the steps).

### The demo inbox: sign-in by link and invitations on the preview

The preview sends no email. What it would have sent is listed on the demo page, behind the door's code, so that a sign-in link and an invitation can be opened there (answer A20).

1. On a device that has typed the code, open `https://demo.nucleate.app` and ask for a sign-in link with a demo person's address, such as `alpha.lead@nucleate.test`. The card says "Check your email", that no email is sent, and "Open the demo inbox".
2. The inbox, `https://demo.nucleate.app/demo/inbox`, lists the email: to whom, that it is a sign-in link, when, and "Open sign-in link". Press it, and that browser is signed in as that person, in place of whoever was signed in there; a link works once. "Check again" asks for the list anew, and so does coming back to the inbox's window from another tab.
3. For an invitation: go in as a lead (the demo page, "Asta Example, lead"), open More, Invitations, and invite an address that ends in `@nucleate.test`, such as `nora@nucleate.test`. The inbox lists it with "Open invitation". Pressed in the same browser, it signs that browser in as the new member, in place of the lead.

What to know:

- **Demo addresses only.** A link is made, and an email kept, only for an address that ends in `@nucleate.test`: the demo people, and whoever a demo lead invites at such an address. No mailbox can exist there, so no real address is ever stored or shown on the preview. Asked for a link to any other address, the preview answers as for every address and keeps nothing; invited, such an address is refused with "This address cannot be invited." What stands before the `@` is free: do not write a real person's name there.
- **A device without the code** cannot ask for a link ("This preview is closed to visitors", with the way to the code's field), cannot invite or send an invitation again (the Invitations page says so in its first card, with the same way to the code, and keeps what was typed; it first asks who is signed in, so a lead whose session a deploy ended while the page was open is taken to sign in, and is not told to enter a code the device already has), and cannot read the inbox, signed in or not. A link itself asks for no code: it works for whoever is given it, once.
- **Fifteen minutes.** The inbox lists an email for fifteen minutes, as long as a sign-in link works. An invitation works for fourteen days: to see its email again, press "Send again" on the Invitations page, which makes a new link and ends the old one.
- **Emptied at each deploy.** A deploy's reset deletes every email with everything else, and signs everybody out.
- **What it risks.** A link in the inbox signs in whoever can read it. So whoever holds the door's code can be any demo person, which the door gives them already, and anybody a demo lead invited there. The code is the lock: change it as above if somebody has it who should not.

### The preview's address moved, on 24 November 2026

The preview was at `dk.nucleate.app` from its first deploy, on 20 November 2026. The product owner then chose (answer A25 in `docs/handoff/questions.md`): the preview is at `demo.nucleate.app`; real members use `dk.nucleate.app` in the pilot (Epic 12); and `nucleate.app` is for real users only later, when he chooses. Nothing in this repository makes `dk.nucleate.app` or holds it for anybody: that is Epic 12's, in a Cloudflare account of its own (answer A24).

The address is written once, in `scripts/lib/published.mjs`. The Worker's configuration and the workflow say it again, because nothing lets them read it, and a test holds each to it (`scripts/lib/published.test.mjs`, `scripts/workflows.test.mjs`). A build that names the old address, alone or beside the new one, is refused before anything is deployed (`scripts/lib/builds.mjs`).

**What the first deploy after the move does with the old address.** Wrangler sends Cloudflare the Worker's custom domains as one list, which now holds `demo.nucleate.app` alone. Whether Cloudflare then takes `dk.nucleate.app` from the Worker, and removes its DNS record, is said nowhere in so many words. What was read on 24 November 2026:

- Cloudflare's page on Wrangler's configuration, under "Source of truth" (`developers.cloudflare.com/workers/wrangler/configuration/`, last changed 12 November 2026): "If you change your routes in the dashboard, Wrangler will override them in the next deploy with the routes you have set in your Wrangler configuration file." The same page counts custom domains among the "three types of routes". The page on deprecations (`…/workers/wrangler/deprecations/`) says of routes set in the dashboard: "If both are defined, only routes defined in `wrangler.toml` will be valid."
- Wrangler's own code, 4.164.0 as installed (`publishCustomDomains` in `node_modules/wrangler/wrangler-dist/cli.js`). The deploy command starts Wrangler with its output caught (`scripts/lib/wrangler.mjs`), so Wrangler never has a terminal, on GitHub or anywhere else, and this is what it does without one. It still asks Cloudflare what its list would change (`POST …/domains/changeset?replace_state=true`, whose answer has the lists `added`, `removed`, `updated` and `conflicting`), but the answer decides nothing: an error from that question is passed over, and nobody is asked anything. It then sets `override_existing_origin` and `override_existing_dns_record` to true and sends the whole list (`PUT …/domains/records`, with `override_scope: true`). Of plain routes the code says outright: "PUT will delete previous routes on this script." Of custom domains it has no such sentence.
- So a DNS record named `demo` that was already in the zone would be replaced without a question, as `docs/SECURITY_PRIVACY.md`, section 6, says of every address of the domain. The product owner told the orchestrator on 24 November 2026 that no record of that name needs keeping.
- Cloudflare's page on custom domains (`developers.cloudflare.com/workers/configuration/routing/custom-domains/`, last changed 12 November 2026): "When you delete a Custom Domain, the associated Advanced Certificate is **not** automatically deleted. You must manually remove the certificate from the Cloudflare dashboard under **SSL/TLS** > **Edge Certificates**". It does not say what becomes of the DNS record. The API's page on detaching a domain (`developers.cloudflare.com/api/resources/workers/subresources/domains/methods/delete/`) says: "Both the Worker and all of its previews are no longer routable using this domain."

So the deploy is expected to take the old address from the Worker by itself, and that is not proven until it has run. Each deploy therefore ends with a look of its own at `dk.nucleate.app` (`scripts/lib/address-before.mjs`). It asks from outside, as a stranger does, sends nothing of the deploy along and follows no redirect: does this app answer there (`GET /api/health`), and has it a demo door (`GET /api/demo/people`, where only 404 says there is none)? While the preview is still found there the look is made again, every five seconds for a minute, and then the deploy fails and says what a person does. An answer that is not the preview's passes, and the line says what it was: a page of Cloudflare's or of another site where DNS still answers, a redirect, or this app without a demo door. No answer at all is believed only the second time running, since one request that failed says nothing of what stands there.

The look has an end. It is removed, with the old address's name in `scripts/lib/published.mjs`, in the change of Epic 12 that puts production at `dk.nucleate.app`: what stands there then is production's, and no deploy of the preview asks anything of it. The refusal of a build that names that address stays.

**What was bound to the old address, and what becomes of it.**

- **The demo door's code** is a variable of the Worker and moves with it: the same code opens the door at the new address.
- **A device's proof that it typed the code** is a cookie that a browser keeps for one exact host (`__Host-demo-door`), and no browser sends it to another. So each device types the code once more, at `https://demo.nucleate.app/demo`. The hashes of the old proofs stay in the directory and open nothing without their cookies.
- **A session** is such a cookie too (`__Host-session`). Every deploy signs everybody out in any case.
- **The Claude connector** names itself by the address it is asked at: its `/mcp`, the two documents under `/.well-known/`, where a client registers and where it gets its tokens, and the consent screen. A token is good at the `/mcp` it was approved at and nowhere else, and an approval given at one address does not renew at another: `apps/worker/src/connector/connector.test.ts` holds both. Claude keeps a connector by its address. So the connector is added again in Claude, as below. What the directory kept of the old one, as hashes, opens nothing at the new address and runs out by itself: an approval thirty days after it was given, a registration ninety days after it was last used.
- **Whether a request comes from the app's own page** is asked by holding the browser's `Origin` against the address the request itself came to (`apps/worker/src/auth/own-page.ts`). The connector lets in a page of that same address, of `claude.ai` and of the member's own device, and sends a member's access to Claude's callback or to the member's own device and nowhere else. No host of the preview is written anywhere in the Worker or the web app, and nothing reads a `Referer`. Nothing there changed.
- **A sign-in link or an invitation** carries the address it was asked for at. A deploy empties the inbox, so none from the old address is left.
- **What people kept**: a bookmark, an icon on a phone's home screen, and the preview's line in an epic's pull request. They name the old address until somebody changes them.

**What is done once, after the first deploy to the new address.** Steps 1 to 4 are the product owner's.

1. Read the end of the Preview run's deploy step. "The address the preview had before, dk.nucleate.app, is not the preview's any more: …" means that nothing of the preview answers there. A red step that says "The preview still answers at dk.nucleate.app" means Cloudflare kept the address on the Worker: see "If the old address still answers", below.
2. On each device, open `https://demo.nucleate.app/demo` and type the door's code, the same one as before ("Going in", above, says where it is). Press Open the preview, then a name. Replace a bookmark or a home-screen icon that names the old address.
3. In Claude, remove the connector `nucleate.app (preview)`, which names the old address. Then add it again with the steps in `docs/spikes/na-18-connector.md`, entering `https://demo.nucleate.app/mcp` at step 3: Add, Add custom connector, the name `nucleate.app (preview)` and that address, Continue, keep what is marked Detected, Add, Connect. The browser opens `demo.nucleate.app`: sign in with demo data as, for example, Asta Example, lead, and press Allow access. In a chat, ask "Who am I in nucleate?".
4. In the Cloudflare dashboard, look at what the old address left behind. This step, like the steps under "If the old address still answers", holds only while nothing of Epic 12 stands at `dk.nucleate.app`: once production is there, a record and a certificate of that name are production's, and nothing of them is deleted. Under the domain `nucleate.app`, DNS, Records: there should be a record `demo` and none named `dk`. Under SSL/TLS, Edge Certificates: a certificate for `dk.nucleate.app` is expected to be listed still, since Cloudflare's page says that none is deleted with its custom domain. The same page says that leaving it "does not affect functionality"; deleting it there is tidier.
5. The cloud environment `nucleate-app`, which the build's sessions run in, already reaches `demo.nucleate.app` (the product owner approved that on 24 November 2026) and still reaches `dk.nucleate.app`. Once the move is proven, `dk.nucleate.app` comes off its hosts, so that no session keeps an opening to the address real members will use: the orchestrator proposes the change, and the product owner approves it.

Whoever keeps the pull requests then changes the preview's line in them to the new address. Until the line in the pull request of Epic 1 names it, a recording of story 1.5's first criterion fails at "The epic's pull request on GitHub names the preview".

**If the old address still answers** after a deploy, as the preview. These steps hold only while nothing of Epic 12 stands at `dk.nucleate.app`. Once production is there, a red look is a question for whoever runs production: the deploy's look should have gone with that change, and nothing is removed or deleted.

1. In the Cloudflare dashboard: Workers & Pages, the Worker `nucleate-app-preview`, Settings, Domains & Routes.
2. In that list, remove `dk.nucleate.app`, which is listed as a custom domain. Leave `demo.nucleate.app` as it is. The page's own words for removing were not seen from a build session: Cloudflare's documentation names the page and no more.
3. Under the domain `nucleate.app`, DNS, Records: if a record named `dk` is still there after that and it points at the Worker `nucleate-app-preview`, delete it. A record named `dk` that points anywhere else is not the preview's: leave it, and ask who made it.
4. Start the deploy again (the repository, Actions, Preview, Run workflow, the epic branch) and read its last lines. Or ask from anywhere: where `curl -s https://dk.nucleate.app/api/health` says `{"app":"nucleate.app"}`, `curl -s -o /dev/null -w '%{http_code}\n' https://dk.nucleate.app/api/demo/people` must say 404. Anything else from this app is the preview's demo door.

### When it fails

- "GitHub holds no secret named CLOUDFLARE_API_TOKEN that this branch may use": the steps above are not done, or the environment's branch rule does not match the branch.
- "The preview shows an epic branch, and … is not one": it was started by hand on another branch. On Pro, GitHub may refuse first, in its own words: the branch is not allowed to deploy to `preview`.
- "This build does not go to the preview: …": the Worker's configuration was changed so that the build names another Worker, account, address, database or chapter store, does not switch off the address of each version (`preview_urls`), exports anything but its one chapter store, or has a binding of a kind the preview's build is not known to have. That refusal is the point; fix the configuration, or, if the preview is to get something new, name it in `scripts/lib/builds.mjs` in the same change.
- "There is no build to deploy": the deploy command builds nothing. `pnpm build:preview` first.
- Anything Cloudflare says is printed as Wrangler said it, with the seed token and the demo door's code blanked.
- "The preview still answers at dk.nucleate.app, the address it had before, a minute after the deploy: …": the deploy's last look found this app with a demo door at the address the preview left on 24 November 2026. The new version is on the preview all the same, and its demo data is loaded. "If the old address still answers", above, has the steps, and says when they no longer hold: once production stands at that address, nothing there is removed.
- "The preview names its demo people to a browser that has not typed the code", "The preview did not take the code this deploy handed it", "The preview offers … people, not the ten of the demo data", "Signed in as alpha.lead, the preview says …", "The preview's door answered …": the deploy went in through the demo door with the code and did not find what must be there. The new version is on the preview all the same. Read the sentence: it names what answered wrongly.

## 2. The gallery is published by the session

The gallery is two things in Cloudflare under one name, `nucleate-app-evidence`:

- **an R2 bucket**, in the EU jurisdiction, which holds the pages, the still pictures and the videos;
- **a Pages project** with one function, `apps/gallery/_worker.js`, which answers every request to the gallery's address with a file from that bucket. It reads that one bucket, writes nothing and knows no secret. It serves a video in the pieces a phone asks for, so a phone can seek, and sets the headers: not to be indexed, nothing loaded from anywhere else. An address that is no file's, one with an empty part such as `//example.com/x` among them, answers 404 with the gallery's own page: the function sends a visitor on only from a story's address to the same address with a slash, never to another site.

Both take the account's token in a plain request, which a session can send. The videos in the gallery are therefore the files that were recorded and judged, not a second recording made elsewhere.

```
pnpm seed
pnpm e2e:evidence e2e/na-15.spec.ts     # about six minutes, nothing else running in the checkout
pnpm evidence:publish
```

`pnpm evidence:publish` takes the MP4 of every passed test named `AC<n>: …` from the last recording, and:

1. makes the gallery's home if it is missing: the bucket, the project's permission to read it, and the function as the checkout has it. A function that has not changed is not deployed again. One that has is deployed from whatever checkout publishes, reviewed or not: `docs/SECURITY_PRIVACY.md`, section 6, says what that means, and to publish from a checkout whose function is the reviewed one;
2. sends the story's videos and still pictures to the bucket;
3. writes every page anew: the index, each story's page, and the page for an address that has nothing. A story's page says beside each video that its test passed and on which day it was recorded: the day is kept with the video when it is published. Of a story it sends, a criterion whose test did not pass in that recording, or was not part of it, says "No video yet", whatever was published of it before: so a story is recorded whole before it is published. The stories published before are the ones the bucket's own list (`gallery.json`) names, and their videos stay where they are;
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
| DNS record | `demo` in `nucleate.app` | Cloudflare, at the first deploy after 24 November 2026 | Not there until then. Until then the record is `dk`, made at the first deploy of all, which that deploy is expected to take away, with a certificate for `dk.nucleate.app` that stays until a person deletes it: section 1, "The preview's address moved" |

The account also holds one R2 bucket that is not this project's. Nothing here names it.

| Variable | `DEMO_CODE`, on the Worker `nucleate-app-preview` | The first deploy after answer A18 | The demo door's code, as plain text so that it can be read in the dashboard. Kept by every later deploy. Section 1 |

The Claude connector (story 1.6) added nothing to this list: no KV namespace, no secret, no binding. What it keeps is a table of the preview's directory, which the deploy command creates with the directory's other migrations. The demo door's code added that one variable, and one more table to the same directory: the browsers that typed the code, as hashes. Each deploy adds one row to it, for its own look through the door. The demo inbox added nothing: its emails are rows of the directory's `outbox` table, which was there, and each deploy's reset empties it.

## 4. After a deploy: what to read

What to read after the merge of an epic's pull request, which is the acceptance, is in `docs/tracker/README.md` under "Acceptance from GitHub".

A push to an epic branch starts up to three runs on GitHub: **Preview**, which deploys; **Checks**, on the epic's pull request; and **Acceptance**, its rehearsal on a demo board, when the push changes the acceptance workflow or its scripts. The first deploy is the push that brings story 1.5 to `epic/1-foundations`.

**The Preview run** (the repository, Actions, Preview; or `gh api repos/<owner>/<repository>/actions/workflows/preview.yml/runs?per_page=1`). Its job is "Deploy the preview". Read its steps in order:

| Step, or line of the deploy step | Green means | Red means |
| --- | --- | --- |
| The job starts at all | GitHub opened the environment `preview` for this branch | GitHub's own words on the run: the environment's branch rule does not match the branch |
| Is the Cloudflare token there? | The environment holds a secret named `CLOUDFLARE_API_TOKEN` | "GitHub holds no secret named CLOUDFLARE_API_TOKEN that this branch may use": the secret is not in the environment `preview`, or is named otherwise |
| Install what the lockfile names | | The registry, or a lockfile that does not match `package.json` |
| Build the app for the preview | The app is built, without the token anywhere near | The build's own words, or "This build does not go to the preview: …": the code or the configuration, not Cloudflare |
| Deploy the preview: "Reading what the build says of itself" | The build is the preview's own and carries no secret | "This build does not go to the preview: …" or "The build carries a secret, in …": the configuration or the build, not Cloudflare |
| "The demo door keeps its code." | The token could read the Worker's settings, and the code is the one the devices have typed | This line never stops a deploy. "The demo door has a new code: the preview had none." is right once, at the first deploy after answer A18, and after `DEMO_CODE` was deleted in the dashboard. "…the preview's was not one a deploy makes, and is replaced." means somebody wrote a code by hand in the dashboard. With anything else after the colon it is Cloudflare's own words on why the settings could not be read, most likely the token (Workers Scripts): every deploy then makes a new code, every device has to type it again and the connector is added again, until that is put right. On GitHub a new code is also a warning on the run's page, "The demo door has a new code", so that nobody has to read the log to learn why a device is asked again. Not tried with GitHub's token: the first deploy shows which line it prints |
| "Bringing the preview's directory up to date" | The token may change D1, and the migrations ran | "The migrations did not apply", with Wrangler's words. An authentication error here is the token: D1 Edit |
| "Deploying to the preview" | Cloudflare took the Worker, its chapter stores in the `exports` form, the seed token as a secret, and the address `demo.nucleate.app` as a custom domain, the only one in the list it sends | "The deploy failed", with Wrangler's words above it. An authentication error is the token: Workers Scripts Edit for the Worker, Workers Routes Edit for the address. A refusal that names the Durable Object or its migration is the `exports` form |
| "Loading the demo data afresh" | Within five minutes the address answered with a certificate, and within two more the new version took the seed token and the reset reached the directory and the chapter stores, which the code asks for in the EU jurisdiction and nowhere else. From the second deploy on, the version before answers for some seconds and refuses the new token: the reset is asked for again until the new one takes it | "did not answer within five minutes": the DNS record or the certificate. "did not reset its demo data within two minutes of the deploy: it last answered with status 401": the secret did not arrive with the deploy. Status 500: the directory or the chapter stores, so read the EU jurisdiction and the `exports` form first |
| "Going in through the demo door with its code", then a line that starts "The demo door opened with its code" | The new version tells a browser without the code nobody's name, took the code this deploy handed it, offers the ten demo people and nobody else, signed `alpha.lead` in as a lead of Alpha and out again, and has no door for a name that is not in the demo data. The line is also left on the job, as a note of the run: it is what the test of story 1.5's first criterion, and the gate of an epic, read as the proof of a sign-in on the preview (question Q45) | "Stopped." with one of the sentences under "When it fails". The step is red, and the new version is on the preview |
| "Asking at the address the preview had before", then a line that starts "The address the preview had before, dk.nucleate.app, is not the preview's any more" | Asked from outside, as a stranger asks, `dk.nucleate.app` is not this app with a demo door. The line ends with what stands there instead: "nothing answered there, asked twice" (no record), "what answers there is not this app" with the status (a page of Cloudflare's, another site, a redirect), or "the app that answers there has no demo door" | "Stopped. The preview still answers at dk.nucleate.app, the address it had before, a minute after the deploy": Cloudflare did not take the old address from the Worker. The step is red, and the new version is on the preview. Section 1, "If the old address still answers", which holds only while nothing of Epic 12 stands at that address |
| "The preview is at https://demo.nucleate.app with the demo chapters Alpha and Beta." | The deploy is whole | |

**Then, from anywhere:**

1. `curl -s https://demo.nucleate.app/api/health` answers `{"app":"nucleate.app"}`.
2. Open `https://demo.nucleate.app/demo` on a phone. A device that has not typed the demo door's code is asked for it, once (section 1). Then press a name. The chapter's home opens and says who you are. In a private window the same address shows the field and no name: that is what a stranger gets. Then, once after the deploy that brings the demo inbox, try it by hand as section 1 says, a sign-in link and an invitation: no test and no deploy step does that on the real preview, because none may ask for a link there without the code. Right after a deploy the inbox is empty. In the private window, `/demo/inbox` shows the code's field, and asking for a link on the sign-in screen says "This preview is closed to visitors".
3. `curl -s -H 'Accept: text/html' https://demo.nucleate.app/ | grep -o '<script[^>]*>'` shows one script, the app's own from `/assets/`. Ask as a browser does, with that `Accept`: without it Cloudflare adds nothing and the answer proves nothing. A second script, from `static.cloudflareinsights.com`, is Cloudflare's Web Analytics, written into the page on its way; the page's policy refuses it, and the recording of criterion 1 fails at its last step. Then read `cache-control` in `curl -sI -H 'Accept: text/html' https://demo.nucleate.app/`. Without `no-transform`, the deploy is older than the fix of 21 November 2026 (answer A15). With it, Cloudflare does not keep to the word for a page that a Worker's files serve, and the app has no second way: Cloudflare documents one other, the setting itself (Web Analytics, Manage site, Disable), which is the product owner's to change.
4. The Claude connector answers: `curl -s -o /dev/null -w '%{http_code}' -X POST https://demo.nucleate.app/mcp` says 401, and `curl -s https://demo.nucleate.app/.well-known/oauth-protected-resource/mcp` names `https://demo.nucleate.app/mcp`. A 405, or a page, means the deploy is older than story 1.6. The address to give Claude, and the steps, are in `docs/spikes/na-18-connector.md`.
5. Open the epic's pull request. See whether GitHub shows the deployment there with its address, and note which it is: GitHub's documentation, as far as it was read on 20 November 2026, does not promise it for a deploy that a push started. Then add the preview's line to the pull request's text (the gallery's is there since 20 November 2026): that line is what the first criterion's test looks for.
6. On a builder's machine, with nothing else running in the checkout: `pnpm seed`, then `pnpm e2e:evidence e2e/na-17.spec.ts`. It is a recording, so it asks the real preview, the gallery, the pull request and GitHub. Ten of its twelve tests must pass: the first three criteria, the test "The preview keeps shut what must be shut", the one that tries what is asked of a story's page on pages that are wrong, and the five of the demo page. A recording is a stranger on the preview and has no code: the test of criterion 1 shows there that the demo page asks for the code and that the door is shut without it, shows the demo people on the app of its own machine, and reads on GitHub the line the newest deploy left when it went in with the code. Before the first deploy with the door's code that line is not there, and a recording of criterion 1 fails. The test of criterion 2 asks of each story's page in the gallery what the board says is published of it: the video where QA's newest recording of a criterion passed, "No video yet" where it did not (`docs/TEST_STRATEGY.md`, section 6). So it passes while this story's own page has no video yet for criteria 4 and 5, or for criterion 2 itself. A test that fails names the step, and the step names the thing that is not right. The tests of criteria 4 and 5 end failed, by design, with the sentence "Only a rehearsal has run", until the product owner has merged Epic 1's pull request and, for criterion 5, returned a story with a comment: `docs/TEST_STRATEGY.md`, section 6. The product owner accepts the story with these two named as not proven before the merge, and they are recorded again after it (answer A14). After the merge the whole spec is recorded and then published, never criteria 4 and 5 alone: a publish writes a story's page from the last recording only.
7. `pnpm e2e e2e/na-17.spec.ts` passes with or without a preview. What it found outside is in its output, one line for each thing, starting with the criterion and "outside this commit". The line that ends "nothing was added on its way" is step 3 asked by the test: it names any script the app did not send, and what the page was sent with. After a good deploy no such line says "Not proven in this run", except the two of criteria 4 and 5 that say "Only a rehearsal has run", and, inside a run of the checks on GitHub, the two about the pull request's text, which that run's token may not read.

**The deploy is not right when** the Preview run is red; when it is green and the address does not answer as above; when a name on the demo page does not sign in (the chapter stores); when the demo page shows a name to a browser that has never typed the code; when `curl -s -o /dev/null -w '%{http_code}' https://demo.nucleate.app/api/demo/chapters` answers anything but 404 (the preview would be running as the local app does); when `curl -s -o /dev/null -w '%{http_code}' https://demo.nucleate.app/api/demo/inbox` answers 200 (the inbox would be open to everybody; 401 is right, and 404 is a deploy from before the inbox); when `dk.nucleate.app` answers as this app and `curl -s -o /dev/null -w '%{http_code}' https://dk.nucleate.app/api/demo/people` says anything but 404 (the preview would still stand at the address it had before, which is kept for real members; no answer, another site and 404 are right); or when the recording of the test "The preview keeps shut what must be shut" fails.
