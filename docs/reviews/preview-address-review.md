# Review of the preview's move to demo.nucleate.app

A change that is not a story, on `chore/preview-address`, after the demo inbox. The product owner asked for it by answer A25: the preview moves from `dk.nucleate.app` to `demo.nucleate.app`, and `dk.nucleate.app` is kept for the pilot's real members in production (Epic 12). No screen changed, so one code reviewer who did not see the build, from git objects, and the orchestrator's five checks; no design look.

## First pass: sent back

**24 November 2026.** `git diff 2641752...63d24e4`, 24 files. Checks on `63d24e4`: typecheck, lint, test (687), e2e (176) and check, all exit 0.

**Held:** one address, said in `scripts/lib/published.mjs` and held by tests for the Worker's route, the workflow and the build's refusal; nothing that acts names the old host as the preview's. `wrangler.jsonc` changed in its route's pattern alone. The door's proof and the session are `__Host-` cookies, the connector's issuer and resource and every link come from the request's own origin, the CSP is `'self'`: nothing in the app names a host. No behaviour change in `apps/` or `packages/`; no test weakened. The deploy's new last act asks the old address with two bare GETs, no code, token or cookie, after the reset, and a re-run is safe.

**Must-fix:** (1) `docs/PREVIEW.md` told a person to delete a record named `dk` with no end to that advice, which after Epic 12 would be production's record; (2) the once-list left out the cloud environment, and S2 still said it reaches `dk.nucleate.app` and nothing else.

**Should-fix, taken:** the look at the old address has an end (removed with `previewBefore` in the Epic 12 change that puts production there); "nothing answers" believed on one sample; redirects followed; the account of what Wrangler does without a terminal; the once-list's heading; the M8 row of `docs/ORCHESTRATION.md`; four nits.

## Second pass: approved

`63d24e4..035cbd3`. Checks on `035cbd3`: typecheck, lint, test (692), e2e (176 in 10.5 minutes) and check, all exit 0.

Both must-fix are fixed: the by-hand steps hold only while nothing of Epic 12 stands at `dk.nucleate.app`, delete a `dk` record only if it points at the Worker `nucleate-app-preview`, and make a later red look a question for whoever runs production; the cloud environment is step 5 of the once-list and S2 is noted as changed by B11. The look's logic is right in every order (silence is asked twice, also at the minute's end; a redirect is not followed), with tests that fail without it. `appAnswers` is as it was.

**Carried (nits):** one answer that is not this app, a single 5xx included, is believed at once; no case for a silence at the minute's end followed by the preview; `docs/PREVIEW.md:113` does not say what to do if a `dk` record is there after a green look.

## Unproven until the real deploy

That the custom domain `demo` and its certificate are made with GitHub's token; that `dk.nucleate.app` is detached, which Cloudflare's documentation and Wrangler's code do not say in so many words; the door, the reset, sign-in and the connector at the new address. The product owner said on 24 November 2026 that no DNS record named `demo` needs keeping; the deploy would replace one without asking.
