# Spikes 1 to 5: the chapter store, its tests and one dev command

Story 1.1 (NA-13), 19 November 2026. Items 1 to 5 of `docs/ARCHITECTURE.md`, section 10.

**The answer: all five hold. The single-database fallback is not needed.** Items 1 to 4 are tests that stay in the suite (`apps/worker/src/chapter/chapter-store.test.ts`). Item 5 is every browser test, plus one check by hand, written down below.

## Versions these were proven on

Node 22.23.5, pnpm 10.28.0, workerd 1.20261117.1 (one copy).

| Package | Version | Package | Version |
| --- | --- | --- | --- |
| wrangler | 4.164.0 | drizzle-orm | 0.45.4 |
| @cloudflare/vite-plugin | 1.70.1 | drizzle-kit | 0.31.11 |
| @cloudflare/vitest-plugin | 1.8.4 | hono | 4.13.19 |
| vite | 8.3.8 | vitest | 5.1.1 |
| typescript | 6.0.3 | @playwright/test | 1.63.0 |

Two differ from what `docs/PLAN.md`, section 5, first listed. The plan now says what is installed. `@cloudflare/vite-plugin` 1.70.1 depends on Wrangler 4.164.0 exactly. With Wrangler 4.165.0 and the Vitest plugin 1.8.5 from the plan, two copies of the runtime are installed, one for dev and one for tests. Wrangler 4.164.0 and the Vitest plugin 1.8.4 give one runtime for dev, tests and the Wrangler commands. Move all three together. And `engines` asks for Node 22.13, not 22.12, because ESLint 10.15 does.

## 1. Migrations run on wake, and a second wake changes nothing

**Holds.** Test: "migrates when it wakes, and a second wake changes nothing".

- The schema is Drizzle (`src/chapter/schema.ts`). `drizzle-kit generate` with `driver: 'durable-sqlite'` writes the SQL and a `migrations.js` that imports it. The constructor calls `migrate()` from `drizzle-orm/durable-sqlite/migrator` inside `ctx.blockConcurrencyWhile`, so nothing is served on an old schema.
- The test writes a member, evicts the object with `evictDurableObject` from `cloudflare:test`, and wakes it again. It sees a different instance, the same `sqlite_schema`, the same single row in `__drizzle_migrations`, and the member still there.
- `.sql` imports work in the Vite plugin and in the Vitest plugin without a `rules` entry in `wrangler.jsonc`.
- The class is declared with the newer `exports` setting (`"ChapterStore": { "type": "durable-object", "storage": "sqlite" }`), not `new_sqlite_classes`. `wrangler types`, `pnpm dev` and the test runner all accept it. **It is not yet proven on a deploy.** Story 1.5 makes the first one. If the deploy refuses it, the older `migrations` form is a change to `wrangler.jsonc` only.
- In drizzle-orm 0.45.4, `migrate()` is marked `async` but does all its work synchronously in one transaction. That is what a chapter store needs: nothing may wait inside a transaction.
- A statement binds at most 100 values. `replaceMembers` inserts five columns a row, so 20 rows at most. Chunk before anything larger uses it.

## 2. Full-text search

**Holds.** Test: "finds text with FTS5 in the chapter store".

A virtual table made with `CREATE VIRTUAL TABLE … USING fts5(…)` and a prefix query (`MATCH 'nucleat*'`) work in the object's SQLite, through `ctx.storage.sql.exec`. The test uses raw SQL in a chapter of its own. No product table exists for search yet: the search table and its triggers go into a Drizzle custom migration when playbooks arrive (Epic 5).

## 3. Hibernating websockets

**Holds, in the normal test run.** Test: "broadcasts to every socket of a chapter, and answers a ping without waking".

- Cloudflare's known-issues page says websockets on Durable Objects need a separate serial run (`--max-workers=1 --no-isolate`). Cloudflare's own example does it in the normal run. On `@cloudflare/vitest-plugin` 1.8.4 the example is right: no separate run is needed, and five full runs in a row passed.
- The object accepts sockets with `ctx.acceptWebSocket` and sets `setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))` in its constructor.
- The test opens two sockets, and a `broadcast` reaches both. It then evicts the object, which hibernates the sockets. A `ping` on each is answered with `pong`, and the object is still asleep afterwards: a second `evictDurableObject` is refused because the object is not running. A broadcast after that wakes it and still reaches both sockets.
- No Worker route leads to the socket. The test calls the object's `fetch` directly. The route arrives with sign-in and must check membership first.
- Nothing about a connection is held in memory. "Working now" has to be stored, as the architecture says.

## 4. Each test in its own chapter

**Holds.** Test: "starts each test in an empty chapter" (it runs twice in one file).

Storage is separate per test **file**, not per test. Each test makes a chapter with a random id (`chapterStore(env, crypto.randomUUID())`), and the second test starts empty although the first one wrote. The directory (D1) is shared by the tests of a file: `src/test-setup.ts` applies its migrations once per file, and a test that depends on directory rows resets them itself, as `demo.test.ts` does.

