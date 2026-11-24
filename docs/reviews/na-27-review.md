# Review of NA-27, story 2.9: keep each chapter's data to itself

## First pass (24 November 2026)

Range `3205c21..f1a56be` on `story/na-27`, code head `50b5001`. A fresh code reviewer read from git. The orchestrator ran the five checks alone on `f1a56be`: typecheck, lint, 815 tests, 202 browser tests, `pnpm check` (isolation 78 of 78, shell 146.1 KB of 180); all green. No screen changed, so there was no design look.

**Verdict: returned. Four must-fix.** No way across chapters exists in the code as it stands; the findings are about what the new door, suite and check would let through later, and about sentences in the documents that are not true.

Criteria: AC1 proven. AC2 weak (must-fix 1). AC3 proven for a route under `/api/c/:chapter/`, not for one elsewhere (must-fix 1 and 4).

### Must-fix

1. **The suite passes a route outside `/api/c/:chapter/` that answers with Beta's data** (`apps/worker/src/isolation.test.ts:168`, `:255-262`). `:chapter` is replaced with nothing where no chapter is given, so such a route is asked at an address it does not match; and that group asserts only "under 500" and "Beta's store not reached". A route `GET /api/chapters/:slug/invitations` that reads the directory by slug with no membership check answers 200 with Beta's people and stays green, and the source reading knows only the store's binding. Right: Beta's short name, and its id, in every parameter outside a chapter too; outside `/api/demo/`, a refusal or nothing of Beta's in the answer; Beta's ids and the invited `guest@nucleate.test` among `wordsOfBeta`.
2. **The mark is on an object that can be changed in place** (`apps/worker/src/chapter/doors.ts:26`, `apps/worker/src/directory/memberships.ts:21`). `chapter.id = 'demo-beta'` on the confirmed object opens Beta's store. No code does it, but `docs/ARCHITECTURE.md:63` and `memberships.ts:30-31` say it cannot be. Right: freeze each chapter before it is marked, or open by an id recorded in a `WeakMap`; the changed-in-place case in `doors.test.ts`.
3. **Two new sentences are false** (`docs/ARCHITECTURE.md:79`, `docs/SECURITY_PRIVACY.md:19`): not every method of a store asks for a member. `listMembers`, `nameKept`, `standingOf`, `start`, `abandon`, `join`, `loadDemo`, `broadcast` and `fetch` do not. Say "every method that takes an asker", and name the others and what bounds each.
4. **`ctx.exports` is a second way to a store that the check does not see** (`scripts/lib/isolation.mjs:75`, `apps/worker/wrangler.jsonc:32`). Raised by the reviewer from memory and looked up by the orchestrator on 24 November 2026 (`developers.cloudflare.com/workers/runtime-apis/context/` and the compatibility flags page): "`ctx.exports` provides automatically-configured loopback bindings for all of your top-level exports", a Durable Object namespace among them, by default from compatibility date 2025-11-17; this Worker's is 2026-11-19. The reading knows the stores by the name `CHAPTER` alone, and the suite's spies watch `env.CHAPTER` only, so `SECURITY_PRIVACY.md:19` and decision S27 ("fails for code that reaches a store any other way") do not hold. Right: the reading fails for any use of `exports` together with `ChapterStore`, and of `ChapterStore` as a value outside `chapter-store.ts`, `index.ts` and `doors.ts`; a test that the check fails for such a route. The documentation does not say whether `exports` can also be imported from `cloudflare:workers`: look in the installed types and refuse that too if it exists.

### Should-fix

- `scripts/lib/isolation.mjs:54-60, :81`: it counts names, not calls; an alias in one of the three known files keeps the count. Count call expressions and refuse every other use of the name.
- `scripts/lib/isolation.mjs:42`: only `.ts` files are read. Fail for a source file of another kind in `apps/worker/src`.
- `apps/worker/src/chapter/doors.ts:47`: the five methods are held by a type alone. Hand back an object with those five and nothing else.
- `apps/worker/src/chapter/doors.ts:22`: the members' door returns the whole stub, the five included. Leave them out.
- `apps/worker/src/chapter/chapter-store.ts:279`: `listMembers` returns chapter data and only `demo.ts:107` bounds it. Refuse in the store for a store that is not demo data.
- `isolation.test.ts:60, :249`: every changing request carries `{}` and any 4xx counts as refused; four routes answer 400 for the body before any record is looked for. Say which refusals are the body's, or send a body the route would take.
- `isolation.test.ts:149`: a handler for any method is asked with GET and POST only. Ask PUT, PATCH and DELETE too.
- `isolation.test.ts:89-93`: the picture of Beta leaves out the sessions, connector approvals and `users` rows of Beta's people, and the outbox.
- `isolation.test.ts:195-198`: hold `resources/list` and `prompts/list` empty, so the day one exists the suite fails.
- `docs/ARCHITECTURE.md:75-77`: true only once must-fix 1 is done; and it reads as if the record were refused where the body was.

### Nits

- `isolation.test.ts:238`: compared by status and body, not headers. `:41-46`: names unescaped in the pattern. `:169`: a parameter straight after another, an optional one or one with a pattern is left in the address.
- `apps/web/src/api.ts:82`: `.catch` on the cancel.
- `doors.test.ts:66-72`: the local runtime is tried through the members' door only.

### Confirmed

The removed route walk in `api.test.ts` is asserted by the suite, more strictly. No test weakened, skipped or deleted. `check:isolation` is in `pnpm check` and in `checks.yml`, pinned by `scripts/workflows.test.mjs`. All eleven call sites go through `chapterStore` with what `chaptersOf` handed over. No new text outside the catalogue, no secrets, demo data only.

### Decided by the orchestrator for the fix round

All four must-fix and every should-fix are taken: this story is the wall itself, and each is small. Of the nits: the `.catch`, the escaping and the parameter shapes are taken; headers and the second door in the local runtime are left to the builder's judgement.
