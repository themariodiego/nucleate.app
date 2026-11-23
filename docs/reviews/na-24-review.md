# Review: NA-24, story 2.6, organise teams

Base `55686f1`, branch `story/na-24`. Built before story 2.5's screens, by answer A4. The builder stopped at the size cap after part 1 (the server); one branch, reviewed in passes while it is built.

## First pass: part 1, as it stood at `6fa1eda`

The spec (`e2e/na-24.spec.ts`, written first); the rules (`can()` with a team as subject for `answer-join-requests`, `manage-teams` for leads; `packages/shared/src/teams.ts`); the store (migration `0003_teams`, `apps/worker/src/chapter/teams.ts` with one projection of members, `teamsFor` and `changeTeams`), seven routes in `apps/worker/src/api/teams.ts`, two demo teams per demo chapter, and a test that walks every chapter route at another chapter's address. About 1,420 handwritten lines with the spec. Read from git objects by a reviewer who did not see the build.

**Verdict: two must-fix and one weak criterion; taken by the builder with part 2, not a formal return.**

### Criteria → tests (`e2e/na-24.spec.ts`)

- AC1: ok — "AC1: as a lead, I create a team with a name and a purpose, and add members and a coordinator". In a chapter of its own, so its opening empty state also shows that a chapter made by `pnpm chapter:create` gets no demo teams; the server side in `apps/worker/src/api/teams.test.ts:87-184`.
- AC2: **weak** — "AC2: everyone in the chapter can see the teams and who is in them" (:210-245): a member, a coordinator and a lead are shown the teams' names and purposes, but "who is in them" (a team opened, its members, its coordinator marked, no `@`) only to the lead, the last in the loop; the member never opens a team on a phone either. The Worker test proves it for a member at the route; the film does not.
- AC3: ok — "AC3: as a member, I ask to join a team, and a lead or its coordinator accepts": the chapter's coordinator who coordinates another team sees no requests on this one; a member who coordinates this team accepts; the lead declines, and accepts a second request.

### Must-fix

1. `docs/ARCHITECTURE.md:172` — "Today it is `can(actor, action)` with one action, `invite`" is untrue: three actions now, and `can(actor, action, team)` for `answer-join-requests`, where the team's own coordinator may answer whatever their role. Say so, and name the table's `teamCoordinator` column.
2. `apps/worker/src/chapter/teams.ts:116-127` — "Whoever asked to join is answered by it" (adding somebody answers their request) has no test: deleting those lines fails nothing. A test: a member asks, the lead adds her, her request is null and nobody's list of askers holds her.
3. AC2 (from the map above): open a team as an ordinary member on no team, and close up on its members.

### Should-fix

- `apps/worker/src/chapter/teams.ts:170` against `:74` — two readings of who coordinates a team: the list counts a coordinator only if they are on the team and shown; answering a request passes the raw `coordinatorId` to `can`. They agree today; once story 2.5 keeps paused and removed rows, a hidden coordinator would be refused on screen but pass in the answer, and come back as coordinator when resumed. One helper, "the coordinator of this team as shown", in both places.
- `apps/web/src/text.ts:176` with `apps/web/src/shell/places.tsx:111` — the page for a role would say "Only a lead … can answer requests to join a team", which is untrue: a team coordinator can. Keep that action out of the page for a role, or name the team coordinator.
- `teams.test.ts:195` — nothing checks that a coordinator who is not a lead gets each asker in `people`, which is how the screen names who asks.
- `apps/worker/src/api/teams.ts:57-68` — the `:team` and `:member` path parameters reach the store unvalidated; parse them at the edge.
- `docs/ARCHITECTURE.md:69` — the paragraph of each story's routes lacks the seven team routes.
- What story 2.5 must change when it returns (the orchestrator writes it in `docs/STATE.md` at the merge): its migration `0003_member_status` collides with `0003_teams` and becomes `0004` with a fresh snapshot; its `allowed` table takes this story's `{ roles }` shape; `shownOnTeams` uses 2.5's active-member condition, one condition and not two; removing a member deletes their team rows and requests and clears any team they coordinate, in the same transaction; a paused member is hidden by the projection.

### Nits

`plain` repeats `profile.ts`' normalising, and `teamNameKey` will be a second folding rule beside 2.5's search rule; `max(most)` counts UTF-16 units, not letters, and `\s` misses U+200B; a create does not say which team is new, and the spec finds it by the name as typed; the route walk leaves out `ALL` routes and the bare chapter path (already carried); `e2e/na-24.spec.ts:367` asserts `members` where `request: null` says what is meant; `docs/TEST_STRATEGY.md:94` could add the demo teams.

