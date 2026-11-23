# Review: NA-25, story 2.7, move around the app

Base `c82e110`, branch `story/na-25`. Built after stories 2.2 to 2.4 rather than straight after 2.1, against answer A4 (see `docs/STATE.md`, "Decisions made without asking"). The builder stopped at the size cap after part 1 (the shell); one branch, reviewed in passes while it is built.

## First pass: part 1, as it stood at `d9bb56f`

The story's spec (`e2e/na-25.spec.ts`, written first); `whoMay` in `packages/shared/src/permissions.ts`; the shell: TanStack Router routes (decision S7) in `apps/web/src/app.tsx`, `apps/web/src/shell/chapter-shell.tsx` asking `/me` once and drawing the rail or the bottom bar, `apps/web/src/shell/navigation.tsx` with the More sheet as a native dialog whose open state is a history entry, the seven places with empty states, one page for a role in place of "This page is for leads", and the rail in place of every "Back to home". About 1,250 handwritten lines. Read from git objects by a reviewer who did not see the build.

**Verdict: three must-fix; taken by the builder with part 2, not a formal return.** Rule 1 holds: every chapter screen renders only through the shell, after the one membership check; somebody who is not a member, a chapter that does not exist and a stranger's `people/` address get the same words. The name step cannot be got round: the More sheet and its links exist only for a member who has a name. A role is read nowhere but for its words; `can` is the only gate.

### Criteria → tests (`e2e/na-25.spec.ts`)

- AC1: ok — "AC1: a rail with the seven places on a computer, a bottom bar and a More sheet on a phone". Nothing proves the bar sits at the foot of the window.
- AC2: ok — "AC2: the place I am in is marked, and the back button works everywhere": the walk, Back, a reload at each place, the profile and a member's page, an unknown address, another chapter, the sheet's entry and Back on a phone.
- AC3: ok — "AC3: every place says what will appear there and what I can do first": the words matched exactly; only Growth's button is followed, and only to the page, not to the field it names.
- AC4: ok — "AC4: a page that is not for my role says so plainly instead of an error": a member and a coordinator, `closeUp` on where Invitations would stand, the address itself, a lead, and a 403 from the server.

### Must-fix

