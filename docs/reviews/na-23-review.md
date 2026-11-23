# Review: NA-23, story 2.5, find people in my chapter

Base `af4dcd9`, branch `story/na-23`. The builder stopped at the size cap after part 1 (the server). One branch, reviewed in passes while it is built.

**Paused for stories 2.7 and 2.6.** The product owner's answer A4 (`docs/handoff/questions.md`) says the orchestrator builds 2.7 straight after 2.1, and 2.6 before 2.5. The orchestrator missed it and built 2.2 to 2.5 in story order; the first pass found it, because criterion 1 asks for each person "with their team", and teams are story 2.6. After part 1's fixes the story waits, In Progress, while 2.7 and 2.6 are built; its screens are then finished with teams.

## First pass: part 1, as it stood at `0c02a8d`

The shared rules (`can(actor, 'manage-members')`; member statuses active, paused and removed; the people schemas; one search rule folding capitals, accents and spaces), the chapter store (`members.status`, migration `0003_member_status`, an active-member filter, `peopleFor` and `personFor` on one projection in `apps/worker/src/chapter/members.ts`, `changeMember` in one transaction, removal keeping the row and the name), the routes in `apps/worker/src/api/people.ts` (`GET /people`, `PATCH /people/:id`), `endApprovals` taken out of the consent routes, and the tests. About 720 handwritten lines with the spec. Read from git objects by a reviewer who did not see the build.

**Verdict: sent back; the must-fix taken by the builder before the pause.**

### What this part holds for each criterion

- AC1, weak: `GET /people` lists every named member who is not removed, sorted by name, with role and status; the email only when its owner chose to show it, compared as raw JSON; signed out 401, another chapter 404; search is one rule in the shared package, matching name and skills, never the email. Not held: "with their team" (teams are story 2.6).
- AC2, ok for the server: only a lead changes a role, pauses or removes, through `can`; a member or coordinator 403, another chapter's lead 404, a bad body 400, a request from outside the app's pages 403.
- AC3, weak: the only lead is refused `lastLead` for each of the four changes; two leads acting at once give [200, 409] and [200, 403], and both cannot succeed, because the change runs in one transaction in the chapter's store. Not tested: that a paused lead does not count.
- AC4, weak: a removed member gets 404 at `/me`, `/people`, `/people/:id` and `/contents`, and `/api/session` lists no chapter for them; their connector token stops working; their name is kept and the rest of their profile and their photo go. Not tested: that the store refuses them by itself, and that the email is forgotten.

### Must-fix

1. Answer A4: story 2.6 comes before 2.5. The orchestrator's; settled by the pause.
2. `apps/worker/src/api/people.ts:47-56` with `chapter-store.ts:347-349` — the directory step cannot be repaired after a removal, and a role change can bring a removed member's directory row back: (a) if the directory delete or `endApprovals` fails after the store wrote `removed`, a retry gets 404 and the row and the grants stay, and `/api/session` keeps listing the chapter to the removed person; (b) a removal racing a role change can leave the removed member a directory row for good; (c) pause and resume at once can leave an active member with no row and no Resume to press. Right: a role change does not touch the directory; asking to remove or pause somebody already in that state answers with their `userId`, so the route redoes the delete and `endApprovals`; or the route reads the store's status again after its directory step and puts the directory right; a Worker test fails the directory step once and shows that a retry finishes it and refuses the token.
3. `chapter-store.test.ts:295-340` (missing test) — the design's fallback, "the store also answers a non-active member as nobody", is tested only for `memberOf` of a removed member; every route test is refused by the directory first. A store test for a paused and a removed member, rows intact, calling `memberOf`, `profileOf`, `saveProfile`, `keepPhoto`, `removePhoto`, `personFor`, `peopleFor`, `photoFor` and `contentsFor`; and a paused lead gets nothing from `invite`, `invitationsFor`, `cancelInvitations` or `changeMember`.
4. `apps/worker/src/chapter/members.ts:41` — removal keeps `members.email`, against "forgets the rest of the profile" and least data (NF2). Set it to null, and read the row itself in the test.
5. `chapter-store.ts:351-356` — the change is written first and the member with no name yet is then filtered out, so the method answers `gone` and the route never takes the directory step or ends their approvals, though the store has paused or removed them and deleted their photo. Decide `gone` before writing.
6. `people.test.ts:188-232` (missing test) — nothing shows that only active leads count: changing that rule to `role === 'lead'` fails no test.
7. `docs/ARCHITECTURE.md:147` and `:69` are untrue: `join` answers true for a paused member; `listMembers` lists removed members in their old role; `POST /connector/consent` approves without asking the store. Make the code true.

