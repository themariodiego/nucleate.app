# Review: NA-26, story 2.8, change chapter settings

Base `ccb7718`, branch `story/na-26`, code head `80eaab3` (the ticket's hand-over at `dff917a`). About 849 lines of product code against an aim of 400: the builder did not stop at a sound half, because the server alone proves no criterion in a browser, and committed in parts. Both reviewers judged that a split would have been right as a question beforehand, and that nothing should be taken out now.

## First pass

**24 November 2026.** A code reviewer and a design reviewer who did not see the build; the code from git objects, the screens at 320, 390 and 1440 after the checks, every accent on every chapter screen.

**The orchestrator's checks on `dff917a`:** typecheck, lint, test (714), e2e (187 in 12.0 minutes) and check (the shell 144.7 KB of 180 KB), all exit 0.

### Criteria → tests (`e2e/na-26.spec.ts`)

- AC1: ok — "AC1: as a lead, I set the chapter’s name, time zone, the day the week starts and an accent": all four set, kept after a reload and read back from the server; a member refused on the screen and at both routes.
- AC2: ok — "AC2: I choose how the leaderboard works: everyone with an opt-out, opt-in, or off": the starting setting on a fresh chapter, each choice saved and read back. Nothing reads the mode yet (Epic 8), as the documents say.
- AC3: ok — "AC3: I set the XP for small, medium and large tasks": starting values, four refusals with nothing saved, a save, the server's values.
- AC4: ok — "AC4: each change is listed in a history with who made it and when": who by name, when equal to the server's time, two leads each under their own name, nothing for a no-op, a removed lead's name kept.

### Held

Rule 1: both routes behind `signedIn` and `inChapter`, only the confirmed chapter's store opened; the body is a strict object with no ids; the one write outside the store, the chapter's name in the directory, is found by the confirmed id and is safe to repeat; `/me` answers the accent to active members of that chapter only; both routes in the walk at another chapter's address. Permissions through `can(actor, 'change-settings')` in the store and on the screen; a paused or removed lead refused by the store itself; the history is leads' alone, within A22. Validation by enum and bounds, unknown keys and an empty change refused, who and when never from the request. The history written in the change's transaction, nothing for a no-op, a member id and the setting's values only, cleared by a reset; migration `0005` after `0004`. The accent reaches CSS only as `data-accent` from the enum. The three earlier tests that changed follow the new tables, routes and schema; none weakened. On screen: every criterion by touch, mouse and keyboard; letters on their tint from 5.90 to 18.38 to 1 in the five accents, no text under 4.5 and no control edge under 3; axe clean in every state and accent; targets of 44 pixels and more; a member and a coordinator see no Settings and get the page for a role.

### Must-fix

None.

### Should-fix

Code:
1. `apps/worker/src/chapter/settings.ts:39` — the history is ordered by the route's clock, taken before the store is asked; two leads' requests that cross are listed in the wrong order and "from … to" no longer chains. Order by the store's own row order; keep the time for display.
2. `e2e/na-26.spec.ts:460` — no test has a second lead's change on the server while the first lead's page is open, which is what "only what was changed is sent" is for.
3. `apps/web/src/settings/settings-form.tsx:154` — on a page that is behind, "Nothing has changed." and "Settings saved." can both be untrue; ask for the settings anew before saying nothing changed.
4. `packages/shared/src/dates.ts:17` — refusing an offset as a time zone changes story 2.4's `PUT …/me` with no test at that route, and a profile that holds an offset could then not be saved; add the refusal to `profiles.test.ts:77` and say that no such profile can exist (demo data only).
5. `apps/web/src/settings/history.tsx:35` — the reader's own zone goes to the date helper unchecked; a zone this browser does not know takes the page down. Fall back to the device's zone.
6. `apps/worker/src/api/settings.ts:52` — when the directory's step throws, the answer is 500 for a change the store kept; the page says "Not saved" of a saved change, and it heals only with a later change. Answer the store's 200 and let reading the settings settle the name.

Design:
7. Loading: the first card is a title and about 1,200 pixels of white; `docs/DESIGN.md`, section 4, asks for skeletons shaped like the content, and the paragraph this story added says the opposite.
8. The accent's hint, "Every screen of the chapter is drawn with it.", is untrue: it colours initials and one sphere of an empty state.
9. One thing with three names: "Leaderboard", "Rank", "the week's board"; under "Week starts on" the hint reads as the task board being cleared.
10. Unsaved changes are lost unsaid when the page is left, and a chosen accent pill looks applied before Save, which is far below.
11. The XP range is said only after a mistake.
12. The time zone menu: 419 places A to Z with no way to one's own; the device's zone and UTC first.
13. The More sheet for a lead at 320 by 568: Settings cut at the edge and Sign out out of view with nothing to show there is more.
14. In a forced-colours theme the chosen accent pill cannot be told from the others.
15. The components page shows neither `Choice` nor the accent pills.
16. A hundred entries make the page mostly history: the newest ten or twenty with "Show older changes".

### Nits

Code: no `bodyLimit` on the chapter's JSON routes; a chapter's name may hold control characters, and it is in the sentence a member's connector is told; the toast's action is `text-accent` and green only by standing outside the shell; the waiting history's bar takes its width from an unrelated toast's words; the pill's long class string; `docs/ENGINEERING.md:48` against a save that waits for its answer; the offset rule is in the hand-over and not in a question.

Design: two tints alike in the blue and the purple empty state; a red chapter's letters in the error colour; the history's exact times against section 7's relative ones, and the reader's zone unsaid; "Older ones are kept." does not say they cannot be read here; "History" said three times to a screen reader; fields editable while a save is under way and what is typed then discarded; after a step-down More still offers Settings until a reload; "finished" against "approved"; the form's order (name and accent, zone and week, leaderboard and XP); a 60-letter chapter name in the More sheet at 320.

### Open with the product owner

Q61 (what the history holds beside settings) and Q62 (a chapter's first time zone; the order of the three XP values; what an accent does, and whether red belongs among the choices). The fix round waits for these answers where an item depends on them: 8, 12 and the XP order.

### Decided by the orchestrator for the fix round

The product owner closed Q61 and Q62 unanswered on 24 November 2026; the orchestrator chose the recommended option of each meanwhile, written under each question: the lead's device zone offered while none is saved; small ≤ medium ≤ large; the accent a detail colour without red; the history holds settings only.

- **Taken, the story's first return (no must-fix; should-fix only):** code 1 to 6; design 7 (skeleton), 8 (the accent's hint, and red out of the choices), 9 (one word, "Rank"), 10 (the form marked as changed near Save; a chosen pill must not look saved), 11 (the XP range in the help, and the order), 12 (the device's zone and UTC first; the device's zone offered while none is saved), 13 (the More sheet at 320 by 568), 14 (forced colours), 15 (the components page), 16 (the newest twenty, "Show older changes"); and of the nits: control characters refused in a chapter's name.
- **Carried:** asking before leaving with unsaved changes; the other nits; role changes, pauses and removals in the history (Q61).

## Second pass, after the first return (24 November 2026)

Range `d34a498..e195cfa`, code head `28903e7`. The code reviewer read from git; the orchestrator ran the five checks alone on `e195cfa` (typecheck, lint, 727 tests, 198 browser tests, `pnpm check` with the shell at 146.1 KB of 180); the design reviewer then looked at 320 by 568, 390 by 844 and 1280 by 800, in forced colours and at 200%.

**Verdict: approved by both. No must-fix.**

Confirmed fixed, each with a test that is red without it: code items 1 to 6, control characters in a chapter's name, the time zone offered from the device while none is saved, the XP held in order, red out of the accents, and design items 7, 9, 10, 13, 14, 15 and 16. `e2e/na-14.spec.ts` is not weakened: its walk leaves out unchosen radio buttons, which Tab never stops at. `7b484fb` corrects a pattern that matched "Leaderboard"; it does not loosen the assertion.

### Carried, not worth a second return

- **Code, should-fix:** a page opened before another lead saved a time zone still believes none is saved, so its next save sends this device's zone and replaces the other lead's choice (`apps/web/src/settings/settings-form.tsx:81`, `change.ts:65`). The page says "Not saved yet: the time zone" above Save and the history lists the change. Right would be for the store to take an offered zone only while none is saved. One save per chapter.
- **Design, should-fix:** the line above Save grows past its two lines when four or more settings are unsaved, and Save moves by 18 to 54 pixels, against `docs/DESIGN.md` ("its room of two lines is kept"). Count beyond what two lines hold, or correct the line.
- **Nits:** format characters (zero-width, direction marks) pass in a name; the tick's raw `strokeWidth={3}` in `ui/colour-choice.tsx`; a radio group with none chosen would drop out of `na-14`'s walk; nothing parts the first two time zones from the A-to-Z list; a travelling lead's first save sets the chapter to where they are; the ring around a history entry after "Show older changes"; a screen reader hears the whole "Not saved yet" sentence at each change.
