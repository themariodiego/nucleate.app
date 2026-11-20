# Spikes 6 and 7: a preview environment, and data stored in the EU

Story 1.5 (NA-17), 20 November 2026. Items 6 and 7 of `docs/ARCHITECTURE.md`, section 10. Wrangler 4.164.0, `@cloudflare/vite-plugin` 1.70.1.

**The answer: both hold as designed, as far as a cloud session can take them. The session cannot upload files to Cloudflare, so the preview is configured, built, checked and migrated, and not yet deployed.** Section 3 says why, and what the ways out are.

## 1. What was proven

- **An environment of its own.** `env.preview` in `apps/worker/wrangler.jsonc`. An environment inherits the name, the entry and the assets settings, and must name its own variables, bindings and required secrets. `CLOUDFLARE_ENV=preview vite build` writes a flattened configuration with `targetEnvironment: "preview"`, the preview's names and nothing of the top level's.
- **A build goes only where it was made for, with one gap.** Wrangler refuses `--env <other>` for a build whose `targetEnvironment` is `preview` ("does not match the target environment"). It does **not** refuse `--env preview` for a build made for no environment: that build has no `targetEnvironment` to compare, and Wrangler would send its top level. `docs/PLAN.md`, section 3, assumed Wrangler refuses both. So the deploy command checks the build itself, and the top level names no real account.
- **A secret with the deploy.** `wrangler deploy --secrets-file <file>` takes a JSON file of secrets and uploads them with the version; secrets it does not name are kept. So a deploy can carry a seed token made for it, from a file outside the repository, and no secret-setting command is needed.
- **The directory in the EU.** D1 takes a jurisdiction when a database is created and never after: `nucleate-directory-preview` was created with `"jurisdiction": "eu"` through the API, and reports it. A location hint is a wish; a jurisdiction is a rule.
- **Chapter stores in the EU.** `env.CHAPTER.jurisdiction('eu').getByName(id)`. The local runtime says "Jurisdiction restrictions are not implemented in workerd", so the local app does not ask, and a test stands in for the EU's stores. This path first runs for real on the first deploy.
- **Headers.** A `_headers` file beside the pages sets the pages' headers and is not applied to what the Worker answers, so the Worker sets the API's own. `vite preview` applies the file, which is how `pnpm check` draws the pages under their policy before anything is deployed. The dev server does not apply it.
- **zod under a content security policy.** zod 4 finds out whether it may evaluate a string by trying. A policy without `unsafe-eval` reports every try. `z.config({ jitless: true })` stops it.
- **Migrations.** `wrangler d1 migrations apply DIRECTORY --env preview --remote` applied the two migrations to the preview's directory without asking anything when it has no terminal.

## 2. What exists in the Cloudflare account

| What | Name | Note |
| --- | --- | --- |
| D1 database | `nucleate-directory-preview` | EU jurisdiction. Migrated, empty |
| Pages project | `nucleate-app-evidence` | `nucleate-app-evidence.pages.dev`. No deployment yet |

Not created yet, because the first deploy did not get through: the Worker `nucleate-app-preview`, its chapter stores, and the DNS record for `dk`.

## 3. Why a cloud session cannot publish

Both uploads of files, a Worker's static assets and a Pages deployment, are done in two steps. Wrangler first asks the API for a short-lived upload token, with the account's API token. It then sends the files with that upload token as the `Authorization` header (`POST /accounts/<id>/workers/assets/upload`, `POST /pages/assets/upload` and `/pages/assets/check-missing`). Cloudflare documents no other way.

A cloud session never holds the API token: its proxy writes it into the `Authorization` header of every request to `api.cloudflare.com`. That also overwrites the upload token, and Cloudflare answers 401 ("Unauthorized"; for Pages "Authorization failed [code: 8000013]"). A request with a wrong bearer on purpose still verified as the account's token, which shows the header is replaced and not only added.

So `pnpm deploy:preview` runs to the upload of the web app's files and stops there, and `pnpm evidence:publish` builds the gallery and stops at the same step. Everything that needs only the API token works: the database, the migrations, the Pages project.

The ways out are a decision, and are open question Q31 in `docs/handoff/questions.md`.

## 4. Still to prove on the first deploy

- The `exports` form of declaring the chapter store, on Cloudflare itself.
- The custom domain: that Cloudflare creates the `dk` record and its certificate, and how long that takes. The deploy command waits up to five minutes for the address to answer.
- The EU jurisdiction of the chapter stores.
- `e2e/na-17.spec.ts`, which asks the preview for all of the above from outside.
