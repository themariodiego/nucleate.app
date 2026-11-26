# Review of NA-29, story 3.2: see the board

## First pass (26 November 2026)

Range `26403dd..a0d08e2` on `story/na-29`. A fresh code reviewer read from git; a fresh design reviewer looked at 320 by 568, 390 by 844, 768, 1024 by 800, 1280 by 800, 1440 by 900 and 200% of 1280, as a lead and as a member, in forced colours, with axe clean in every state reached (10 runs); the orchestrator ran the five checks alone on `a0d08e2` (typecheck, lint, 908 tests, the browser suite, `pnpm check`; counts in the ticket).

**Verdict: approved by both reviewers, no must-fix. Returned for one short pass** on the should-fix items below that a film of the board would show, before QA records it. The product owner's precedent for a short pass beyond a story's returns (stories 2.3, 2.4, 2.6) is followed.

Criteria: all four proven by their tests (`e2e/na-29.spec.ts:68, 125, 205, 261`), each red before the code. Rule 1 holds: `/live` sits under the membership check and the isolation suite asks it from the routes table; the route builds a fresh request with only `Upgrade` and the session's member, so a browser's header never reaches the store; the store refuses anybody not an active member whatever the directory said; `broadcast` sends one word and no task; a chapter's tabs live in its own object. The three new states are in no write schema and move from nowhere. Earlier tests adjusted, not weakened. Every control measures 44 high; nothing overflows at 320 or 200%; the chosen tab and chip are underlined under forced colours.

### Short pass (taken now)

Code:
1. `apps/web/src/api.ts:88-98`: a change made while a tab's socket was down never shows until the next change, and a lost socket is reopened every 3 seconds for ever, also after a 401 or 404. Right: refresh on every (re)open; a capped backoff (3 s doubling to about a minute); stop after repeated refusals.
2. `apps/worker/src/chapter/chapter-store.ts:436-438`: a lead's draft write tells every member's tab `tasks.changed`, so members refetch for nothing and learn that something hidden happened. Right: broadcast only when the write touched an on-board state (`isOnBoard` before or after).
3. `apps/worker/src/api/live.ts:16`: a second Origin check beside `fromOwnPage` (rule 9). Right: let `fromOwnPage` take a websocket GET.

Design:
4. The lead's cue line ("2 drafts and suggestions wait below.") is drawn only when the tasks arrive, so everything under it drops 26 pixels on load; keep its room in the skeleton or draw it from the first answer.
5. From 1024 wide the one primary button spans the whole board column (a 1056-pixel black bar over four columns); cap it at a form's width.
6. At 390 and 320 the four tabs wrap into a 2 by 2 cluster of pills under the Mine chip, which is the same pill, so filter and column switch read as one loose set: one row that scrolls sideways with the chosen tab in view, or a 2 by 2 grid that lines up as one control, and a divider or more room between Mine and the tabs.
7. A kept filter has no sign but the select's value and the black chip; "Open 1" says nothing of the hidden 3. Right: while any filter is on, a "Clear filters" link beside the filters, and the count says "1 of 4" (question Q68 settled as A, the count of what is shown, which stays; the "of 4" is added only while a filter is on).
8. The board's skeleton rows are one line where a loaded card is a two-line title and a tag line, so the card grows from 404 to 885 pixels at 1280; shape the rows like a card at the column's width.
9. Words (`apps/web/src/text.ts`): "Work sent for review waits here." for "Work that is handed in waits here."; "Approved work is listed here." for "lands here".

### Should-fix carried

- Story 3.3: when `in progress` becomes reachable, the behavioural test of the moves guard; the broadcast's payload and whether an optimistic claim brings TanStack Query (DECISIONS S28 names the trigger); "Mine" widens in `passesFilter`; where a holder's avatar sits on a card of 246 pixels at 1280 and 186 at 1024.
- Story 3.4: the task page still stands in the 440 column at 1280 (carried from 3.1 as well).
- Gate: a filter kept in the browser outlives sign-out on a shared device, keyed by member id (say so in Q69); the full-width primary button pattern on every chapter screen once a column is wider; forced colours on every board state (the empty-state spheres are fills); Enter on the cue should show the ring on the heading; the components page's segmented block.

### Nits

`segmented.tsx:22` uses `querySelector('#'+id)` where `getElementById` is safe with React's ids; a needless `...{}` spread; `window.ts:23` carries `'1024px'` as a second copy of the token; `board-columns.tsx:4` imports `Bar` from a screen (as `skeleton.tsx` does, carried); a redundant type annotation in `board-screen.tsx:507`; a dynamic import beside a static one in `tasks.test.ts:280`; no shared test that the two write schemas refuse the three new states; tab labels carry the count in the same ink where the desktop heading sets it quieter; at 1024 the four columns leave 186 pixels each, the narrowest the layout should go.

### Size

About 720 lines of product code against the aim of 400. The code reviewer finds two separable pieces (the segmented control with its components-page block, about 220 lines; the carried items from 3.1). Not split now: the story is built and green; noted for the epic report.
