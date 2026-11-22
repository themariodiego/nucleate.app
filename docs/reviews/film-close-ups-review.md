# Review: films move in on what a step is about (answer A19)

Not a story: a change the product owner asked for in answer A19 (`docs/handoff/questions.md`), on `chore/film-close-ups`, base `036ffe7`. Reviewed by reviewers who did not see the build. There are no `AC<n>` criteria, so the map below lists what answer A19 asks for and what the change's own documents promise (`docs/TEST_STRATEGY.md`, `DECISIONS.md` S25).

## First review, head `574aebc`

**Verdict: sent back.** Six must-fix from the code review. The five checks were green on this head (typecheck, lint, 548 unit tests, 75 end-to-end tests in 4.6 minutes, `pnpm check` with the shell at 96.9 KB of 180 KB), so every must-fix is a promise without a real test, a behaviour at an edge, or a sentence that is not true.

### What is promised → its test (all in `e2e/na-15.spec.ts`)

| Promise | Test | |
| --- | --- | --- |
| A film moves in on what a step is about | "A recording shows the whole screen and then moves in on what a step names…" (:852), read back from the video | ok |
| Its words can be read on a phone | the 17 pixel button (:918) | ok for that button; 13 pixel type and close-ups from further away are not held |
| A film that names nothing is cut exactly as before | none asserts it; true by reading (`film.ts:364`) | ok by reading |
| `closeUp` hands the locator back, does nothing in a fast run | :861 | ok |
| One more second on the whole screen first | :879, :888, :895 | weak: a shorter stay can pass |
| Moves in over 0.4 seconds | :911 | weak: six frames over both moves together |
| Rests for the step's time once close | :913 | ok |
| The next step starts on the whole screen | :895 | ok |
| No closer than 8 to 3, 16 pixels of room, the frame's proportions, whole pixels, further away for a large thing, the whole frame when nothing less holds it | the table (:779) and :902 | ok |
| Never under the caption | the table | weak, and wrong at the edge (must-fix 1) |
| Several things that stand together | the table's only pair is far apart (:796) | weak |
| A thing scrolled out, hidden or gone is left out | numbers only (:797) | weak, and "hidden" is not true (must-fix 2) |
| The place is measured once; the film does not follow | none | missing, and not what the code does (must-fix 5) |
| A phone-sized window | one row of numbers (:799) | weak (must-fix 6) |
| Captions and title card never scaled | :924 | ok |
| The logotype rule in a close-up | `logotypeInCloseUp` (:840, :937) | ok |
| A small picture among a film's own is left out | :961, at a seam | ok |
| A film that gets only small pictures fails and says so | :970, without a rest | weak (must-fix 3) |

### Must-fix

1. `e2e/support/film.ts:99` — a named thing near the caption's edge of the frame is cut by the caption in its close-up. `closeUpOn(frame, [{left:8,top:8,right:108,bottom:28}], {top:0,bottom:72})` is held at the frame's top and gives `{0,0,480,270}`; the thing lands on rows 21 to 75 of the video under a strip of 0 to 72. It holds for anything whose top is above row 27 under one line of caption (45 under two, 63 under three), and the same along the bottom. The documents say "never under the caption". Right: that rest fails with advice, as the logotype rule does (lay the caption along the other edge), or the film backs off until the thing is clear; and the table gets the row.
2. `e2e/support/evidence.ts:59` — `boxesOf` takes the box of every match, so a thing with `visibility:hidden` or `opacity:0`, or scrolled out of an inner scroller, keeps its box and the film moves in on an empty place. `docs/TEST_STRATEGY.md:56` says a hidden thing is left out. Right: leave out what is not visible, and one test on a real page with a hidden, a gone and a scrolled-out thing.
3. `e2e/support/film.ts:251` with `evidence.ts:147` and `:306` — the recorder's guard no longer says what it was written to say in a real recording. Small pictures are dropped before they count, so a test with steps fails first on "The video shows the page as it is now", and a test with no step never reaches the guard's sentence. Right: the rest gives the guard's reason when the film has no picture of the right size, with a test that goes through a rest.
4. `e2e/na-15.spec.ts:879, :888, :911` — the two times the documents state (one second, 0.4 seconds) have no test that fails when they change.
5. `docs/TEST_STRATEGY.md:56` — "measured once, when the rest begins… does not follow a thing that moves" is not what `evidence.ts:148` does: the place is measured at every pass and every rest, and the film moves to the new place after a second. Say what happens, and test it.
6. `docs/TEST_STRATEGY.md:57` and `film.ts:50` — no film of a window that does not fill the frame is read back, so the phone-sized promise rests on arithmetic alone.

