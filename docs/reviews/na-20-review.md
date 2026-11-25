# Review: NA-20, story 2.2, start a chapter workspace

Base `d245670`, branch `story/na-20`. The builder stopped at the size cap with the story half built and named a split; the orchestrator kept one branch and had it reviewed in two passes, the first while the second half was being built.

## First pass: the groundwork, as it stood at `575e55a`

The chapter short name's form and reserved names; the chapter store's first real methods (`start`, `join`, `abandon`, `contentsFor`, the starting content, a migration); `GET /api/c/:chapter/contents`; what the demo reset wipes; `packages/shared/src/zod.ts`. About 520 handwritten lines. Read from git objects by a reviewer who did not see the build, while the builder worked on. The four criteria are the second pass's.

**Verdict: two small must-fix, taken by the builder in the same build pass, not a formal return.** Nothing at `575e55a` crosses chapters, and no assertion of an existing test is weaker.

### What this part holds for each criterion

- AC1: the three inputs' schema (`packages/shared/src/chapter.ts:30`), `start` invites the lead and `join` makes them a lead, once (`apps/worker/src/chapter/chapter-store.test.ts:55`).
- AC2: one playbook, five steps in order, three tasks each `example: true` (`chapter-store.test.ts:69`), read through the route by a member only (`apps/worker/src/api/api.test.ts:81`).
- AC3: `start` and `abandon` hand back a boolean and nothing of the chapter; `contentsFor` and `memberOf` answer members only; the demo routes no longer list or read a chapter that is not demo data (`apps/worker/src/demo/demo.test.ts:257`).
- AC4: the directory's unique index on the short name; the refusals `taken`, `reserved` and `slug` in the shared schema, tried (`packages/shared/src/chapter.test.ts:19`).
- Carried 1, the short name's pattern and reserved names in the shared schema: taken; every first path segment in use is covered.
- Carried 2, `replaceMembers` must not outlive the first real member methods: taken as renamed and guarded (`loadDemo`), not as gone.

### Must-fix

1. `docs/ARCHITECTURE.md:75` and `docs/TEST_STRATEGY.md:93` say a reset leaves every other chapter, its people and their sessions as they are; on the preview the reset deletes every session and sign-in link and, with `?connector=forget`, every connector record.
2. "Under ids that a reset keeps" is promised in three places and no test reads an id of the starting content.

### Should-fix, taken with them by the orchestrator's decision, because the second half exists

- On the preview the reset keeps the whole wipe, so that "the preview holds the demo chapters only" stays true by the reset and not by the absence of a route; replace-only stays for the local app.
- Starting a chapter refuses the demo data's short names and a demo person's email as lead, where the demo routes are in the build: a chapter named `alpha` would make `pnpm seed` answer 500 for good, and a demo person's membership of a real chapter would open the demo door into it.
- `abandon` is bound to the start it undoes: its only guard was "no member", so it would empty any chapter whose lead has not opened the invitation yet.
- `loadDemo` refuses a store that holds an invitation or a member not of the demo data.
- An invitation works once: a test.
- One email schema, not two.
- `demo.test.ts:256` deletes its rows.
- The starting content's words have a named home; four stale sentences.

### Carried

- `packages/shared/src/chapter.test.ts:30` — the names "in use" are a list typed into the test beside the list it checks; it should read the Worker's routes and the web app's pages.
- `apps/worker/src/api/api.ts:39` — `GET /api/c/:chapter/contents` is a route whose only reader is a test, and it hands every member every task and playbook title whatever its state. Epics 3 and 5 replace it.
- `chapter-store.ts:76` — a member's name is their email until story 2.4, and from the first roster or People page every member would see it. Stories 2.3 to 2.5.
- `chapter/schema.ts:35` — a step is a title and a place, and the welcome playbook is known by its title only. Epic 5: a kind for the built-in steps and a mark on the welcome playbook.
- A lint rule so that only `packages/shared/src/zod.ts` imports zod; the limit of 20 people lives in a comment; the tasks come back by title; the reserved names "likely to want" are a guess, and a short name is taken for good (`invite`, `join`, `operator`, `offline`, `unsubscribe`).

## Second pass: the whole story, code head `d71b5e3` (`575e55a..d71b5e3`, about 1,300 handwritten lines in all)

**Verdict: sent back, two must-fix: words, and one step of a film.** No wrong behaviour and no way across chapters was found. No file of the web app changed, so there was no design review.

### Criteria → tests (`e2e/na-20.spec.ts`)

- AC1: ok — "AC1: one command creates the workspace and sends the lead an invitation" (:41). The real command exits 0, exactly one invitation is in the outbox, and the lead opens it and lands on the chapter's home as a lead.
- AC2: ok — (:63). A chapter the command made, read as its lead: one playbook, five steps, exactly three tasks each marked as an example.
- AC3: **weak** — (:97). It passes while the person at the keyboard can open the chapter, and the test itself does so: it reads the invitation with the seed token and opens it. It proves a narrower thing, which is all that can be proven before real email: the operator's token is refused by every route of the chapter (five in the spec; every route the Worker lists, `/mcp` and the demo routes in `apps/worker/src/operator/operator.test.ts:94`), the command prints no link and no token, the operator is no member, the demo door and the demo routes do not reach the chapter, and a second command cannot take it. Question Q50 draws that boundary honestly; the film and four sentences do not (must-fix 1).
- AC4: ok — (:147). Exit 1, the sentence, no "Created", no invitation for the second chapter's lead, and the first chapter's link still opens the first. A reserved and a malformed name are shown as well.