### Part 2 must not get wrong

1. The coordinator first in a team's list, in one place, from `team.coordinator`; never mark somebody coordinator who is not in its members.
2. Names from the answer's `people` only (name and photo); never `/people/:id` for a list or a request row (it carries line, skills and sometimes email).
3. The answer buttons by `can(me.member, 'answer-join-requests', { coordinator: team.coordinator })`, or by the server's `asking` being present; never a hand comparison such as `team.coordinator === me.id` or `role === 'lead'` in a component. Create and add controls by `can(me.member, 'manage-teams')`.
4. Never the page for a role for `answer-join-requests`: a team's page is for everybody.
5. Every refusal in words in `text.ts`: 409 `taken` ("There is a team of this name already. Choose another."), `notMember`, `notOnTeam`, `answered` (answered a moment ago by somebody else; reload the list). A 404 on a team's address, no such team or another chapter's id, is one "no team here" state.
6. Every change (create, add, make coordinator, leave, ask, accept, decline) shows at once, then takes the server's whole answer, and rolls back with a toast on failure; never a stale optimistic state merged over the answer.
7. Leaving is `DELETE …/members/<own member id>`; a coordinator who leaves is no longer coordinator, as the answer says.
8. No "Withdraw request": there is no route for it.
9. The add list offers `people` minus the team's members; people with no name yet are absent by design.
10. `e2e/na-24.spec.ts:176` matches "Carl ExampleNora Example" exactly, with nothing between: initials or any text in a row would fail it; match per list item without weakening it. A close-up of a whole members list must fit about 448 by 211; if three rows do not, name a row.
11. Teams in the More sheet changes story 2.7's places: `docs/DESIGN.md` (the places and a Teams entry) and `e2e/na-25.spec.ts` kept true without weakening it.
12. `docs/ARCHITECTURE.md:69` and `:172`.

### The first pass's items, as the builder took them with part 2

Must-fix 1 (`1e52f83`: the architecture describes three actions, `teamCoordinator`, both call shapes); must-fix 2 (`9c7e8fc`: adding a member answers her request, `apps/worker/src/api/teams.test.ts:321-331`); must-fix 3 (AC2: a member on no team opens two teams and reads who is in them in close-up). Should-fix: one helper `coordinatorAsShown` for the list and for answering; ids checked at the edge (400, no store reached); askers in `people` for a team coordinator who is no lead; the seven routes in the architecture; the page for a role kept from team actions by its type. Not taken: the lines about story 2.5's return, which are the orchestrator's.

## Second pass: part 2, code head `2ff52ad` (`6fa1eda..2ff52ad`; about 2,345 handwritten lines in all)

### Criteria → tests

- AC1: ok — the empty state in a chapter of its own; spaces refused; a duplicate name refused whatever its capitals and spaces; members added one at a time and read row by row; the team coordinator named and shown first; the page reloaded; a member gets no form and a 403.
- AC2: ok (was weak) — a member on no team reads the purposes in close-up and opens two teams, with the team coordinator marked and the members in close-up; on a phone; another chapter's address 404.
- AC3: ok — and a new test of a request accepted while the asker's page stands open.

### The twelve points for part 2

Held: the team coordinator first; names from `people` only, no `/people/:id`, no email; answer buttons from the server's `asking`, create, add and remove by `can(member, 'manage-teams')`, no role compared by hand; the page for a role kept from team actions by its type; the refusal `taken` in words, tested; a change shown at once, the whole answer replacing the state, rolled back with a toast (tested for asking); no withdraw; the add list leaving out the team's members; the row-by-row match; Teams first among the chapter's pages in the More sheet, with story 2.7's "first link drawn" test still proving it; the documents. Not held by a test: leaving, a lead's Remove, and the no-team card (must-fix 4); the words "Answered already." and "The team changed. See it now."

### Code review: must-fix

4. `docs/DESIGN.md:175` with `apps/web/src/teams/team-screen.tsx:102-105`, `:165-178`, `:60-68` — three things the page promises have no browser test, each with its own code path: Leave team (only its visibility is checked), a lead's Remove on a row, and "There is no team here" for an unknown or another chapter's team id. One short step each.

### Design review

