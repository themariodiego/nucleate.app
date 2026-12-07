# Epic 7 · Focus sessions · Design review across the epic

**Approved as a set, with no must-fix.** At `68f46fa` on `epic/7-focus-sessions`, a fresh design reviewer walked the whole journey as demo members of Alpha, with four others in browsers of their own, at 320×568, 390×844 and 1440×900, with spot checks at 1280×800, 1024×768 and 740×360. The epic looks and reads like the same product as Home, the board, the feed, events and the profile.

**Accessibility.** axe with the WCAG 2.2 A and AA rules: 77 scans, 0 violations and 0 that axe could not work out. That is 23 states of the epic's 6 screens at each of the three sizes, and 8 more (a long label, "No time", the refused start, the session and Focus under the yellow and purple accents, My week at 1024). Not scanned: the skeletons, forced colours, the person page and Rank.

**What held across the journey.**

- The live list: Start session, the "My week" link and the "Working now" heading stood at the same pixel before and after three members joined, at all three sizes; a pause removed a row and a resume brought it back with no reload.
- Refresh and a second tab: a reload kept state and time; a second tab on Focus went to the session; a stale tab that pressed Resume was shown the session as it stands, with no error.
- Keyboard: the order is rail, More, bell, field, task, lengths, Start session, "My week". The session's label takes the keyboard on arrival, End when time runs out, the field at the record step, the Focus heading after End session. Every ring is visible.
- Reduced motion: no animation runs on the session screen.
- Navigation: Focus is marked on Focus and My week, Home on a shared session's page, More on the profile; the session screen has none.
- Brand: token colours only on the session screen, one weight, four sizes.

## Should-fix

None breaks a screen. They are about one name and one way of telling time across the four stories.

1. NA-54, NA-52 — a duration is told two ways, sometimes side by side: "of 2 hours. 2 h to your goal."; the length pill says "90 minutes", that session's page "1 hour 30 minutes on …", and My week "1 h 30 min". Right is one rule a reader can see: words in sentences and menus, the short form in figures and table cells.
2. NA-54 — "My week" is the only first-person name in the app, beside "Your profile", "Your proposals" and its own "Your week could not be loaded.". Right is "Your week".
3. NA-52 — the feed's row for a shared session shows only its line; the length and what it was on are one press away, where `docs/DESIGN.md`, section 4, says session items show their length as a small stat. The row or the guide should change.
4. NA-51 — Focus as it opens at 320×568: Start session stands under the bar, and below the window when a task is held. At 390×844 it is in view.
5. NA-51 — nothing outside the session screen says a session is running: after the browser's Back, Home and the Focus item look as always while the session counts on towards its four-hour stop.
6. NA-54, demo data — the seeded feed says "Alma Example shared a session “Outline the welcome talk”", and her week shows 0 min and the empty state for last week. The product owner will see this on the preview. Right is a seeded session behind that entry.
7. NA-54 — Home still says "Your tasks and your week will be here.", while the week now exists and is reached only from Focus (Q108).

Nits: "Your focus session could not be loaded." where no session exists yet, the only place the app says "focus session"; the second card's skeleton on My week has the empty state's shape; the same audience is "The members of Alpha" on the profile and "Your chapter" on Focus; on the four-hour card the line and "Share to the feed" stand enabled before a time is chosen, where the guide says they are asked after; the room kept for an error leaves a gap of about 60 pixels under two fields on phones. Not this epic's, seen on the way: every tab's title is "nucleate.app"; the bell's count sits under the bell on phones; Enter on Focus in the rail leaves the keyboard in the rail.

For the record: a member's person page shows nothing of their sessions, Rank is still its placeholder, and a session adds no XP until story 8.1.
