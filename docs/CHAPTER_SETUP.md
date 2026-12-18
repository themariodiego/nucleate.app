# Set up a new chapter in 30 minutes

Start a closed workspace for a Nucleate chapter without asking the app’s builders. Each chapter’s members, tasks, playbooks, events, focus sessions, XP, growth records, partners and settings live in that chapter’s own isolated store in the EU. No other chapter—and not even the person who runs the setup command—can open it.

Choose the path that fits your chapter (decision A29):

- **Path 1 — Add your chapter to a shared Nucleate deployment (~5 minutes).** Best when an operator already hosts `nucleate.app` for multiple chapters.
- **Path 2 — Deploy your own chapter workspace from scratch (under 30 minutes).** Best when your chapter wants its own Cloudflare account, database and domain.

---

## What you need before you start

Prepare four details for your chapter:

1. **Chapter name** — 1 to 60 characters on one line (for example, `"Nucleate Nordic"`).
2. **Short name (`slug`)** — 2 to 32 lowercase letters, digits and single hyphens, starting with a letter (for example, `nordic`). This appears in your chapter’s web address (`/<slug>/home`). Reserved words like `api`, `demo`, `mcp` and `oauth`, and the demo names `alpha` and `beta`, cannot be used.
3. **Home country** — two-letter ISO 3166-1 code (for example, `DK` for Denmark or `SE` for Sweden). Your chapter starts in that country’s currency (`DKK`, `SEK`, `EUR`, `USD`, etc.); a lead can change it later in Settings.
4. **First lead’s email** — the address that receives the single-use 14-day invitation link to open the chapter.

---

## Path 1 — Add a chapter to a shared deployment (~5 minutes)

Use this path when a host operator already runs an instance of `nucleate.app`.

### Prerequisites

- **Node.js 22.18 or newer** and **pnpm 10 or newer** on the operator’s machine (`pnpm app:doctor` checks both).
- The host deployment’s **`OPERATOR_TOKEN`** (at least 32 characters; `pnpm app:setup` generates a 64-character hex token in `apps/worker/.dev.vars` for local runs). The operator never shares this token with chapters, and the token opens no chapter’s data.

### Step 1 — Create the chapter and invite the first lead (~1 minute)

From the repository root, the operator runs:

```sh
# Against a live production deployment (reads OPERATOR_TOKEN from the shell):
OPERATOR_TOKEN="<your-operator-token>" pnpm chapter:create \
  --origin https://dk.nucleate.app \
  --name "Nordic Chapter" \
  --slug nordic \
  --country DK \
  --lead lead@example-chapter.org
```

All four chapter flags (`--name`, `--slug`, `--country`, `--lead`) are required. Pass `--origin <https://domain>` to create the chapter against a live deployment (reading `OPERATOR_TOKEN` from `process.env.OPERATOR_TOKEN` without starting the local dev server). Omit `--origin` to rehearse against your local dev server (`pnpm dev`), where `OPERATOR_TOKEN` is read from `apps/worker/.dev.vars` and no email leaves your machine.

What this single command does:

- Creates an empty, isolated `ChapterStore` Durable Object with its own SQLite database (in the EU jurisdiction outside local dev).
- Sets the chapter’s starting currency from `--country` (for example, `DKK` for `DK`).
- Loads the chapter’s starter content so the workspace is ready to edit immediately (see [Starter content ready to edit](#starter-content-ready-to-edit)).
- Records the chapter in the `DIRECTORY` database and issues a single-use, 14-day invitation to `--lead` via Resend in production (or the local outbox locally).
- Prints **no link and no token**. The operator is not a member of the chapter and `OPERATOR_TOKEN` cannot open any `/api/c/<slug>/*` route.

> **Local vs. production note:** Without `--origin`, `pnpm chapter:create` reads `OPERATOR_TOKEN` from `apps/worker/.dev.vars` and talks to the local dev server (`APP_ORIGIN`, defaulting to `http://localhost:5173`), where no email leaves your machine and the invitation is written to the local outbox (see `docs/ARCHITECTURE.md`, section 4, and `Q50`). With `--origin https://dk.nucleate.app` (or your own production domain), `POST /api/operator/chapters` runs against the live Worker (`servedIn('local', 'production')`) and delivers the single-use invitation link directly to the first lead’s email via Resend.

### Step 2 — First lead signs in and sets their profile (~2 minutes)

1. The first lead opens the single-use invitation link from their email (valid for 14 days) and presses **Accept invitation** (the confirmation step stops email link scanners from burning one-time links).
2. On first sign-in, the app welcomes them to the chapter and asks for their **Name** (plus optional short line, study/work area, skills, photo and time zone).
3. Press **Save and continue**. They land on `/<slug>/home` as a **lead** of the new chapter.

### Step 3 — Verify starter content and configure the chapter (~2 minutes)

1. **Home (`/<slug>/home`):** Confirm the **Your first steps** onboarding checklist shows all 5 starter steps (`Complete your profile` is already ticked once your name is saved).
2. **Playbooks (`/<slug>/playbooks`):** Open **Welcome to your chapter workspace**, press **Edit playbook**, adapt the text for your chapter, **Preview**, and **Publish**.
3. **Board (`/<slug>/board`):** Confirm the **3 example tasks** are live in the **Open** column and ready to claim, assign, comment on, or complete.
4. **Settings (`/<slug>/settings`):** Set your chapter’s time zone, week start, accent colour, budget approval limit, currency (if different from home country), and leaderboard preference.
5. **Teams & Invitations:** Create your initial teams (`/<slug>/teams`), then invite your founding team individually (`/<slug>/invitations`) or upload a CSV file (`/<slug>/settings/import`, up to 50 invitations per batch).

### Quick verification checklist

- `curl -s <your-origin>/api/health` returns `{"app":"nucleate.app"}`.
- Opening `/<slug>/home` signed out redirects to sign-in (and never leaks chapter data).
- The first lead sees **Welcome to your chapter workspace** under Playbooks, **Your first steps** (5 steps) on Home, and **Open 3** on Board.
- Re-running `pnpm chapter:create` with the same `--slug` is refused cleanly (`The short name <slug> is already taken. Choose another.`).

---

## Path 2 — Deploy your own chapter workspace from scratch (under 30 minutes)

Follow this path to run an independent deployment in your chapter’s own Cloudflare account.

### Minute-by-minute time budget (28 minutes total)

| Minutes | Step | Outcome |
| --- | --- | --- |
| 0–5 | Create or open accounts (GitHub, Cloudflare, Resend, domain DNS) | Accounts ready, Cloudflare Workers Paid enabled |
| 5–10 | Clone repository, run `pnpm install` and `pnpm app:doctor` | Local tools verified (`Node >= 22.18`, `pnpm 10+`) |
| 10–16 | Create EU D1 database, add `env.production` to `apps/worker/wrangler.jsonc`, apply migrations | EU `DIRECTORY` database migrated |
| 16–20 | Generate and upload Worker secrets, run `pnpm check`, build and deploy Worker | Production Worker live on your custom domain |
| 20–24 | Create the chapter via `POST /api/operator/chapters` (or `pnpm chapter:create` locally) and open the first-lead invitation | New chapter live with first lead signed in |
| 24–28 | Verify and edit starter playbook, onboarding checklist and 3 example tasks; run security checks | Workspace verified and ready for founding members |

### Accounts and costs

Every external account needed to host a chapter workspace, what it does, and what it costs in USD (for a typical 30–100 volunteer chapter):

| Account | What it does | Required plan | Estimated cost | Notes |
| --- | --- | --- | --- | --- |
| **GitHub** | Stores your fork of the repository and optionally runs CI checks (`.github/workflows/checks.yml`) | Free (or GitHub Pro for branch rulesets on a private repo) | **$0/month** (Pro optional: $4/month) | Public repos get branch protection free; private repos need Pro for GitHub branch rulesets |
| **Cloudflare** | Hosts the single Worker (`nucleate-app`), static web app assets, EU `DIRECTORY` D1 database, per-chapter EU `CHAPTER` Durable Objects (SQLite), DNS and SSL | **Workers Paid** (required for Durable Objects with SQLite storage) | **$5/month** | Base plan includes 10M Worker requests, Durable Object SQLite usage and D1 usage—plenty for 15–150 volunteers. Use a **separate Cloudflare account** for production, never shared with any demo/preview account (decision A24) |
| **Resend** | Sends transactional sign-in links, invitations, weekly digests and release notes | Free (up to 3,000 emails/month, 100/day) | **$0/month** (Pro: $20/month if >3,000/month) | Verify your sending domain (DKIM/SPF) in Resend. Note: Resend stores account and delivery metadata in the **United States**, while chapter data stays stored in the **EU** (see Q19) |
| **Domain registrar** (e.g. Cloudflare Registrar) | Registers your custom domain if you do not already own one | At-cost domain registration | **~$10–$15/year** ($0 if using an existing chapter domain/subdomain) | Point your domain’s DNS to your production Cloudflare account. Per **A25** (with **A24**), the preview lives at `demo.nucleate.app`, the real-member pilot is reserved at `dk.nucleate.app`, and `nucleate.app` opens to real users later; note open item **Q60**: Cloudflare subdomain-as-a-separate-zone requires Enterprise, so host your chapter on a domain owned by your production Cloudflare account |
| **Claude** *(optional)* | Lets members connect Claude (`claude.ai` or Claude Code) to `https://<your-domain>/mcp` | Each member’s own Free, Pro, Max or Team account | **$0/month** chapter cost | No API key or paid connector tier needed; a Claude Team owner can add the connector once for the org |
| **Slack** *(optional)* | Posts allowlisted public chapter updates (new/completed tasks, published events, published playbooks) via an incoming webhook | Existing chapter Slack workspace (Free or paid) | **$0/month** extra | Configured per chapter by a lead in Settings; private data (1:1s, goals, partners, feedback, focus time) is never sent |

**Total estimated cost:** **~$5/month** (plus **~$10–$15/year** if registering a new domain).

### Every Worker binding, variable and secret

Every setting in the codebase (`apps/worker/wrangler.jsonc`, `apps/worker/worker-configuration.d.ts`, `apps/worker/src/slack/adapter.ts`, and `.dev.vars.example`):

#### Cloudflare bindings (`apps/worker/wrangler.jsonc`)

| Name | Type | Purpose | Production setting |
| --- | --- | --- | --- |
| `DIRECTORY` | D1 database (`d1_databases`) | Sign-in tokens, sessions, chapter directory, memberships, invitations, releases, connector OAuth records, outbox | Create in EU (`--jurisdiction eu`; EU hint `weur`). Set `migrations_dir: "migrations/directory"` |
| `CHAPTER` | Durable Object (`durable_objects.bindings`) | One isolated SQLite database (`ChapterStore`) per chapter, accessed via `env.CHAPTER.jurisdiction('eu')` outside `local` | `{ "name": "CHAPTER", "class_name": "ChapterStore" }` with top-level `"exports": { "ChapterStore": { "type": "durable-object", "storage": "sqlite" } }` |
| `assets` | Static SPA assets | Serves the built React web app from the same origin | `not_found_handling: "single-page-application"`, `run_worker_first: ["/api/*", "/mcp", "/oauth/*", "/.well-known/*"]` |

#### Environment variables (`vars` in `wrangler.jsonc` / local `.dev.vars`)

| Name | Where set | Purpose | Production value |
| --- | --- | --- | --- |
| `ENVIRONMENT` | `wrangler.jsonc` (`env.production.vars`) | Controls runtime environment guards (`local`, `preview`, or `production`). Demo routes and `/components` are compiled out when `CLOUDFLARE_ENV` is neither `local` nor `preview` | `"production"` |
| `APP_ORIGIN` | `env.production.vars` & `.dev.vars` | Trusted public `https://` origin used for all outbound email links in production (never trusting untrusted request `Host` headers, per Q48); locally defaults to `http://localhost:5173` | `"https://dk.nucleate.app"` (or your chapter’s `https://` domain) |
| `EMAIL_PROVIDER` | `.dev.vars` / `env.production.vars` | Selects email delivery mode (`outbox` in local/tests/preview; `resend` for live production email via `apps/worker/src/mail/`). Local and preview always use `outbox` even if set to `resend` | `"resend"` |
| `RESEND_FROM` | `env.production.vars` | Verified sender address on your Resend domain (for example, `Nucleate <noreply@nucleate.app>`) | Your verified Resend sender address |
| `MAINTAINER_EMAIL` | `env.production.vars` *(optional)* | Destination address for lead-escalated maintainer feedback handoffs in production (omitted to keep handoffs recorded in-chapter without sending external email) | Optional non-personal role inbox (for example, `maintainers@nucleate.app`) |
| `SLACK_PROVIDER` | `env.production.vars` *(optional)* | Controls outbound Slack webhook delivery (`apps/worker/src/slack/adapter.ts`). Defaults to safe `outbox` (zero outbound network calls) | Omit or `"outbox"` to keep Slack offline; set `"webhook"` to enable live Slack incoming webhooks |
| `DEMO_CODE` | Preview Worker only | Plain variable managed by `pnpm deploy:preview` to gate the preview demo door | **Never set in production** |

#### Secrets (set via `wrangler secret put`; never commit to git)

| Name | Where set | Purpose | How to generate / obtain |
| --- | --- | --- | --- |
| `OPERATOR_TOKEN` | Worker secret (`wrangler secret put`) | Authorizes `POST /api/operator/chapters` (`pnpm chapter:create`) and nothing else; minimum 32 chars, opens no chapter store | `openssl rand -hex 32` (64 hex characters) |
| `SESSION_SECRET` | Worker secret (`wrangler secret put`) | 32-byte secret listed in `.dev.vars.example` (session tokens themselves are random 256-bit values stored hashed in D1 with `__Host-session` cookies) | `openssl rand -hex 32` (64 hex characters) |
| `RESEND_API_KEY` | Worker secret (`wrangler secret put`) | Authenticates transactional email requests to Resend when `EMAIL_PROVIDER=resend` | Resend Dashboard → API Keys → Create API Key (Sending access only, restricted to your domain) |
| `SEED_TOKEN` | Local `.dev.vars` / preview deploy only | Authorizes demo reset (`POST /api/demo/reset`) in local and preview builds | **Never set in production** |
| `CLOUDFLARE_API_TOKEN` | GitHub Actions `production` environment secret *(optional)* | Used only if deploying via GitHub Actions; never a Worker secret | Cloudflare Dashboard → Manage Account → Account API Tokens (scoped to the production account & zone only) |
| `FIRST_LEAD_EMAIL` | GitHub Actions `production` environment secret *(optional)* | Encrypted first-lead email used only when creating a chapter during one-click GitHub Actions deploy (never a Worker secret and never a plaintext workflow input) | GitHub → Settings → Environments → `production` → Add environment secret (can be cleared after the chapter is created) |

> **No KV namespace or `CONNECTOR_SIGNING_KEY` needed:** The Claude MCP connector (`@cloudflare/workers-oauth-provider`) stores hashed OAuth codes, tokens and client registrations directly in the EU D1 `connector_records` table (`apps/worker/src/connector/records.ts`).

> **Production readiness status:** Live Resend delivery (`apps/worker/src/mail/`), HTTPS `APP_ORIGIN` link construction, link-scanner-safe sign-in/invitation confirmation buttons (`Q48`), per-IP/email/chapter rate limiting (Story 12.8), `env.production` for `dk.nucleate.app`, and all four production environment guards (`outbox.ts`, `build-switches.mjs` / `vite.config.ts`, `operator.ts`, `connector.ts` + `consent.ts`) are wired and ready. Before inviting real members on a public domain (`A25`: preview at `demo.nucleate.app`, real-member pilot at `dk.nucleate.app`, `nucleate.app` later), confirm your Resend domain DNS verification, swap in your real EU D1 `database_id` in `apps/worker/wrangler.jsonc`, upload the three production secrets, and review `Q19` (HQ data controller notice) and `Q60` (subdomain/account routing under `A24`/`A25`).

---

### Step-by-step deployment commands

#### Step 1 — Clone the repository and verify tools (minutes 5–10)

```sh
git clone <your-fork-url> nucleate-app
cd nucleate-app
pnpm install
pnpm app:doctor
```

Confirm Node `>= 22.18` and pnpm `10+` pass.

#### Step 2 — Sign in to Cloudflare and create the EU directory database (minutes 10–13)

Make sure you are signed in to your **production** Cloudflare account (separate from any demo/preview account, per A24) with **Workers Paid** enabled:

```sh
pnpm --filter @nucleate/worker exec wrangler login
pnpm --filter @nucleate/worker exec wrangler d1 create nucleate-directory-production --jurisdiction eu
```

*(If your Cloudflare CLI version prompts for a location hint instead of jurisdiction, use `--location weur` or confirm EU jurisdiction in the Cloudflare Dashboard under Workers & Pages → D1.)*

Copy the `database_id` printed by Wrangler.

#### Step 3 — Configure `env.production` in `apps/worker/wrangler.jsonc` (minutes 13–15)

`apps/worker/wrangler.jsonc` already includes `"production"` under `"env"` configured for the `dk.nucleate.app` pilot. Replace the placeholder `database_id` UUID with the real EU D1 UUID printed in Step 2 (and update `account_id`, `routes`, `APP_ORIGIN`, and `RESEND_FROM` if deploying to your chapter’s own domain and Cloudflare account):

```jsonc
"production": {
  "name": "nucleate-app-production",
  "account_id": "<your-production-cloudflare-account-id>",
  "routes": [{ "pattern": "dk.nucleate.app", "custom_domain": true }],
  "workers_dev": false,
  "preview_urls": false,
  "vars": {
    "ENVIRONMENT": "production",
    "APP_ORIGIN": "https://dk.nucleate.app",
    "EMAIL_PROVIDER": "resend",
    "RESEND_FROM": "Nucleate <noreply@nucleate.app>"
    // Optional: add "MAINTAINER_EMAIL" or "SLACK_PROVIDER": "webhook"
  },
  "secrets": { "required": ["OPERATOR_TOKEN", "SESSION_SECRET", "RESEND_API_KEY"] },
  "d1_databases": [
    {
      "binding": "DIRECTORY",
      "database_name": "nucleate-directory-production",
      "database_id": "<your-d1-database-id>",
      "migrations_dir": "migrations/directory"
    }
  ],
  "durable_objects": {
    "bindings": [{ "name": "CHAPTER", "class_name": "ChapterStore" }]
  }
}
```

> Never put real secrets in `wrangler.jsonc`, and never set `SEED_TOKEN` or `DEMO_CODE` in `production`.

#### Step 4 — Apply D1 directory migrations (minutes 15–16)

```sh
pnpm --filter @nucleate/worker exec wrangler d1 migrations apply DIRECTORY --env production --remote
```

*(Each chapter’s `ChapterStore` Durable Object applies its own SQLite migrations automatically when created.)*

#### Step 5 — Generate and upload secrets (minutes 16–18)

Generate strong random tokens locally (never commit them):

```sh
openssl rand -hex 32   # save securely as OPERATOR_TOKEN (for chapter creation only)
openssl rand -hex 32   # save securely as SESSION_SECRET
```

Upload the three secrets to your production Worker:

```sh
pnpm --filter @nucleate/worker exec wrangler secret put OPERATOR_TOKEN --env production
pnpm --filter @nucleate/worker exec wrangler secret put SESSION_SECRET --env production
pnpm --filter @nucleate/worker exec wrangler secret put RESEND_API_KEY --env production
```

#### Step 6 — Verify the build and deploy (minutes 18–20)

Run the repository checks first to confirm that a non-preview build strips `/components` and every `/api/demo/*` route, respects chapter isolation, and stays inside bundle budgets:

```sh
pnpm check
```

Build for production and deploy:

```sh
pnpm build:production
pnpm --filter @nucleate/worker exec wrangler deploy --env production --cwd ../web
```

Verify the live deployment:

```sh
curl -s https://dk.nucleate.app/api/health
# Expected: {"app":"nucleate.app"}

curl -s -o /dev/null -w '%{http_code}\n' https://dk.nucleate.app/api/demo/people
# Expected: 404 (demo routes are not present in production)
```

> **One-click GitHub Actions deploy (`dk.nucleate.app`):** For the `dk.nucleate.app` pilot hosted from this repository, you can skip Steps 2–7 above and deploy directly from a phone or browser via **Actions → Deploy production → Run workflow** on `main` (`.github/workflows/deploy-production.yml`, backed by `pnpm deploy:production`). Under **Settings → Environments → `production`**, lock **Deployment branches and tags** to **`main` only** (and enable **Required reviewers** where your GitHub plan supports it—note that GitHub Free on a private repository does not enforce environment branch protection outside the workflow YAML), then add `CLOUDFLARE_API_TOKEN` and `RESEND_API_KEY` as environment secrets (plus an optional `MAINTAINER_EMAIL` environment variable set to a non-personal role inbox such as `maintainers@nucleate.app`). The workflow builds the production bundle in a secret-free `build` job, hands the bundle to an isolated `deploy` job (`--ignore-scripts`, direct Node + Wrangler execution in an allowlisted environment), verifies EU jurisdiction on the existing or newly created `DIRECTORY` D1 database, applies remote migrations, preserves any existing `SESSION_SECRET`, and verifies `/api/health`, `/api/demo/people` (`404`) and `/` (indexable). To create a chapter during the same deploy without exposing a personal email in plaintext workflow inputs, set the encrypted `FIRST_LEAD_EMAIL` secret in the `production` environment and fill in all three non-PII chapter inputs (`chapter_name`, `chapter_slug`, `chapter_country`).

#### Step 7 — Create your chapter and sign in as the first lead (minutes 20–24)

Create your chapter against the live production deployment using `pnpm chapter:create --origin`:

```sh
OPERATOR_TOKEN="<your-operator-token>" pnpm chapter:create \
  --origin https://dk.nucleate.app \
  --name "Nordic Chapter" \
  --slug nordic \
  --country DK \
  --lead lead@example-chapter.org
```

*(You can also call `POST https://<your-domain>/api/operator/chapters` directly with `Authorization: Bearer <OPERATOR_TOKEN>` and no `Origin` header.)*

To rehearse the same chapter-creation flow locally first, omit `--origin` and run `pnpm chapter:create` against your local dev server (see Path 1, Step 1).

Open the single-use invitation email sent to the first lead, press **Accept invitation**, enter their name, and press **Save and continue**.

#### Step 8 — Review starter content and invite your founding team (minutes 24–28)

Walk through the starter content below, adjust chapter settings (`/<slug>/settings`), create teams (`/<slug>/teams`), and invite your team (`/<slug>/invitations` or CSV upload at `/<slug>/settings/import`).

---

## Starter content ready to edit

Every new chapter starts with its own editable copy of these items (`apps/worker/src/chapter/starting-content.ts`):

1. **Welcome playbook** (under **Playbooks**):
   - **Welcome to your chapter workspace** — introduces the workspace and points new members to the onboarding checklist and example tasks. Leads and coordinators can press **Edit playbook**, revise it, preview, and publish version 2 immediately.
2. **Onboarding checklist** (under **Home → Your first steps**, customizable by leads under **More → Manage onboarding**):
   1. **Complete your profile**
   2. **Read the welcome playbook**
   3. **Join a team**
   4. **Claim a first task**
   5. **Connect Claude**
3. **Three example tasks** (live in **Board → Open**, ready to claim, assign, comment on, or complete):
   - **Write a welcome post for new members** *(small)*
   - **Plan the first chapter meetup** *(large)*
   - **List three partners to contact** *(medium)*
4. **Three task templates** (available in the **New task** form for leads and coordinators):
   - **Book a venue for an event** *(medium)*
   - **Write the post for an event** *(small)*
   - **Thank a speaker** *(small)*

---

## Troubleshooting

| Problem | Cause | Fix |
| --- | --- | --- |
| `This machine has no operator’s token yet.` | Local `pnpm chapter:create` (without `--origin`) reads `OPERATOR_TOKEN` from `apps/worker/.dev.vars` | Run `pnpm app:setup` for local development. Against a live deployment, pass `--origin https://<your-domain>` and set `OPERATOR_TOKEN` in your shell environment |
| `The short name <slug> is already taken.` | Another chapter already uses that slug | Pick a unique slug (`2–32` lowercase letters, digits and single hyphens) and re-run `pnpm chapter:create` |
| `The short name <slug> is kept for the app itself.` | Reserved route slug (`api`, `demo`, `mcp`, `oauth`, etc.) | Choose a chapter-specific short name such as `nordic` or `denmark` |
| `A home country is said as its two-letter code` | Missing or invalid ISO 3166-1 country code | Pass a valid 2-letter code such as `--country DK`, `--country SE`, or `--country GB` |
| Durable Object deployment fails with a plan error | Cloudflare account is on Workers Free | Enable the **Workers Paid** plan ($5/month) in Cloudflare Dashboard → Workers & Pages → Plans |
| D1 table missing errors on first request | Remote directory migrations were not applied | Run `pnpm --filter @nucleate/worker exec wrangler d1 migrations apply DIRECTORY --env production --remote` |
| Extra `<script>` blocked by CSP on live site | Cloudflare Web Analytics auto-injection is enabled on the zone | In Cloudflare Dashboard → Web Analytics → Manage site, disable automatic injection (see `docs/PREVIEW.md`, section 4) |
| Sign-in or invitation emails land in spam or fail | Resend domain DNS records not verified | Confirm SPF, DKIM and DMARC records are verified in Resend Dashboard and `RESEND_FROM` uses that verified domain |

---

## Security checklist before inviting real members

- [ ] **Never commit or share secrets.** Keep `OPERATOR_TOKEN`, `SESSION_SECRET`, `RESEND_API_KEY`, `FIRST_LEAD_EMAIL`, and `apps/worker/.dev.vars` out of git, chat messages and logs.
- [ ] **Lock GitHub’s `production` environment to `main` only.** Under **Settings → Environments → `production`**, restrict **Deployment branches and tags** to `main` and enable **Required reviewers** where supported. (Warning: GitHub Free on private repositories does not enforce environment branch protection rules outside the workflow YAML—upgrade to Pro/Team/Enterprise or use a public repository if you rely on GitHub-enforced environment guards.)
- [ ] **Keep personal emails out of plaintext workflow inputs and variables.** When creating a chapter during one-click deploy, store the first lead’s address in the encrypted `FIRST_LEAD_EMAIL` environment secret (never in `workflow_dispatch` inputs), and use a non-personal role inbox (such as `maintainers@nucleate.app`) for `vars.MAINTAINER_EMAIL`.
- [ ] **Separate production Cloudflare account (A24).** Production runs in its own Cloudflare account whose API token no preview workflow or build session holds.
- [ ] **No demo code or seed token in production.** Confirm `pnpm check` passes, `SEED_TOKEN` and `DEMO_CODE` are unset, and `GET /api/demo/people` returns `404`.
- [ ] **Custom domain only.** Confirm `workers_dev: false` and `preview_urls: false` in `env.production` so the app answers only on your chapter’s domain.
- [ ] **EU data location.** Confirm `DIRECTORY` was created in the EU jurisdiction and `ENVIRONMENT` is `"production"` (so `CHAPTER` Durable Objects use `.jurisdiction('eu')`).
- [ ] **Privacy notice & HQ sign-off (Q19).** Confirm who is the data controller with Nucleate HQ and ensure your privacy page notes that chapter data is stored in the EU while Resend keeps email account metadata in the US.

---

## What your chapter owns

Your members, tasks, playbooks, events, focus sessions, XP, growth records, partners and settings live inside your chapter’s own Durable Object SQLite store. No other chapter, and not the operator who ran `pnpm chapter:create`, can open them. Every member can export or delete their own data, and a lead can export the chapter’s content at any time.