### Should-fix (code review)

- `na-15.spec.ts:891, :909` — a margin that depends on the machine's speed: `whole` and `far` are read 1.0 to 1.25 seconds after the first caption, which is said before the page is asked for. Read them at the end of the first step, as `close` is.
- `na-15.spec.ts:903, :912` — one row or one frame from red (a ratio held to ±0.05 on a button 52 rows high; 6 frames expected where the arithmetic gives about 8).
- `evidence.ts:111` — in a close-up the logotype message's two remedies may not apply. It should say the film was close and offer naming something else or a caption along the bottom.
- `film.ts:55` — a logotype cut by the close-up's own edge is clamped away and nothing checks it. Nobody decided this case (see the question the orchestrator records).
- `film.ts:94` — no floor of usefulness: a thing 1216 wide gets a 5% close-up after 1.4 seconds of extra film, and a named thing out of the window or too large gets none, silently. A note on the test would tell the builder.
- `film.ts:65` and `TEST_STRATEGY.md:53` — the app also sets type in 13 pixels (`--text-caption`): 10.6 on the phone at the closest, under the floor of 12 the same sentence cites. Say so, or go closer.
- `evidence.ts:42, :257` — what was named is cleared only when a step starts: a `caption`, `hold` or `show` after a step keeps that step's close-up; a second rest within a step waits on the earlier close-up; a shift of two pixels costs another 1.4 seconds; right after a close-up step 0.4 of the "one more second" is the move out.
- `evidence.ts:178` — the second, the move and the two measurings come out of the test's own time until the rest ends; the comment above it is 1.4 seconds short of true.
- `film.ts:326` — when good pictures came first and only small ones after, nothing names the small ones. Put the count of those left out into the message.
- `film.ts:115` — `zoompan` runs over every frame of a film with one close-up. Not measured: what it adds to the cut of a long film, against the five minutes the cut has.
- `docs/TEST_STRATEGY.md:41` — "Nothing in a spec is written for it" no longer holds beside line 25.
- Size: 491 added, 48 removed. Over the aim of 400, under the cap of 600, and it reads as two changes in one commit: the recorder leaving out small pictures (about 75 lines, the item carried in `docs/STATE.md`) and the close-ups. `film.ts` now holds geometry, the filter and the `Film` class in 448 lines; the geometry wants a module of its own.

### Nits

- `TEST_STRATEGY.md:53` — "the floor the next paragraph holds captions to": it is the paragraph before.
- `TEST_STRATEGY.md:63` — "Two things follow" now introduces four; `:47`, "about six minutes", predates two more tests with inner runs.
- `TEST_STRATEGY.md:59` — "the button is first where it was": the test compares its width only.
- `film.ts:174` — `look` is public and assignable; `lookAt` is the one way to set it.
- `evidence.ts:148` — an array destructured around an `await`.
- `evidence.ts:257` — a step inside a step clears the outer step's names.
- `evidence.ts:62` — a thing inside an iframe would be placed wrongly.
- `na-15.spec.ts:779` — a table over a pure function, in a browser spec of 995 lines.
- Commit `4d2e468` is named for the documents and also rewrites the table test.

### Design review of the films

A reviewer who did not see the build recorded nine films of real screens (the sign-in screen, the home screen, the components page, a phone-sized window, and the change's own two) and read them from frames cut every half second, at full size and at 390 wide. Measured, ascender to descender: on the whole screen the type of 15 pixels is 3 high on the phone and the type of 17 is 4; in the closest close-up they are 11 and 12.5, and the heading of 32 is 24. The move reads as a move, ten frames with eased ends, with no jump and no flicker; the caption's letters are 41 pixels in the frame on the whole screen and in the close-up alike. The frames stayed on the machine and are not in git.

**Must-fix (design)**

7. A passing recording rests three seconds on a logotype cut by the frame's top edge (the home screen and the sign-in screen, the heading named, the caption along the bottom: the lower 23 of the logotype's 32 rows are in the picture). `expectNoCaptionCutsTheLogotype` holds a logotype against the caption only, after it was clipped to the frame, so the frame's own edge is never asked about. `docs/DESIGN.md`, section 2: clear space of the logotype's height on every side, and never redrawn; by the reasoning of question Q43 a logotype shown in part is a logotype drawn wrong.
8. The film moves in and the named words still cannot be read at 390 wide. Only what fits about 448 by 211 pixels of the window under a one-line caption gets the closest close-up; anything larger gets one from further away and nothing says so: the logotype with the button, 1.48 times, type of 15 at 6 on the phone; a card of inputs, 1.33 times, 4.6; the whole sign-in form, 2 times, 8, under the floor of 12 that `docs/TEST_STRATEGY.md` sets. Each costs the 1.4 seconds and the recording passes.
9. The same as must-fix 1, seen: three named buttons 32 pixels under the top of the window, under a caption of two lines, lie half under the caption for the 5.5 seconds of the close-up, and the recording passes.