1. `apps/web/src/profile/profile-screens.tsx:85` with `apps/web/src/shell/chapter-shell.tsx:54` — after a save the shell keeps the old copy of the member: `ProfileScreen` passes `onSaved={() => undefined}`, and moving between screens no longer reloads the page, so `/me` is not asked again. A member saves new skills, goes to Board, presses "Add your skills", and the form opens on the values from before the save; saving again puts the old values back. A new photo is missing from the rail and the sheet, and Home names the old name. New in this story: at the base every move loaded the page again. Right: the shell takes each saved profile (from the name step, from Your profile, and the photo's answer), with no second `/me`; a test: save, go to another place, come back, and the saved values show.
2. `apps/web/src/shell/navigation.tsx:149-152` with `chapter-shell.tsx:89-90` — the bar draws More in every state, while `/me` is asked, after it fails and for somebody signed out, but the sheet exists only once the member is known: each press adds a history entry and nothing opens, Back then seems to do nothing once per press, and a press made while waiting opens the sheet unasked when the answer comes, even right after the name step. The rail already leaves its More out until the member is known. Right: the same in the bar; a test that presses More on a phone while `/me` is held.
3. `apps/web/src/home-screen.tsx:97-99` — Sign out now runs from the sheet's history entry, so `location.replace('/')` replaces only that entry, and Back after signing out lands on the screen the member was on, in the document of the session that ended (from the back-forward cache, their Home with their name and chapter). The comment "Back must not lead to a screen of the session that ended" is untrue. Right: leave the sheet's entry first, or handle it another way; a test: Sign out from More, press Back, and nothing of the chapter shows.

### Should-fix

- `navigation.tsx:70-72`, `apps/web/src/ui/sheet.tsx:39-45` — `hide` calls `history.back()` every time: a double tap on the dimmed page, or Close then Escape, steps back twice, and on the tab's first entry leaves the app. Step back only while the current entry carries `more`, and once.
- `sheet.tsx:30` — the keyboard is given to the first link, Events, which is hidden on a computer, so it starts on Close; the comment is untrue from 480 pixels. The first link that can be seen, with a check at computer width.
- `chapter-shell.tsx:61-91` — while `/me` is asked the rail and bar are drawn for everybody, so somebody who is not a member, not signed in, or still owes their name sees them come and go. No chapter data is in them, so rule 1 holds, but the comments and `docs/DESIGN.md:132` say otherwise, and the spec's `toHaveCount(0)` retries until the rail is gone and cannot see the flash.
- `navigation.tsx:83, :231-233`, `chapter-shell.tsx:52` — the address is split by hand beside the router: a second way to read an address (rule 9). The chapter and the matched route from the router.
- `apps/web/src/shell/places.tsx:52-54`, `text.ts` — every first step opens only the top of Your profile: "Set your time zone" and "Add a photo" do not take the member to that field, and "Add a photo" shows when the member has one. Each step lands on the field it names, with the keyboard there, and its words fit the member's profile; tested with `toBeFocused` or `toBeInViewport`.
- `e2e/na-25.spec.ts:296-297` — the edge test said `/me` is asked exactly once and now accepts any number. At most 2 for Strict Mode in the local app, and a step moving between three places that checks `/me` is not asked again.
- `na-25.spec.ts:315-336` — the name step is tested at one address only; also `/<chapter>/board`, `/<chapter>/invitations` and a member's page for a member with no name.
- `na-25.spec.ts:57-61` — nothing proves the bar is at the bottom.

### Nits

`saved?.at === pathname` stays true as long as the shell lives; More opens a dialog without `aria-haspopup="dialog"`; whether opening More low on a long page scrolls the page behind it to the top; "and no bar" counts only More buttons; Tab reaching Sign out in the sheet is not asserted once.

### Part 2 must not get wrong

- The earlier specs: each step changed to go through the rail or More; no assertion removed or weakened; na-22 AC1 and AC2 match "Your profile" inside the sheet exactly, not "Fill in your profile" on Home; every accepted Sign out step reaches Sign out through More by keyboard and by touch.
- The bar's Focus disc: Focus stays a link named exactly "Focus" with `aria-current`, in the middle, at least 44 pixels; AC1's checks pass unchanged.
- Fixing the profile save adds no second `/me`; the shell's one copy is updated from the save's answer.
- `whoMay` gives only the words; `can` stays the only gate, in screens and in the store.
- `docs/ARCHITECTURE.md` §7: line 194 ("none of the three is installed yet", "`app.tsx` reads the address") is untrue now; line 191 ("each screen loads only its own code"): lazy routes, or say they do not yet.
- `docs/DESIGN.md`: line 120 (the rail's foot is the photo that opens More); line 132 (what waits while `/me` is asked); a paragraph on the sheet; the sheet, the symbol, the small avatar and the empty state's action on `/components`.
- `docs/STATE.md`, "Carried from reviews": close a line only where it is done; carry the rest honestly (the way in's time limit and waiting words; the link screen; the keyboard after Try again on the way in; the way-in flicker; an unknown address at the root; the jump from waiting to "This page is for leads" when the server refuses).

### Decided by the orchestrator

While `/me` is asked, the rail and the bar are drawn with nothing of the chapter in them, so that nothing moves for a member when the answer comes; somebody who is not a member sees them come and go. A member is the usual case, and nothing of the chapter shows. `docs/DESIGN.md:132` and the comments say so, and the spec holds that nothing of the chapter is in them while waiting.

### The first pass's must-fix, as the builder took them with part 2

`fe5a2c6` must-fix 1 (the shell keeps one copy of the member, updated from every save, the name step, Your profile and the photo's answer, with no second `/me`); `4d2d392` must-fix 2 (the bar shows no More until the member is known, keeping its room); `a04b99c` must-fix 3 (a page the browser shows again from its back-forward cache reloads); `5989a22` the should-fix taken, each with a test.

## Second pass: part 2 and the fixes, code head `61a88a8` (`d9bb56f..61a88a8`; about 1,980 handwritten lines in all, 660 of them specs)

### Criteria → tests (`e2e/na-25.spec.ts`)

- AC1: ok — the rail named two places at a time with `closeUp`; on a phone the bar's four links, More and the sheet's three places; a test that the bar sits on the window's foot with Focus in its middle.
- AC2: ok — the marked link with `aria-current="page"` in close-up at every place; Back and a reload through the places, the sheet, an unknown address, another chapter.
- AC3: ok — each first step followed to its field, `toBeFocused` and `toBeInViewport`, under a `closeUp`.
- AC4: ok — a member and a coordinator, the address itself, a lead, a 403 from the server; a lead refused by the server is not told "You are a lead".

### Code review

All three first-pass must-fix and every should-fix taken are fixed. Must-fix 3 holds as far as the page can: a page restored from the back-forward cache reloads, and the shell sends a signed-out person to the way in; the test dispatches a restored page's `pageshow` event, because the suite's Chromium runs with that cache off. Reloading every restored page costs text typed and not saved in a form on Back from another site, and a fresh GET of the consent screen on Back from claude.ai. Part 2's changes to the earlier specs remove and loosen no assertion: na-19 and the smoke test add "More" before Sign out; na-21's set-up waits for Home's title and opens Invitations through More; na-22 uses "Your profile" exactly; na-14 takes a twelfth block and stops the page's clock once the screen has its answer, which changes no assertion. Before the membership check the rail and bar hold only the seven place names (a test reads them); every chapter screen renders inside the shell after the member is known and named; roles are read only for their words, and `can` is the only gate.

### Design review

A reviewer who did not see the build looked at the seven places at 320 by 568, 390 by 844 by touch and 1440 by 900, at 480 by 800 and 1280 by 600 for the rail's limits, the More sheet by touch, keyboard and pointer and every way it closes, each first step, the page for a role, the waiting state, the name step at places' addresses, Back through five places and after Sign out, unknown addresses, the consent and sign-in screens, and the components page. Held as built: the seven places in the rail, Home, Board, the Focus disc, Rank and More in the bar; every target 44 pixels or more; the sheet starts on its first drawn link, closes by Escape, a press outside, Close and Back, and gives the keyboard back to More; every first step lands on its field; the page for a role is the same plain card for every case; after Sign out, Back shows only the sign-in card; the name step stands alone at every place's address; nothing moves for a member when the answer to who is signed in comes.

### Must-fix

4. Your profile, or any long page, with the sheet opened low, at every size — when More opens, the page behind the dimmed layer jumps to the top (706 to 0 at 390; 1018 to 0 at 320; 503 to 0 at 1440), and jumps back when the sheet closes. Likely cause: the router's scroll restoration treats the sheet's history step as a new page; the components page's sheet, which has no history step, does not jump. Right: the page behind stays where it was while the sheet opens, stands and closes.
5. `docs/DESIGN.md:162` — says nobody, a member with no name and another chapter's address get the same card with "Go to your chapter"; inside one's own chapter the card is another, beside the rail, with no button, and its sentence still says "go to your chapter". Right: inside the shell, words that fit where the member is ("Check the address, or choose a place to go on."), and the guide says both cards.

### Should-fix

- `apps/web/src/ui/sheet.tsx:30` — `Element.checkVisibility()` needs Safari 17.4 or later; on an older iPhone it throws, and with no error boundary a press on More takes the whole app down.
- The bottom bar's focus ring runs to the window's edge, so its bottom is cut there, and the raised Focus disc crosses it; the guide says a ring is never cut by the window's edge.
- The rail at 1280 by 600 is 669 pixels tall, so its foot, the only way to Your profile and Sign out on a computer, is cut off and reached only by scrolling the rail.
- `apps/web/src/api.ts:38, :55-60` — the 20-second limit applies to every request: a slow change that works becomes "no answer". No accepted test waits that long, but several specs hold a request open across steps (na-15, na-17, na-18, na-19, na-21, na-25), and at film pace a hold can pass 20 seconds.
- `apps/web/src/main.tsx:26-28` — a page restored from the cache can be painted for a frame before it reloads: hide it on `pagehide` when it may be kept.
- While who is signed in is asked, the card that holds the room is invisible, so a slow network shows the rail beside a bare canvas, where `docs/DESIGN.md` says an empty card stands.
- `apps/web/src/profile/profile-form.tsx:249-254` with `shell/places.tsx:54, :73` — a second way to reach a field (`name` attributes and `elements.namedItem`) beside the form's refs.
- The rail's foot, marked: a black pill behind the round photo, like ears.
- The components page shows the symbol inside the sheet's card, and the rail, the bar and the Focus disc not at all; its demo sheet's sentence names a Close it does not have.

### Nits

An import out of order and a long comment line in `chapter-shell.tsx`; More without `aria-haspopup="dialog"`; after the server refuses a lead the sheet still says "Lead of …" and offers Invitations; the sheet on a computer is centred in the window, 48 pixels from the card behind it; two hover shapes in the rail; Home at 320 by 568 scrolls by 3 pixels; a lone word on the sheet's role line with a long chapter name. The rail's foot reads "More": keep it (one word for one thing, and the sheet holds the chapter's pages too). People, when story 2.5 comes back: in the sheet, first among the chapter's pages, not in the rail.

## Verdict of the second pass: sent back, the story's first return

Two must-fix: 4 and 5.

### Decided by the orchestrator for the fix round

- **Taken with them:** `checkVisibility` replaced by a check every supported browser has; the bar's focus ring kept inside the bar, and the Focus disc ringed around itself; the rail's foot always reachable at 1280 by 600 (the `short:` variant, or a foot that stays put); the specs that hold a request open recorded once at film pace with the 20-second limit, and any hold that the limit would break made safe, without loosening an assertion; a page restored from the cache hidden on `pagehide` until it reloads; `docs/DESIGN.md` says the canvas stays empty while who is signed in is asked.
- **Carried:** one map of the form's fields for error focus, the name step and the first steps; the marked foot drawn as a ring; the components page's Navigation block; the nits; a check by hand on the preview, in Chrome and Safari with the back-forward cache on, that Back after Sign out shows nothing of the chapter.

## Third look: the fix round only (`61a88a8..fb7af0e`, 114 added and 12 removed in code and tests)

Both must-fix of the second pass are fixed. Must-fix 4: the sheet's history step goes through the router with `resetScroll: false`; it still adds one entry with the `more` state, its links still take its place, Back steps back once; opening and closing no longer move the page behind (706, 1018 and 503 stay put at 390, 320 and 1440), and the test fails without the fix. Must-fix 5: inside one's own chapter the card says "Check it, or choose a place to go on." beside the rail; at another chapter's address it stands alone with "Go to your chapter" and its button; `docs/DESIGN.md` says both. Taken and done: `getClientRects` for `checkVisibility`; every focus ring in the bar inside its item and whole at 390 and 320; a page kept in the back-forward cache hidden on `pagehide` (a page that is not restored cannot stay hidden); the empty canvas beside the rail while the chapter is asked, said in the guide. The earlier specs recorded at film pace under the 20-second limit all passed (story 1.5's criterion 5 waits, as before, for the product owner's first real comment); no earlier test changed.

### Must-fix

6. The page behind the open sheet still scrolls, on every size: a touch drag on the sheet or on the dimmed page, the wheel and PageUp move it (706 to 426 at 390; 1018 to 733 at 320), and it jumps back when the sheet closes. Right: the page cannot scroll while a sheet is open (for example `html:has(dialog[open]) { overflow: hidden }`, with `scrollbar-gutter: stable` on `html` so the page does not move sideways on a computer, and `overscroll-behavior: contain` on the dialog).
7. The rail's foot, kept in place in a short window, covers what is under it: at 1280 by 600 it spans 500 to 600 and Growth 502 to 569, so Growth is hidden, is not shown as marked on its own page, and Tab puts the keyboard on a link that is entirely covered, which fails WCAG 2.2's focus-not-obscured (2.4.11), the guide's floor; at 1024 by 560 Playbooks is covered too. The new test checks only More. Right: the seven places their own scroller above the foot, with the current place scrolled into view; or the rail tightened under the `short:` variant so that all seven and the foot fit down to 560. A test: Tab to Growth at 1280 by 600, and the element at its centre is Growth.

### Should-fix

- `e2e/na-25.spec.ts`, "Opened low on a long page…", the Escape step: `toBeHidden()` passes as soon as Escape closes the dialog, before the history steps back and the router restores the position, so `scrollY` is read too early and the next `page.goto` races the step back. Wait until the entry is the one before the sheet.
- Back restores a cached position, not where the page is: if the page behind changed height while the sheet stood, closing it jumps (must-fix 6 removes most of this).
- The Focus disc's keyboard ring looks almost like its marked ring, so a keyboard user on Home who tabs to Focus reads "you are on Focus"; on Focus itself the two merge into one thick ring.

### Nits

`Object.assign` where the codebase spreads; two comments stacked on one element.

## Verdict of the third look: sent back a second time, the last return the method allows

To do for the builder, three items and nothing else: must-fix 6 and 7, each with its test; and the Escape step of "Opened low on a long page…" waiting for the step back before it measures and before the next `goto`. Carried: the Focus disc's keyboard ring, the cached position, the nits, and everything carried before; the check by hand in Chrome and Safari with the back-forward cache on, including the snapshot a phone shows during a swipe back.

## Fourth look: the second return (`fb7af0e..0147449`, 176 added and 9 removed in code and tests)

**Code review: approve,** no must-fix. Item 6: `html:has(dialog[open]) { overflow: hidden }` catches nothing it should not (the only `<dialog>` in the web app is the sheet, always opened with `showModal()`; the toast is a status region, the consent screen has no dialog), and keeps the scroll position, so Back and the cached position agree; the touch test first proves that the same drag scrolls the page with no sheet open; the wheel test checks the kept gutter itself, since the suite's Chromium draws no scrollbar. Item 7: under `short:` the rail adds up to about 536 pixels and fits 560 with nothing over anything; below that it scrolls and the foot comes last; from 664 nothing changed; the test tabs to Growth at 1280 by 600 and 1024 by 560 and reads the element at its centre. Item 8: the wait for the entry before the sheet removes the race with the next address. The touch test's film moved from the phone device to a phone-sized window with touch; no assertion depends on pixel density. No existing assertion is weaker.

**Design review, last look: approve,** no must-fix and no should-fix. With the sheet open nothing moved the page behind it on Your profile, on Invitations (made long with twenty invitations) or on the components page, by drag, wheel or keys, at 320, 390 and 1440; each way of closing left it in place in five samples over 400 ms; nothing moved sideways at 1440; afterwards the page scrolled normally. At 1280 by 600 and 1024 by 560 the rail fits exactly, Growth is marked and visible on its own page, More is whole, and Tab passes every place with nothing covered or off screen, also at 540; at 1280 by 720 and 1440 by 900 it is exactly as it was. The short rail still reads as one calm column, the symbol keeping its clear space.

### Carried from the fourth look

- `apps/web/src/shell/navigation.tsx:46-47` — the short variant's tighter spacing is on the item the phone's bar shares with the rail, so on a phone window under 664 pixels high (320 by 568) the bar's items drop from about 69 to about 56 pixels, the icon touches its label and the Focus disc loses its gap; the targets stay above 44. `sm:short:`, or the variant on the rail's own classes. For the next story that touches the navigation.
- `e2e/na-25.spec.ts:725-729` — after the `history.state` wait, wait for the router to restore the position before reading `scrollY`.
- `html:has(dialog:modal)` would say what is meant; the rail at 664 to 668 pixels high scrolls by up to 5; on a system that draws scrollbars, the kept gutter is an undimmed strip while the sheet is open and moves the one-card screens of the way in about 8 pixels left of centre (`stable both-edges` would keep them centred); the components page's sheet moves its page 3 to 6 pixels at 320.
- The check by hand on the preview, in Chrome and Safari with the back-forward cache on: Back after Sign out shows nothing of the chapter, also in the snapshot a phone shows during a swipe back; a drag behind the open sheet on a real iPhone and Android phone; nothing moving sideways when the sheet opens on a system that draws scrollbars.

### The checks on `2a00ccb` (code head `0147449`), run by the orchestrator

`pnpm typecheck` exit 0, `pnpm lint` exit 0, `pnpm test` 613 passed, `pnpm e2e` 135 passed in 9.0 minutes, `pnpm check` exit 0 (the shell 133.5 KB of 180 KB), and the story's spec once more alone, 21 passed.

**Moved to In QA.**
