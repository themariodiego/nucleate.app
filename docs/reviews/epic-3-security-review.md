# Security review of Epic 3: Task board

Read for the epic gate by a fresh security reviewer on 28 November 2026, from git objects alone, on the range `origin/main...origin/story/na-35` (165 files; every story 3.1 to 3.8 as merged, and the two test-support fixes). Nothing was run. Findings are graded high, medium and low; a high sends its story back. Tracked in `docs/STATE.md` under "Carried from reviews" and "Needs a human".

## Findings at `6117a07`

Read from git objects, `origin/main...origin/story/na-35` (165 files); nothing run.

**No high finding. No medium. Three low. Nothing sends a story back; nothing stops the gate.**

**Nothing lets a request cross chapters.** Every new route (`/tasks` and its eight moves, `/live`, `/notifications`, `/feed`, the four comment routes, `/templates`, `/api/demo/c/:chapter/days-pass`) sits behind `signedIn, inChapter` and opens its store through `chapterStore(c.env, c.var.chapter)` alone (`apps/worker/src/api/api.ts:40-59`, `apps/worker/src/api/tasks.ts`, `apps/worker/src/api/templates.ts`, `apps/worker/src/demo/demo.ts:136-141`). The socket route builds a fresh request carrying only `Upgrade` and the session's member (`apps/worker/src/api/live.ts:17-20`); the store's `fetch` refuses anybody not an active member here and tags the socket so a pause or removal closes it (`apps/worker/src/chapter/chapter-store.ts:931-957`); `fromOwnPage` now takes the handshake as a change (`apps/worker/src/auth/own-page.ts:16-18`); `broadcast` says one word to this store's tabs. `alarm()` runs `nudgePass` on `this.#db` only (`chapter-store.ts:602-604`). Mentions (`apps/worker/src/chapter/comments.ts:97-104`), assignment (`apps/worker/src/chapter/tasks.ts:435-437`) and a template's team and playbook (`apps/worker/src/chapter/templates.ts:44`, `tasks.ts:273-282`) are looked up in this store, so another chapter's id is one it has never heard of. The second door is still called twice in `demo.ts` (`:93`, `:113`). The isolation suite gives every body-taking route a body and Beta a draft, a comment and a template, and compares every table from `sqlite_schema` (`apps/worker/src/isolation.test.ts:96-116`, `:125-135`).

**Private data holds.** Drafts, suggestions and templates reach a member only through `tasksFor`'s `mayPublish` filter (`tasks.ts:237-239`, `:267`); a member's write to a draft is 403 before any lookup. Holder, reviewer, approver, commenters, mentions and the feed go through the one projection (`apps/worker/src/chapter/members.ts` `shownMember`, `apps/worker/src/chapter/xp.ts:103`), so a paused holder's photo is named to nobody. Notifications are read by `memberId = actor.id` (`apps/worker/src/chapter/notifications.ts:76`), the feed's `mine` by the actor (`xp.ts:72`). The history keeps `taskId` and `authorId` and no words (`comments.ts:197-201`).

**Roles hold.** `publish-tasks`, `assign-tasks`, `review-tasks` (holder refused before the role, `packages/shared/src/permissions.ts:115`), `edit-comments` (no role), `delete-comments` (author or lead) are each the one `can()`; `submitTask`, `giveBackTask`, `askedOf` check the holder directly. A demoted publisher drops out of `reviewers()` (`tasks.ts:115-119`). The claim race and a double approve are decided in the object's synchronous transaction, `gone`/`moved`, with the ledger's unique index behind them.

**Input holds.** Comments are 600 letters, rendered as text nodes (`apps/web/src/tasks/activity.tsx:30-45`); links are `https`, a real domain, 2048 at most, shown as their address with `rel="noopener noreferrer"` (`packages/shared/src/tasks.ts:207-209`, `apps/web/src/tasks/task-screen.tsx:178`). The days-pass path is behind the build switch, `servedIn('local')`, the seed token, membership and a store that throws elsewhere. No new log line; no secret; templates and demo tasks are invented words; every address is `nucleate.test` or `example.org`.

### Low

- **L1, the stale-cookie 401 (carried from 3.3):** `apps/worker/src/auth/session.ts:86-95` sends a `Set-Cookie` deletion for an unknown but well-formed session id. A late request of a session that just ended deletes the cookie of the session that replaced it (two tabs; sign-out then sign-in), signing the person out and leaving a live row in `sessions` that no browser holds for 30 days, against `startSession`'s own promise (`:45-47`). Not attacker-reachable: `__Host-` and SameSite keep another site from choosing which cookie is sent. Right: 401 with no `Set-Cookie` for an unknown or expired id (keep the deletion for a malformed one), and the wait that `e2e/na-15.spec.ts:142-145` added goes.
- **L2, residue after sign-out:** comment drafts, with their typed words and chosen names, and the board filter stay in `localStorage` (`apps/web/src/tasks/activity.tsx:111-134`, `apps/web/src/tasks/board-filter.ts:10-33`); sign-out only replaces the location (`apps/web/src/home-screen.tsx:86-98`), and a kept edit of a comment deleted elsewhere is never removed. On a shared device the next person can read an unsent comment. Right: clear the app's own keys on sign-out and on a 401 that ends the session.
- **L3, unbounded bodies:** `apps/worker/src/api/body.ts:10` parses whatever JSON is sent before zod bounds it, now on twelve member routes (Epic 2's L4 was three unauthenticated ones). Right: one `bodyLimit` on `/api/*`.

### Carry to Epic 12 or the first real chapter

Q48: comments and mentions are the first member-to-member notification channel, with no per-member limit. Holder-only actions sit outside `can()`; make them one place before the connector moves tasks (Epic 11). A wake pass that throws in `blockConcurrencyWhile` blocks the chapter (3.7's carry). A chapter from before migration `0014` has no templates. Epic 2's M1 (an unnamed member) and L5 (sign out everywhere) stay open; L1 above adds a reason for L5. The socket relies on `default-src 'self'` covering `wss:`, which the suite proves in Chromium only.

### Could not be checked by reading

That the suites are green; that the production build drops `demo.ts` (`pnpm check` holds it); Hono's parameter merging for the mounted `/c/:chapter` sub-app, which `apps/worker/src/api/nudges.test.ts:409` exercises.
