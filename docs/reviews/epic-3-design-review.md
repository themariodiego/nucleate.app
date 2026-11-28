# Design review of Epic 3: Task board

Looked at for the epic gate by a fresh design reviewer on 28 November 2026, on `epic/3-task-board` at `d87bcb9`, as one product beside Epics 1 and 2: one task walked through its whole life as the three roles, at 320, 390, 1024 and 1280, at 200% and with forced colours emulated; axe (WCAG 2.2 A and AA) on 90 runs with no violation. The orchestrator's decision on the one must-fix is under the report. Tracked in `docs/STATE.md` under "Carried from reviews" and "Needs a human".

## The reviewer's report

Verdict: approve (as an epic; nothing breaks the guide's rules)
Screens looked at: Board at 320, 390, 1024, 1280 (lead and member; team filter on; In review tab on a phone; keyboard focus on the cue); task form new/template-filled/delete-template sheet/validation errors/leave sheet/draft/suggested (lead) and suggest (member) at 390 and 1280; task page open, held (holder, lead, coordinator), mention chooser, comment added/empty error/editing, hand-in errors, in review (three roles), ask-for-changes error, sent back (holder, lead), approved toast, done (390, 320, 1280), given back, delete-comment sheet, saved-template toast, nudge question (320, 390, 1280, lead's view), snoozed, asked again, returned; Home for all three roles at 320, 390, 1280 across the walk; Settings history at 390 and 1280; /components at 390 and 1280; Epic 1/2 references (Home, People, Teams, Settings, sign-in); forced colours (7 screens, emulated); 200% zoom (6 screens, 640x400 at scale 2). 107 screenshots in the gate session's screenshots,  (numbered by step), axe results in report.json there.
Axe: 90 runs, 0 violations, 0 misfits (no element past a page edge at any width). 2 "incomplete" (colour-contrast of the sheet's Cancel button under the dimmed backdrop, 09 and 66): axe cannot read through the overlay; by eye it is black on white.

Must-fix:
- None that breaks a rule. One thing the product owner will notice on the preview, across every Epic 3 screen (demo data, stories 3.3–3.6): all five Alpha people are "A… Example", so every avatar is the same "AE" disc. "AE You hold this task. / AE Asta Example will review it." and an activity of six identical discs carry no information (screenshots 31, 58, 74). Give the demo people distinct initials, or the gate's Known gaps must say why not.

Should-fix (across stories):
- Three widths of primary button: full column width on Epic 2 screens and the task form (03, 06); form width inside a 1120 card on the Board (20); word width on the task page ("Claim task", "Send for review", "Approve": 28, 32, 46). The task page is the odd one; its action also sits left in a 720 column. Carried from na-29's gate list; decide one rule in DESIGN §4 (story 3.1/3.3).
- The accent tint now carries three meanings on one page: the finish line, the reviewer's comment, and a question with controls (53, 77: two or three green blocks stacked). Reads as "more of the same" rather than "do this next". Story 3.7's question could use the tint alone or a different device (an edge, not a fill).
- Done task keeps an empty controls block: ~60 px of nothing between "Proof" and the next line (58, 104). Story 3.5.
- Words: the "Keep as a template" hint leaves "it." alone on its last line at 1280 and 390 (34, 46, 55); the comment hint "They are told." likewise at 320 (60). Story 3.8/3.6.
- "Snooze for a day" as a quiet button on the tint reads as centred text, not a control, at 320/390 (75, 76). Story 3.7 (known from its review; still so).
- Forced colours: this Chromium honours the media query in computed styles (tag outline 1 px black, selected tab underlined, tinted box outline 1 px) but does not repaint, so the screenshots 79, 94–100 look normal. Not judged by eye; a person must look once (carried from na-32, na-35).

What reads well: the Board is one screen at all four widths and the segmented control at 320 is the best phone pattern in the app; the form's template group with its line, errors and leave sheet match Settings and Teams exactly; the two ask-sheets (template, comment) are word-for-word one pattern; group headings, dividers and the ControlGroup rhythm make a long task page scannable; activity rows, notification rows and feed rows share one shape; 200% zoom degrades to the phone layout with the rail scrolling and nothing cut.

Carry to Epic 4 / Known gaps:
- Home's Notifications list grows unbounded and mixes seven sentence shapes; the nudge rows stay listed after "No longer asked" (86). The bell and feed reshaping should decide what leaves.
- Feed awards carry no time; the Feed card's XP line and its one row read as two different lists.
- The native date field shows the browser locale's "mm/dd/yyyy", not the guide's "Thu 19 Nov".
- Demo days-pass shifts every date back (due dates drift from 23 Nov to 19 Nov across the walk); fine for tests, confusing on a preview if ever exposed.
- Known gap: forced colours and the dimmed sheet's contrast unverified by eye in a cloud session.

## Decided at the gate

The one must-fix is demo data, not the epic's: the five people of Alpha were named in Epic 2 (`Asta`, `Aksel`, `Alma`, `Anton`, `Agnes Example`), so their initials are all "AE"; every film since story 2.1 and the specs of two epics use these names. Changing them is a change of its own, with new films, and the product owner's to want: it stands under "Needs a human" in `docs/STATE.md` and in the gate report's "Known gaps". The should-fix items are carried: the primary button's three widths and the accent tint's three meanings to the first story that touches the task page (Epic 4 reshapes Home and the feed; the task page's rule belongs in `docs/DESIGN.md` section 4); the done task's empty block, the two widows and the quiet Snooze to the next story that touches those screens; the forced-colours look and the dimmed sheet's contrast to a person's glance.