**Should-fix (design)**

- A whole logotype in a close-up has the caption closer to it than its own height (13 pixels from a logotype 85 high on the components page; 25 from 84 in the phone-sized window).
- The enlarged picture is soft at full size, with JPEG shadows beside the letters under a sharp caption: a 1280 window is enlarged 2.67 times from the browser's picture. At 390 wide it does not hinder reading. Right would be a film cut from larger pictures of the window.
- Two steps in a row that name neighbouring things: the film pulls out to the whole screen, waits and moves back in to a picture a few pixels from the one it left. Over five or six such steps the film pumps (7 of 23.5 seconds were whole-screen seconds and moves).
- The time close is counted from the caption's letters, not from the words the step named: a sentence of 53 letters gets 2.0 seconds under a caption of 16 letters, where the project's own 60 milliseconds a letter gives it 3.2.
- A named toast fades 2.3 seconds into the close-up under a long caption, and the film stays close on empty canvas for two seconds.
- `await closeUp(button).click()`, the documents' own example, sends the film to the pressed button while what the press led to is out of the picture.
- A step that named something and got no close-up passes silently.

**Nits (design)**

- During the 0.4 seconds of a move the logotype passes under the caption for one to three frames.
- In a close-up a line of the app's text that was not named is sliced by the caption's edge or the frame's edge.
- A toast named alone stands 43 pixels from the frame's bottom, where a phone's player lays its controls; it is whole and reads.

### Decisions the orchestrator made for the second round, without asking

They are question Q46 in `docs/handoff/questions.md`, and the product owner can change any of them.

1. **One distance.** A close-up is the closest one (8 to 3, and for a narrower window as the change already has it) or there is none. A close-up from further away costs the viewer time and gives no words they can read: at 2 to 1 the body type is 8 high on the phone. When everything a step named, with its room and clear of the caption, does not fit the closest close-up, the film stays on the whole screen, takes no extra time, and the run says which step, so that the builder names less or makes two steps. QA fails a criterion whose proving words are only ever seen on the whole screen.
2. **Under the caption is a failure.** When what a step named fits the closest close-up but no place of it keeps the named thing clear of the caption, because it stands at the frame's edge on the caption's side, the recording stops at that rest with advice, as it does for the logotype: fewer words, the caption along the other edge, or another thing named. On the whole screen that thing was under the caption already, so the film could not show what the step is about. The advice must name remedies that work for a step's own caption.
3. **The logotype in a close-up is whole or not there.** A close-up shows a logotype with its own height clear to the caption and to the frame's edges, or does not show it at all. The close-up is moved, within what keeps everything named in it and clear of the caption, to leave the logotype out, or to hold it whole where the step named it. Where no place does, the film stays on the whole screen and the run says so; that is not a failure, because nothing wrong is shown. The few frames of a move in which a logotype passes the caption or the edge are accepted and said in the documents.
4. **Not split.** The change will pass the cap of 600 lines with its second round. It is two changes in one commit (the recorder leaving out small pictures, and the close-ups), which a reviewer can no longer read apart, and taking them apart now would cost a second review of both. It stays one, and is recorded as a lesson.
5. **Carried, not in this round:** the softness at full size (larger pictures from the browser); the film staying close between neighbouring steps; the time close counted from the named words; the geometry in a module of its own; the cost of `zoompan` over a long film, for which the builder gives one measured number.

### To do for the builder, second round

Must: 1 to 9 above (1 and 9 are one), by decisions 1 to 3.
With them, because they are the same lines or keep a test from failing by chance: the two margins that depend on the machine's speed and the two that are one row or one frame from red; what a step named ends with its step (a `caption`, `hold` or `show` after it is on the whole screen), and a step inside a step; the 1.4 seconds added to the test's time before the rest, not after; the count of pictures left out in the guard's message; the type of 13 pixels said in the documents; the documents' example and guidance name what proves the step, usually what a press leads to, and say what to do for a toast; the sentences of `docs/TEST_STRATEGY.md` the review names as no longer true (:41, :47, :53, :59, :63).
For each behaviour that is new or changed in this round: break it, name the test that fails, put it back.