### The first pass, item by item

Both must-fix and every item taken with them are fixed, each with its test: what a reset does where; the starting content's ids through a reset; the preview keeps the whole wipe; demo short names and a demo person's email are refused; `abandon` is bound to its start; an invitation works once; one email schema. `loadDemo`'s new guard is fixed with a new fault (below). `CLAUDE.md` rule 9 is not made untrue by a chapter's starting content: it names the web app's catalogue.

### "Must not get wrong", each checked in the code

The inputs are validated in the Worker's route; the chapter's id is made by the server; the operator's route calls nothing of a store but `start` and `abandon`, and its token passes neither `signedIn` nor `inChapter`; "taken" is the unique index's own refusal, and two commands at once give 201 and 409; a refused create leaves nothing; `join` gets the directory's own id and email; the invitation's end is checked before `join`, to the millisecond; the route answers in the local app only. The operator's token is made by `pnpm app:setup`, kept with the machine's other local secrets, compared in constant time, and reaches no log, error, outbox row or output. The preview's own list of required secrets is unchanged, so its deploy is not affected. The second exception to the own-page rule covers `/api/operator/*` alone, where every route stands behind the token and refuses any `Origin`.

### Must-fix

1. `scripts/create-chapter.mjs:57` prints "nothing you hold opens it" on the one machine where that is untrue (Q50), one line after it says the invitation is in the local outbox, and it is on film in AC1 and AC3. The same claim is in `apps/worker/src/operator/operator.ts:72` ("holds nothing that opens it"), `docs/SECURITY_PRIVACY.md:32` ("holds the operator's token and nothing else") and `e2e/na-20.spec.ts:129` (the demo routes "read the demo chapters and no other", in a spec that reads this chapter's invitation through one). Right: say what is shown, that the operator's token opens nothing of the chapter and the invitation is the only way in; and AC3's film carries the boundary in a step of its own (on this machine the outbox stands in for the lead's mailbox). That is what turns AC3 from weak to ok; no test can.
2. `docs/ARCHITECTURE.md:97` — "one route writes to a store without a membership check" is untrue: `POST /api/sign-in` does too, when it opens an invitation (`apps/worker/src/auth/invitation.ts:60`). Name it in section 4 with what bounds it (the chapter comes from the invitation's row, never from the request; `join` is the one method; the store checks its own invitation), add it to Q51, and name `invitation.ts` in the comment at `chapter/chapter-store.ts:157`. Story 2.9's isolation check needs this list whole.

### Should-fix

- `chapter-store.ts:101` with `demo/demo.ts:84` — the new guard refuses a demo store that holds an invitation or one member not in the list it was handed, and the reset then answers 500 for good. Nothing invites into Alpha today; story 2.3's first test that does would break `pnpm seed`, `pnpm app:setup` and story 1.1's third criterion for every later run. Right: know a demo store by its own mark and refuse only a store without it; delete the demo chapters' invitations in the local reset.
- `auth/invitation.ts:58` — for an email that already has an account, an invitation's link is a sign-in link to all of that person's chapters for 14 days; `docs/SECURITY_PRIVACY.md:22` still says email links are short-lived. Only the operator can cause it today; from story 2.3 any lead can. (Question Q52.)
- `operator.test.ts:170` — "each step can be made again" is never tried whole, and no spy shows that opening an invitation reaches the invited chapter's store and no other.
- `na-20.spec.ts:124` — the chapter's routes are not asked with the seed token, the other thing the same person holds.
- `packages/shared/src/chapter.ts:53` — `chapterRefusalSchema` is exported and used nowhere, while the route answers an untyped `{ refused }`.
- `scripts/create-chapter.mjs:9` — the words for a name, an email, the demo data, the usage line and a missing token are tried nowhere.
- `directory/schema.ts:63` — the two halves of an invitation are joined by email only; story 2.3's pending, resend and cancel will want the store's id on the directory's row.
- `apps/web/src/sign-in-link-screen.tsx:49` — after an invitation the browser goes to the person's first chapter by name, not the one they were invited to; a spent or expired invitation reads "A sign-in link works once, for 15 minutes."
- `operator.ts:15` imports the demo data into a module every build carries. The orchestrator checked: `pnpm check` looks for the demo data's mark in the build for no named environment and passed, and that build holds none.

### Nits

- `operator.ts:20` — "Nothing is left half-made" has two small exceptions: a taken name makes and empties a store each time, and a crash between two lines leaves an unreachable store holding the lead's email.
- `create-chapter.mjs:54` — it prints `/<slug>`, which is no page of the chapter, and the name and email as typed; a request that fails is a raw error.
- `docs/ARCHITECTURE.md:75`, `packages/shared/src/index.ts:22`, `docs/ENGINEERING.md:9` — sentences that read wider than the code.
- Each run of the spec leaves four chapters and five stores in the local database; nothing slows with them and a left-over cannot break a run.
- The trace of a failed run holds the operator's token as well as the seed token.

### The checks on `692b275` (code head `d71b5e3`), run by the orchestrator

`pnpm typecheck` exit 0, `pnpm lint` exit 0, `pnpm test` 577 passed, `pnpm e2e` 89 passed in 6.3 minutes, `pnpm check` exit 0 (the shell 98.4 KB of 180 KB). No red check.

### Decided by the orchestrator for the fix round

- Taken with the two must-fix: the demo store known by its own mark, and the local reset deleting invitations into demo chapters, because story 2.3 would otherwise break every later run; the two missing tests of opening an invitation; the seed token against the chapter's routes in the spec; `chapterRefusalSchema` used or deleted; the sentences that read wider than the code, `docs/SECURITY_PRIVACY.md:22` among them.
- Question Q52, open for the product owner: what an invitation to an email that already has an account does. Story 2.3 builds the safer way meanwhile.
- Carried: the command's other words untested; the store's id on the directory's row and the screen after an invitation (story 2.3); the nits.
- Size: about 1,300 handwritten lines on one branch in two passes. The reviewer's judgement: reading the groundwork first worked, and its list of what the second half must not get wrong was held point for point; the cost was that the first pass's fixes arrived inside the second half's diff. It would have been three stories.

## Third look: the fix round only (`d71b5e3..fce198b`, about 140 added and 48 removed in four commits)

**Verdict: approve.** No must-fix.

- **Must-fix 1, words wider than what is shown: fixed.** The command now prints "The invitation is the only way in, and works once, within 14 days", "No email leaves this machine: the invitation is in the local app's outbox" and "You are not a member of <chapter>, and the operator's token opens nothing of it". The route's comment, the threat table's row and the spec's comment say the same and no more. AC3's film has a step of its own, "The boundary: here the outbox is the lead's mailbox", on an evidence page titled "What this machine cannot show": it first shows that the seed token does read the invitation, then says that whoever is at the keyboard could read it and that a real email goes to the lead alone (question Q50). The page is handed the link with its token cut off, so no working link reaches the film. **AC3 is ok** in the reviewer's map: it proves the narrower thing and says so; whether that is enough before real email is the product owner's answer to Q50.
- **Must-fix 2, the second route that writes to a store before there is a member: fixed.** `docs/ARCHITECTURE.md`, section 4, names it with what bounds it, each bound is in the code (`apps/worker/src/auth/invitation.ts:52-60`), Q51 names it, and the store's comment names all three callers.
- **The `loadDemo` guard knows a demo store by its own mark** (`chapter-store.ts:112`), worked through by hand: an empty store and a demo store with an invitation and a member a lead added are loaded; a store that is not a demo store is refused with its rows unchanged; the mark is the demo playbook's id, not its title, so a real chapter cannot carry it. The local reset deletes the invitations into the demo chapters and only those; the preview deletes all. Both tested.
- Opening an invitation again half-way answers 204 and writes the membership, and reaches the invited chapter's store and no other (`operator.test.ts:188`). Both tokens the person holds are tried against the chapter's five routes in the spec. `chapterRefusalSchema` types the route's answer and is parsed in the Worker's test; the command keeps a hand-written check of the same six words, because Node cannot read the shared package's TypeScript whose imports name no extension.
- No existing test is weaker.

Two phrases were changed after this look, before QA filmed, in one commit and without a return: the film's caption says that neither token opens a route **of the chapter**, with the chapter's address in the page's heading; and the architecture says "every way to a store without the membership check".

### Carried from the third look

- Story 2.3: an invitation into a chapter that is not demo data refuses a demo person's email (or the demo door opens into that chapter, and the demo store's mark is met by a real chapter); question Q52, option A unless answered; the browser lands in the chapter that invited, not the first by name; words for a spent or expired invitation; the store's invitation id on the directory's row; a screen for a signed-in person who is in no chapter, which the local reset can now produce.
- Story 2.5 and Epic 5: once a lead can remove members and delete playbooks, a demo store can lose both marks, and its reset is then refused for good. Give it a mark no lead can remove.
- Epics 3 and 5: remove `GET /api/c/:chapter/contents`; a kind for the built-in onboarding steps and a mark on the welcome playbook.
- Story 2.4: a member's name is their email until then.
- Any story: the reserved names derived from the Worker's own routes; a lint rule for importing zod; the command's untested words (name, email, demo data, usage, missing token), and its six refusals beside the shared list, which nothing compares; nothing empties the local app of the chapters that tests start; the trace of a failed run holds the operator's token and the outbox's answer.

### The checks on `0faea14`, run by the orchestrator

`pnpm typecheck` exit 0, `pnpm lint` exit 0, `pnpm test` 578 passed, `pnpm e2e` 89 passed in 6.1 minutes, `pnpm check` exit 0 (the shell 98.4 KB of 180 KB). The same five were green on `b9f09c0`, before the three phrases.

**Moved to In QA.**
