# Security review of Epic 2, at 51b4bce (24 November 2026)

Read from git objects, `origin/main...epic/2-chapters-people-and-access` (231 files); nothing run.

**No high finding. One medium, eight low. Nothing stops the gate.**

## Medium

- **M1 (NA-23, with NA-22's name step): somebody who joined and never said a name cannot be seen, paused or removed by a lead.** `apps/worker/src/chapter/chapter-store.ts:432` (`changeMember` skips a member with no name), `:368` (the directory lists nobody without a name), `:240-246` (the invitation is spent). The name step is the web app's only, so such a person can call the API at the role they were invited to. Today only in the local app and the preview's demo chapters; a must before real members. Carried so far as "a count of them"; a count does not close it. Right: a lead sees everybody who has joined, the unnamed by the address the lead typed, and can pause or remove them; test that the removed one is refused at every chapter route and at `/mcp`.

## Low

- **L1 (NA-23, NA-21, NA-26):** `docs/SECURITY_PRIVACY.md:29` names a history of every role change and removal; only settings are written. Answer A30 builds it before real members; the sentence should say so until then.
- **L2 (NA-22, NA-24, NA-26):** names, team names and lines take control and format characters (`packages/shared/src/profile.ts:20`, `teams.ts:8-9`, `chapter.ts:51`); a chapter's and a member's name stand in the connector's consent sentence and in what `who_am_i` tells a model. Nothing is rendered as HTML. Right: one shared rule for one line of plain text.
- **L3 (NA-22):** the server takes as a photo anything that starts `FF D8 FF` (`apps/worker/src/api/profiles.ts:15-16, 44-48`); a direct PUT keeps EXIF and may declare a huge size. Served as `image/jpeg` with `nosniff`. Right: read the frame header, 256 by 256 only, drop metadata.
- **L4 (NA-19, NA-21, demo door):** three routes that ask nobody read a JSON body of any size (`auth/sign-in.ts:81`, `auth/invitation.ts:110`, `demo/door-code.ts:63`). Right: a body limit.
- **L5 (NA-19):** sign-out ends this browser's session only; no "sign out everywhere", no last day (`auth/session.ts:70-78`). Before real members.
- **L6 (NA-20):** `pnpm chapter:create` sends the operator's token to whatever answers at `APP_ORIGIN` (`scripts/create-chapter.mjs:45-51`). Right: refuse an origin that is not loopback unless named on purpose.
- **L7 (demo door):** the published example code has the form the door takes (`packages/shared/src/door-code.ts:11`). Right: the door and the deploy refuse that one text.
- **L8 (demo door):** `docs/SECURITY_PRIVACY.md:80` says values are blanked "as it is and as JSON writes it"; `scripts/lib/demo-code.mjs:85-89` blanks the text as it is only.

## The three items carried from NA-27: none is a hole today

1. The suite's guard outside a chapter knows 400 alone: the routes that pass it unasked take no chapter from the request (read by hand); their proof is `demo.test.ts`, `operator.test.ts`, `invitations.test.ts`.
2. Exported wrappers round the second door: `resetDemoData`, `listChapters`, `readRoster` in `demo.ts` are exported and imported by nothing. Right: drop the three exports, and have the reading refuse an exported function of a known file that calls the door.
3. Code outside `apps/worker/src` is not read: `packages/shared/src` names no store today; `apps/worker/migrations/chapter/migrations.js` is a second unread place. Right: read both.

## Still open from earlier gates

Plain http (a person's step in Cloudflare, "Always Use HTTPS"); the consent GET writes rows (Epic 1 gate, low 4); Q48, no rate limit until Epic 12: availability of the preview only, nothing disclosed.

## Found sound

Every chapter route behind `signedIn` and `inChapter`; the door opens only for the frozen object `chaptersOf` returned; all SQL parameterised; every lead action through `can` inside the store's transaction; the last-lead rule in the same transaction; a paused or removed member refused from the next request at every route and at `/mcp`; link tokens of 256 random bits, hashed, single use, 15 minutes, in the fragment and the body only; `__Host-` cookie, HttpOnly, Secure, SameSite=Lax, a new id at each sign-in; every non-GET needs the app's own Origin; invitations single use, 14 days, for their own address; the operator's token local only, compared in constant time; the demo door and inbox answer a stranger 401 and make links for `@nucleate.test` only; demo routes not mounted in a production build; connector registration limited to Claude's callback or loopback; email shown only with `showEmail`; logs carry no value; no secret in the diff; the workflows print no value.

## Could not be checked by reading

That the suites are green (the gate ran them: they are); that the production build drops the demo modules (`pnpm check` holds it); the zone's "Always Use HTTPS"; GitHub's branch rule on the `preview` environment; the insides of the OAuth and MCP libraries.