`readD1Migrations` resolves its path from the working directory, not from the config file. Give it an absolute path (`import.meta.dirname`).

## 5. One dev command, one address, hot reload

**Holds.** The standing proof of one address is the browser suite: it runs against `pnpm dev`, and criterion 1 of this story opens the page while criterion 3 reads the Worker's API, both on the address in the local settings.

Hot reload was proven once by hand on 19 November 2026, not by a permanent test (question Q24). What was done, with `pnpm dev` running and a Chromium page open on `http://localhost:5173/`:

1. Typed `asta@nucleate.test` into the Email field and set a marker on `window`.
2. Changed the sign-in title in `apps/web/src/text.ts`. The new title was on screen 81 ms later. The field still held the typed address, the marker was still set, and the page had loaded once in total: a hot update, not a reload. Vite logged `hmr update /src/sign-in-screen.tsx`.
3. Changed the answer of `/api/health` in `apps/worker/src/index.ts`. The new answer came 36 ms later, without a restart. Vite logged `hmr update virtual:cloudflare/worker-entry`.
4. Put both files back and saw the old title and the old answer return.

One thing did not work: a second save of the Worker file about 50 ms after the first was not picked up, and the Worker kept answering with the first edit until the file was saved again. Saves a second apart were each picked up. A script that edits Worker files should wait for the first change to show before making the next.

## What the next builder must know

- **Local state.** The Vite plugin keeps state under the Vite root unless told otherwise. `apps/web/vite.config.ts` points it at `apps/worker/.wrangler/state`, where `wrangler d1 migrations apply --local` writes. Without that, the app sees a directory with no tables.
- **Local settings** are read from `apps/worker/.dev.vars`, next to `wrangler.jsonc`. Only the names under `secrets.required` in `wrangler.jsonc` reach the Worker, and that list is also what puts them into the generated `Env`. A new setting needs a line in `.dev.vars.example` and a name in `secrets.required`.
- **No calls to Cloudflare from a local run.** Three had to be switched off: the lookup of request metadata (`CLOUDFLARE_CF_FETCH_ENABLED=false`, set in `vite.config.ts`), remote bindings (`remoteBindings: false`) and Wrangler's usage reports (`send_metrics: false`). Wrangler still asks the npm registry whether a newer version exists.
- **Wrangler asks before a local migration** when it has a terminal. `scripts/setup.mjs` gives its steps no input, so it does not stop.
- **Generated types.** `wrangler types` writes `apps/worker/worker-configuration.d.ts` after every install and before every typecheck. It is not committed. Run `pnpm types` after changing `wrangler.jsonc`. `--strict-vars false` keeps `ENVIRONMENT` a string, so comparing it is not a type error.
- **A warning to ignore.** On a clone without local settings, the Worker tests print "Missing required secrets: SEED_TOKEN". They pass: the test configuration supplies its own token.
- **The demo routes** (`/api/demo/reset`, `/api/demo/chapters`, `/api/demo/chapters/:slug/roster`) answer only when `ENVIRONMENT` is `local` and only to the seed token. They are the one exception to "each chapter on its own": `docs/ARCHITECTURE.md`, section 4, says under which conditions. Only the reset reaches more than one chapter. Story 1.5 has to decide how the preview joins: question Q26.
- **`pnpm seed` needs the app,** because the stores belong to its process. It uses the running one, or starts `pnpm dev` for the moment. Running two dev servers on one checkout's state folder was not tried, and should not be.
- **Fresh-clone tests** clone the committed work, so commit before running the browser suite. They take an address of their own through `APP_ORIGIN`.
- **A video is not the page.** Chromium hands Playwright's recorder a frame for each change it draws, and the recorder shows whichever frame arrived last. Under load the frames can arrive out of order (seen in 4 of 45 recordings of the sign-in screen with the processors busy: the frame with the card but not yet the logo, taken 17 ms before the frame with both, arrived after it), and Chromium sends at most three frames that have not been taken from it, then leaves the newer ones out. A page that then stands still sends nothing more, so the video stays on the older picture to its end while the test passes. `hold` in `e2e/support/evidence.ts` asks for a screenshot, which makes the browser hand over a fresh frame, until the recorder's latest frame was taken after the page was drawn, and only then waits. This is why QA's first recording of criterion 1 showed the card without the logo.
- **typescript-eslint does not see JSDoc casts.** In a checked `.mjs`, `JSON.parse` trips the no-unsafe rules whatever the cast says. Import JSON with `with { type: 'json' }`, or narrow from `unknown`.
- **Documentation.** Context7 answered "monthly quota exceeded" on 19 November 2026 and pnpm.io is not on the cloud environment's list. Cloudflare's and Tailwind's pages and the installed packages' own sources were used instead.
