# Epic 9 Design Review (Whole-Epic Pass)

- **Branch:** `epic/9-growth` (`90767b7`)
- **Date:** 2026-12-11
- **Verdict:** approve (0 must-fix, 2 should-fix, 3 nits)

## Screens looked at
`/alpha/growth` (lead + member filled, CV bullet points sheet, focus ring; 320×568, 390×844, 1440×900), `/alpha/growth/shared/<id>` (lead filled, member refusal; 390×844, 1440×900), `/alpha/growth/goals` (empty, member filled with linked task, lead filled with shared goals; 390×844, 1440×900), `/alpha/task/<id>` (with Season goals card; 390×844, 1440×900), `/alpha/growth/one-on-ones` (empty, filled, Plan a 1:1 sheet; 390×844, 1440×900), `/alpha/growth/one-on-ones/<id>` (filled with agenda, shared notes, action items; 390×844, 1440×900), `/alpha/growth/opportunities` (empty, filled, Share an opportunity sheet; 320×568, 390×844, 1440×900), compared against `/alpha/home` and `/alpha/rank` (390×844, 1440×900).

## Must-fix
- None.

## Should-fix
- `/alpha/growth/opportunities`, filled, 1440×900 and 390×844 — The primary `Share an opportunity` pill sits directly above the black selected `All` tab without a divider, and in the 440px desktop form column `Courses` wraps onto a second row above `Saved`. Add a `--line` divider between the primary button and the filter block (or use `max-w-reading` so all 5 tabs sit on one row on desktop) (`test-results/design/epic-9/07b-opportunities-filled.desktop.png`, `07b-opportunities-filled.phone.png`).
- `/alpha/growth/one-on-ones/<id>`, filled, 1440×900 and 390×844 — In the second card, the `Shared notes` heading (`h2`) is followed by a duplicate visible `Shared notes` `<label>` directly above the textarea; use a shorter label such as `Notes` (`test-results/design/epic-9/06-one-on-one-detail.desktop.png`).

## Nits
- `/alpha/growth`, filled (lead), 320×568 — Offset wrapped `Edit`/`Hide` quiet buttons with `-ml-16` on narrow phones (`01a-growth-hub-lead.narrow.png`).
- `/alpha/growth/goals`, filled (member), 1440×900 and 390×844 — On a shared goal, `Leads can see this.` appears directly above the selected chip `Leads can see this` (`03b-goals-member.desktop.png`).
- `/alpha/growth`, filled (lead), 1440×900 and 390×844 — Consider grouping the three Growth links (`Season goals`, `1:1s`, `Opportunities`) into one compact hub card to shorten vertical scroll on phones (`01a-growth-hub-lead.desktop.png`).