### Should-fix

- Every member now sees who is paused, which may be personal (leave, a dispute); only leads need it, to resume somebody. A question for the product owner, or `status` to leads only.
- `join` answers true for a paused member, and opening an invitation then writes their directory membership again (taken with must-fix 7).
- A person who opened their invitation and has not said their name is invisible to leads: no longer under invitations, not among the people, so nobody can pause or remove them.
- `connector.test.ts:822-846` — for a removed member the 401 comes from the directory alone, so the test passes if `endApprovals` is never called: check the refresh token too (taken).
- The demo roster lists removed demo people in their old role (taken with must-fix 7).

### Nits

`memberChangeRefusedSchema` is exported and unused; `endApprovals` belongs beside the connector's helpers; comment lines past 100 characters.

### The second part must not get wrong

- Build the list and a person's page only from `GET /people` and `GET /people/:id`; never `listMembers` or `/me` for another person; show an email only when it is in the answer.
- A removed member's page shows their name only, not their former role, and does not say "Removed" to everybody unless the product owner agrees; any id that answers 404 shows "There is nobody here".
- Search uses `isFoundBy` from the shared package, never a second filter, never the email or a field not shown.
- The lead's actions are shown by `can(role, 'manage-members')`, and a 403 is still handled; a 409 `lastLead` has its own message; a 404 is "this person is no longer here", and the list is reloaded.
- Each change shows at once and rolls back with a message on failure; after a failure the list is reloaded, because the store may have changed.
- Every change is confirmed, plainly when a lead pauses or removes themselves or gives up the lead role: they lose the chapter on their next request. After that, the screen for somebody in no chapter, not the sign-in screen.
- A resumed member has to approve the connector again: say so where the lead resumes them.
- Teams: from story 2.6, not faked.
- Carried for 2.5: avatars at 64 pixels or less beside names of 60 letters, skills as tags, a member page placeholder where the page will stand, one not-found, and the screen for somebody signed in who is in no chapter.

### The first pass's must-fix, as the builder took them before the pause

Each in a commit of its own, each with a test that failed without it: `cff1c8a` must-fix 2 (a role change leaves the directory alone; a removal or pause asked again answers as the first time did, so a retry finishes the directory step and ends the approvals; the route asks the store again after its step until the directory matches; the refresh token is refused after a pause or removal); `787e4b0` must-fix 3 (a store test for a paused and a removed member, rows intact); `930a943` must-fix 4 (removal sets the email to null, read from the row); `130e414` must-fix 5 (a member with no name yet is `gone` before anything is written); `117320e` must-fix 6 (only active leads count, two leads with one paused); `b1697b9` must-fix 7 (`join` turns away a paused member, the demo roster leaves out removed members, the consent answer asks the store). One test, of a pause and a resume at the same moment, checks the rule but did not fail on the old code. `cfc7abf` begins part 3 (the last-lead rule in the shared package as `leavesNoLead`). Worker tests 636 passed, typecheck and lint at `2fab63b`; part 2 (`707a40c`) holds the People page, a screen for somebody in no chapter, and a removed member's page. The second pass reads all of it when the story returns.

## Second pass: with teams, answer A22 and the screens, head `414d2fe` (`be5958d..414d2fe`; about 1,080 lines added, the story 2,433)

### Criteria → tests (`e2e/na-23.spec.ts`)

- AC1: ok — as a member: four rows with role and team, search by name (capitals, an accent, spaces) and by skill, and the empty state.
- AC2: ok — a new role, a pause and a removal, each asked, confirmed and still there after a reload; Escape changes nothing. Resume is never pressed (must-fix 9).
- AC3: ok — no Change on the only lead's row, and the route answers 409 to all four changes.
- AC4: ok — four routes 404, Claude refused, the no-chapter screen, and her name at her page.

**My checks on `414d2fe`:** typecheck, lint, test (661), e2e (162 in 9.4 minutes) and check, all exit 0.

### Held

Rule 1: both routes behind `inChapter`, only `c.var.chapter.id` opened, both in the walk of every route. Permissions through `can` in the store and on the screen. A22 for the list, a person's page, the teams' people, the search, the page source and the API answers; a lead who steps down loses the paused rows at once. Migration 0004 and its snapshot; a removal clears teams in one transaction, with a test that reads the rows; a paused member on no team's list through the one `isActive` condition. No email but its owner's chosen one, on their page only. The sheet's keyboard after open, choose, confirm, Escape, Cancel, a 500, a 409 and no answer on another person's row; a removal passes to the next row's Change. Double click, triple click, double tap and held Enter each send one request. Names of 60 letters and skills of 40 inside their cards at 320. `e2e/na-22.spec.ts` and `e2e/na-25.spec.ts` not weakened.