A reviewer who did not see the build looked at Teams and a team's page as a lead, a member and a coordinator, at 320 by 568 and 390 by 844 by touch and 1440 by 900 and 1280 by 600 by keyboard and mouse, in every state. Held as built: no email anywhere; a double tap or double click on Create sends one request; every change shows at once and is taken back with a toast; a wrong team id shows one plain card; Teams first among the chapter's pages in the sheet, More with `aria-haspopup`; the carried fix of story 2.7 holds (at 320 by 568 the bar's items are as tall as at 390, icons clear of their labels, the Focus disc with its gap); "Team coordinator" reads apart from the chapter role "Coordinator of …" (question Q59).

**Must-fix (design)**

5. A team's page, a lead's member select, at 320 and 390 — cut off: "Choose", "Choose a membe", and a chosen "Gamma Lead" shows "Gamma", so the lead cannot see who they are about to add. Right: the select at full width with "Add to team" under it below 480, and a visible label.
6. A team's page, a lead's Remove on the last row when the row above is the team coordinator's, every size — the keyboard falls to the page: `keyboardToNeighbourOf` (`apps/web/src/ui/keyboard.ts:23-29`) looks for the pressed button by its position, and the coordinator's row has only Remove; the same mismatch puts the keyboard on the next row's "Make team coordinator" when the coordinator's own Remove is pressed. Right: the same button by what it does, or the list's heading when there is none; a test for each case.
7. Teams, a lead's Create when the answer is lost after the server made the team — the toast says "Not created. Try again." though the team was made; trying again says the name is taken while the list does not show it, because a failed create does not ask for the teams again: a dead end. Right: words for no answer, as the profile has, and the teams asked for again after any failed create.

**Should-fix (design)**

- A lead's member rows at 320 and 390: "Make team coordinator" and "Remove" stack on lines of their own, set in from the name, so a team of 40 is about 7,000 pixels tall on a phone. Both on one line under the name.
- "Asking to join" stands under the whole member list; while somebody asks, the card belongs above "Members" (a guide change).
- After Leave team or Ask to join by keyboard, the keyboard goes to the wrapper around the standing line and button, drawing a square outline across the card, where Enter does nothing.
- The team coordinator leaves in one press, and nothing on the team's page says it has no team coordinator now.
- A team that could not be loaded: a card with no title, so the screen has no `h1`.
- Another chapter's team address shows the shell's "There is no chapter here for you", which shows nothing of that chapter; the guide's Team entry should say so.

**Nits (design):** "3 / members" breaks between number and word at 320; the demo team "Events" shares its name with the Events place; the list's first team name sits lower than the title above; the team link's focus ring touches the purpose under it; after Back from a team, Tab goes to "Team name", not the link followed; "Answered already." could say who answered.

### Code review: should-fix and nits

- `apps/web/src/teams/use-teams.ts:34-36, :66` — whichever answer arrives last wins, even if it is older: with two changes in flight (accepting two askers quickly), the first change's answer can come back after the second's and bring the second asker back into "Asking to join" until the next focus; the same for a reload. Number every request and keep an answer only if nothing sent later has been answered.
- `TeamScreen` is about 170 lines against about 50; the Members card and the Asking card as components of their own.
- The words "Answered already." and "The team changed. See it now." are drawn by no test.
- Nits: the screen works out again who coordinates (use the server's value); "a lead asks nothing" is a screen rule the store does not hold; two locators that depend on markup; part 2 alone is about 950 lines; the first pass's nits.

## Verdict of the second pass: sent back, the story's first return

Four must-fix: 4 to 7.

### Decided by the orchestrator for the fix round

- **Taken with them:** the ordering of answers in `use-teams.ts` (numbered, an older answer never replacing a newer one), with a test of two changes answered out of order; a lead's member rows with both actions on one line under the name; the "Asking to join" card above "Members" while somebody asks, and the guide with it; after Leave team or Ask to join, the keyboard on the button that takes the pressed one's place; a title on the card of a team that could not be loaded; the guide's Team entry saying what another chapter's team address shows; the two refusal words drawn by a test.
- **Carried:** `TeamScreen`'s length (the two cards may come out as the round's fixes touch them); a sentence when a team is left without a team coordinator, and an Undo on Leave; the nits; what story 2.5 must change when it returns, written in `docs/STATE.md` at the merge.

## Third pass: the first return, code head `e2959e6` (`2ff52ad..e2959e6`; 493 lines added, 128 removed)

The builder took the four must-fix and the seven items taken with them, each in a commit of its own with its test written first. One change goes past the list, because a lead's two row actions need 345 pixels and a row has 248 at 320 and 318 at 390: the team coordinator is now named through a labelled select and "Name team coordinator" above the list, built like adding a member (`ChooseMember`, `apps/web/src/teams/team-parts.tsx`), and each row keeps only Remove. Both reviewers judge it sound: a lead finds it and does it by touch at 320 and 390 and by keyboard at 1440, and it ends the mismatch of must-fix 6 at its root.

### Code review

Must-fix 4 to 7 are fixed, each with a test that fails without its fix (Leave team at `e2e/na-24.spec.ts:356-362`, a lead's Remove at `:199-204`, no team here for an unknown id and for Beta's team at `:278-284`; the selects measured at 320, 390 and 1280 at `:471-507`; the keyboard after Remove in three cases at `:510-541`; a create with a lost answer at `:585-603`). AC1 and the keyboard test name the coordinator through the select and assert no less. `apps/web/src/ui/keyboard.ts:25-33` leaves the invitations page as it was. `use-teams.ts:30-50` is right: every request numbered, refusals not counted as kept answers, an older answer arriving last dropped.

**Must-fix**

8. `e2e/na-24.spec.ts:605-637` — "Two answers that come back out of order: the newer is kept" passes on the old code: `waitForResponse` resolves when Carl's answer reaches the browser, before the screen has taken it, so the first polls of `toHaveCount(0)` and `toHaveCount(2)` pass before an old answer could bring Ida back; and it is set up after both clicks, so it can wait for an answer that has already come. Right: start it before the clicks, and before asserting wait for what only happens once Carl's answer is handled; the assertions then fail on the old `use-teams.ts`.

**Should-fix:** `team-parts.tsx:93-95` — `pressed` is never cleared, so after one Ask or Leave every later change to the standing line (a reload when the window comes back, a request answered elsewhere) takes the keyboard back to it. **Nits:** nothing exercises the matching by words in `keyboard.ts` now that every row has one button; `docs/DESIGN.md:175` should say "or before it, for the last row"; pressing "Name team coordinator" with the current coordinator chosen says nothing.

### Design review

Held: must-fix 5 (both selects labelled and whole; a chosen name fits at 320), 6 (the keyboard after Remove in all three cases), 7 ("No answer. Check the list." with the team in the list; a 500 still "Not created. Try again."); rows one line each (a team of 40 about 3,600 pixels on a phone, down from 7,000); "Asking to join" above "Members" at all four sizes; the keyboard after Leave and Ask; the not-loaded card's title; the guide's Team entry.

**Must-fix (design)**

9. A team's page, a lead presses "Name team coordinator", every size — the keyboard falls to the page as the new team coordinator shows: the control has `key={coordinator ?? ''}` (`apps/web/src/teams/team-screen.tsx:169`), so it is drawn afresh and the pressed button is gone. Right: keep the control in place so the button keeps the keyboard, or hand it to "Members"; a test.
10. A team's page, a lead adds the last chapter member who is not on the team, by keyboard — "Member to add" and "Add to team" give way to "Everybody in Gamma is on this team." and the keyboard falls to the page. Right: the keyboard on that sentence or on the "Team coordinator" select; a test.

**Should-fix (design):** at 320, Remove beside the name leaves the name 110 to 140 pixels, so every name breaks ("Carl / Example") and the team coordinator's row runs to four lines, while Remove's padding leaves room at the row's end: give the name that room. Taste: as a lead on a phone the two forms take about 520 pixels before the first member, so at 320 by 568 no member shows on arrival.

## Verdict of the third pass: sent back, the story's second return

Three must-fix: 8 to 10. This is the last return the run allows; after it the story goes to QA, and a further failure needs a person.

### Decided by the orchestrator for the second fix round

- **Taken with them:** `pressed` cleared after the first render that follows the press; at 320 the member's name given the room Remove's padding leaves, so a two-word name stays on one line; the guide's "or before it, for the last row".
- **Carried:** the two forms before the first member on a phone (taste: a question of the screen's order for the epic's design look); a test of the matching by words in `keyboard.ts` with rows that differ; a word when "Name team coordinator" is pressed with nothing changed; everything carried before.

## Fourth pass: the second return, code head `e3b1f60` (`e2959e6..e3b1f60`)

**Code review: approve.** Must-fix 8 is fixed: the server makes Carl's accept first, Ida's decline reaches the page first, and the test waits for Carl's own toast, which in 2ff52ad's hook shows in the same callback that applies his older answer, so the test now fails on the old `use-teams.ts` (the builder ran it three times each way). Must-fix 9 (`key` gone, `ChooseMember` follows `chosenFirst` through state worked out while drawing), 10 (the keyboard on "Everybody in … is on this team." when it is first drawn), `pressed` read once, the name's room at 320 and the guide's line each have a test that fails without its fix. `bcbf098` (Remove's box "not before the name's end" in place of "strictly after") is justified: the gap is now inside Remove's padding, and the name staying on one line is held by the new test at `e2e/na-24.spec.ts:790`. Should-fix: a refused Ask to join by keyboard loses the keyboard; `docs/DESIGN.md:175` says where the keyboard goes after a row leaves twice.

**My checks on `e3b1f60`:** typecheck, lint, test (634), e2e (153 in 9.3 minutes) and check, all exit 0. A first run on `e2959e6` was stopped: 16 browser tests failed when the design reviewer stopped a dev server the suite was reusing; the rule now is the design look after the checks, never during.

**Design review.** Held: must-fix 9 at all four sizes, and on a 500 the select goes back with the keyboard still on the button; must-fix 10; the keyboard after Ask and Leave stays where the member put it when the window comes back; "Carl Example", "Nora Example" and "Otto Example" on one line beside Remove at 320.

Must-fix (design):

11. A team's page, by keyboard, every size: a refused change drops the keyboard to the page. Ask to join refused (the sentence that had it empties and is hidden), Leave team refused ("Ask to join" gives way to "Leave team" again), adding the last member refused (the sentence gives way to the form). Right: when a change is taken back, the keyboard on the control back in its place; a test each.

Should-fix (design): a change by somebody else can take the keyboard's place (a member leaves, a lead adds them back, the window comes back: "Ask to join" becomes "Leave team" and the keyboard falls to the page), which the same rule mends; at 320 and 390 Remove's focus ring crosses the card's edge onto the canvas, now that the button reaches it.

## Verdict of the fourth pass: one short pass, by the product owner's choice

Both returns the run allows are used. The product owner chose one short pass (23 November 2026), as for story 2.3: must-fix 11, with the rule that when the control holding the keyboard is replaced it moves to its replacement (which mends the code review's refused Ask and the design's change by somebody else), Remove's focus ring kept inside the card on a phone, and the guide's sentence said once. Then a narrow design look, the orchestrator's checks, and QA.

## Fifth pass: the short pass, code head `6508304` (`e3b1f60..6508304`)

**Code review: approve.** `KeyboardPlace` (`apps/web/src/ui/keyboard-place.tsx`) remembers the control in its place that last had the keyboard and, after a render in which that control was removed or hidden while the keyboard is on the page or on it, gives the keyboard to the place's first button or select, or else its sentence. All four cases on a team's page work out; it has no listeners of its own and nothing to clean up; a Tab or click to another control clears what it remembers. It is not a second way of doing what `keyboardToNeighbourOf` does: that one acts before a row leaves a list, this one after a control in one place is swapped. The test at `e2e/na-24.spec.ts:828-891` loses the keyboard to the page in each of its four steps on `e3b1f60`. Remove's ring is drawn inside the button (`-outline-offset-2`), with a test at `:893-920` that fails on the old offset. The guide says once where the keyboard goes after a row leaves.

**My checks on `6508304`:** typecheck, lint, test (634), e2e (155 in 9.5 minutes) and check, all exit 0, with nothing else running.

**Design review: approve.** By keyboard at 1440, 1280 and 390, with the server answering 500 at once and after 1.2 seconds: Ask to join, Leave team and the last add, each refused, end with the keyboard on the control back in its place; after somebody else adds a member back, on "Leave team"; Remove's ring inside the card at 320 and 390.

### Carried from this pass

- After a refused last add, the keyboard is on "Member to add", not "Add to team" (Enter opens the select instead of trying again).
- A click on the blank page keeps what `KeyboardPlace` remembers, so a later swap by somebody else takes the keyboard back and can scroll the page (`focus({ preventScroll: true })` when out of view, or treat that blur as leaving).
- `keyboard.ts` and `keyboard-place.tsx` should each name the other in a comment, with when to use it.
- Remove's ring sits 2 pixels inside the card's edge on a phone.

## Verdict: approved after two returns and one short pass; In QA

Every must-fix, 1 to 11, is fixed with a test that fails without its fix. Carried for the epic and the next story that touches teams: everything under "Carried" in each section above, story 2.5's items (written in `docs/STATE.md` at the merge), and at 320 a name wider than about 114 pixels or the "Team coordinator" note taking two lines beside Remove.
