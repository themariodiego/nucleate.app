# Design pass across Epic 2, at 51b4bce (24 November 2026)

Every screen of the epic at 320 by 568, 390 by 844 and 1280 by 800, as Alpha's lead, coordinator and a member, a new chapter's lead and a newly invited person; seven screens and the two sheets at 200%. Chromium only; not checked: forced colours, reduced motion, a screen reader.

**Verdict: one must-fix, a single sentence of story 2.7 (NA-25).** Axe (WCAG 2.2 A and AA): 423 runs, 0 violations.

## Must-fix
- **NA-25, the Rank place:** "The week's board will be here, with the XP from finished work." (`apps/web/src/text.ts:136`, `e2e/na-25.spec.ts:31`), against `docs/DESIGN.md` line 177 ("The week's ranking is "Rank" wherever a hint names it, and never "board"") and line 199. The rule was written with story 2.8; this sentence of the earlier story was not taken with it.

## Should-fix (carried)
- NA-22, NA-24, NA-19: a form's error stays after its field is corrected (Your profile, the name step, Create team, sign-in); Settings and Invitations take it away as the field changes.
- NA-21: "Cancel" on a pending invitation withdraws it at once; elsewhere Cancel means "change nothing". "Cancel invitation" would say what happens.
- NA-21: Invitations' not-loaded block is its own (full-width "Try again"); People, Teams and Settings share one.
- NA-23, NA-24: the row of photo and name has three gaps (16, 12, 8 pixels).
- NA-24, NA-22: a team's page and a person's page have no way back to their list on screen, and a name is a link in People only. Matches DESIGN.md line 171; a choice to confirm.
- NA-22, NA-23: a person's page says less than their row (no role, no teams).
- NA-19: a failed send's toast outlives the retry.
- NA-23 (already carried): the name link in People is 20 pixels high, the only target under 44 in the epic.
- People's Change sheet on a phone: axe cannot work out contrast on the sheet's lowest buttons, because it takes the fixed bottom bar as lying over them; a false alarm, but the project's helper would fail a phone test that opens this sheet.
- Every screen's title is "nucleate.app" (carried to Epic 12): WCAG 2.4.2, level A, is not met on this point until then.

## Nits
"who is in it" twice in Teams where every other sentence says "on" a team; "Everyone in Alpha" beside "Everybody in Alpha"; "go to the chapter you belong to" beside "go to your chapter"; "No answer. Check the list below." beside "No answer. Check the list."; People's and Teams' list cards have no heading; only a change to a membership asks first, and that is written nowhere; a select is 44 high and a field 52 in one form; hints that keep room for two lines; a member's first card on a team loses 16 pixels when "Ask to join" gives way; a white photo has no edge on a white card.

## What holds across the set
Titles 32 on a computer and 24 on a phone, card headings 20, cards 440 wide; one primary button per form at its foot; empty, loading and toast states of one family; a member never sees a disabled control where a lead has an action; no sideways scroll at 320 or at 200%; every control reached in reading order with a 2-pixel ring.

## Three things to show the product owner first
1. What a new chapter's lead sees in their first minute: "Welcome to Gamma", then an empty Home whose one step is "Fill in your profile"; inviting people and the settings are behind More and nothing points there.
2. People on a phone: Change, the question, the toast. Beside it: "Cancel" on a pending invitation and "Remove" in a team act at once.
3. The week's ranking has three names: the place is Rank, its sentence said "board" (the must-fix), and Settings labels it "Leaderboard". Whether "Leaderboard" stays is the product owner's word to choose.

## After the pass

Story 2.7 (NA-25) went back for the one sentence and came back the same day: "The week's ranking will be here, with the XP from finished work." (`83a3818`), with "3rd on Rank" on the components page and "place on Rank" in `docs/DESIGN.md`. A short pass, read by the orchestrator, recorded and judged again by QA (4 of 4), with no second design look, as the reviewer advised.