### Must-fix

8. `apps/worker/src/api/people.ts:83` (with `:40`, `chapter-store.ts:361-373`) — `settle` reads the member's standing through the actor's role, which answers none once the actor is no active lead; it then returns before any directory step and the route answers 200. A lead who pauses or removes themselves beside a second lead keeps their directory row and connector approvals (`/api/session` still lists the chapter); an actor demoted before the re-read leaves a resumed member with no row. `docs/ARCHITECTURE.md:69` promises the opposite. Right: read the standing by the member's id, in a store method called only after `changeMember` allowed the change; Worker tests: of two leads one pauses and one removes themselves, then the session lists no chapter, the token gets 401 and the refresh `invalid_grant`; and an actor demoted before the re-read still has the directory step taken.
9. `apps/web/src/people/use-people.ts:88` (with `people-screen.tsx:69-73`, `:167-173`) — after Resume on a page loaded while the member was paused, the row says "On no team yet" though they are on a team, until a reload (seen at 390 and 1440); and no browser test presses Resume. Right: people and teams asked anew after a made resume; a step in AC2: resume Søren, the question says Claude has to be connected again, his row says "Coordinator" and "On Outreach".
10. People as one of two leads, own row, "Make coordinator" confirmed by keyboard and not made (500, no answer, a late answer; `people-screen.tsx:150-153`) — the shell is told of the step down before the server answers, every Change leaves and returns, and the keyboard is left on the page. Right: the shell told from the server's answer; the keyboard on the row's Change when the change is taken back; a test.
11. People, the empty search result, every size — a typed word without spaces (from 32 letters at 320; a pasted address) runs out of the card and off the screen. Right: the echoed text breaks inside the card, as names do; a test.

### Should-fix

Code: `restOfGestureGoesNowhere` is no second way of `oncePerGesture`, but the two comments should say which is used when; the toasts for 403, 404 and 409 are tested nowhere; the questions for a new role and a pause never rest on film; `photoFor` still serves a paused member's photo to anybody who kept its address; only reloads are numbered in `use-people.ts`, and a failed reload is silent; the size (this should have been two changes).

Design: after a refused removal the keyboard is on the next person's Change, not the returned row's; Back leaves People instead of closing the Change sheet; the second press of a double press on Change or a choice can close the sheet; the question is not tied to its button for a screen reader; at 320 the role and team lines break beside Change; a paused person's page says nothing of the pause to a lead; a removal above the only lead's row sends the keyboard to the search; a removed or paused person at the chapter's address is offered "Go to your chapter", which leads nowhere; the search's clear cross is the browser's own; the skeleton's rows are a line short; the name link is 20 pixels high.

Nits: `packages/shared/src/people.ts:6-7` "paused or not" is untrue since A22; "A lead of your chapter can invite you again" is untrue of a paused person; " · " written in two components; a coordinator cleared without `updatedAt`; `chapter-store.ts` at 499 lines; a removed member's former role in the answer; a ref written while drawing; "On A and B and C" when a team's name holds "and"; the lead's More sheet at 320 by 568 scrolls.

## Verdict of the second pass: sent back, the story's first return

Four must-fix: 8 to 11.

### Decided by the orchestrator for the fix round

- **Taken with them:** after a refused removal the keyboard on the returned row's Change; one test of the 403, 404 and 409 toasts; `photoFor` answers for active owners (a paused member's photo to leads only, or to nobody); the words to a paused person ("A lead of your chapter can resume you", not "invite you again") and `people.ts`' comment; a removed or paused person at the chapter's address not offered "Go to your chapter"; at 320 the role and team lines at the row's full width; every request in `use-people.ts` numbered, as `use-teams.ts` does; the two gesture helpers' comments.
- **Carried:** Back closing the Change sheet; one press per gesture on the dimmed page and Cancel; the question tied to its button for a screen reader; "Paused" on a paused person's page for a lead; the keyboard after a removal above the only lead's row; the search's clear cross; the skeleton's row height; the name link's height (with Teams'); the questions resting on film; the nits. A person who joined and has not said their name stays invisible to leads (showing them would name them by their address, against story 2.4); the builder's question, a count of them for leads, is settled as minor: not built, carried to Epic 3's first story that touches People.
