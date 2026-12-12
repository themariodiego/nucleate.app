# Epic 10 (`Leading the chapter`) Whole-Epic Design Review

- **Branch:** `epic/10-leading-the-chapter` (`161a7db`)
- **Date:** 2026-12-12
- **Verdict:** **Approved** (**0 Must-fix**, **2 Should-fix**, **2 Nits**)

## Screens Inspected (320×568, 390×844, 1440×900)
- Quiet footer `Feedback` link across `/alpha/home`, `/alpha/board`, `/alpha/notifications`, `/alpha/health`, `/alpha/partners`, `/alpha/partners/<id>`, `/alpha/feedback`.
- `MoreSheet` as lead (`alpha.lead`, 2-column `short:` at 320×568 holding both `Chapter health` and `Partners`, zero scroll, 469px height, all targets ≥44px) and as member (`alpha.member1`, both omitted).
- `/alpha/feedback` as member (`alpha.member3` — validation error, past feedback + lead reply, focus ring) and as lead (`alpha.lead` — empty `Inbox`, filled `Inbox`, inline `Update status` form, `My feedback` tab).
- `/alpha/health` as lead (`alpha.lead` — metrics, how-counted copy, `Export CSV` + toast, zero rankings/focus time) and as member (`alpha.member1` — `This page is for leads`).
- `/alpha/partners` as lead (`alpha.lead` — empty, filled with overdue first, renewal-soon indicator, stale-contact badge, stage filter, `Add organisation` & `Import spreadsheet` sheets) and as member (`alpha.member1` — `Partners is for the partnerships team`).
- `/alpha/partners/<id>` Committed partner detail (`Stage`/`Owner`, `What we are asking for`, `Next step`, `Commitment`, `Contact log`, `Contacts` with provenance, stale warning & `Delete` sheet).
- `/alpha/home` & `/alpha/notifications` (`alpha.member3` — NA-65 feedback status notification + NA-68 partner overdue/renewal notifications alongside onboarding/feed, click-through verified).

## Cross-Cutting Checks
- **WCAG 2.0/2.1/2.2 A/AA (`axe-core`):** 0 violations across all screens and viewports.
- **Horizontal overflow:** 0 across 320×568, 390×844, 1440×900.
- **Keyboard focus & reduced motion:** 0 missing focus rings on Tab traversal; 0 running animations/transitions under `prefers-reduced-motion: reduce`; 0 raw hex tokens or forbidden text colours.

## Non-Blocking Notes (for later polish)
- **Should-fix:** Reserve `--red-ink` for overdue steps, 24-month retention alerts, and errors by rendering upcoming 60-day renewal reminders in `--ink` or a `Tag`; use `TextArea` (`lines={1}`) for the `Next step` field so longer descriptions wrap cleanly at 320px.
- **Nits:** Omit the self-referential footer `Feedback` link on `/alpha/feedback` itself; consider a `<Choice>` stage filter on narrow phones so the first partner sits higher above the fold.

## Post-Gate Delta Verification (`5c73693`)
- **Verdict:** **Approved** (**0 Must-fix**, **1 Should-fix**, **2 Nits**)
- Verified `Feedback` moved from footer to the top utility bar before `<main>` (outside `<header>` so `banner` holds logo + bell only) across `/alpha/home`, `/alpha/board`, `/alpha/partners`, and `/alpha/feedback` at 320×568, 390×844, and 1440×900 (0 unread, 1 unread, keyboard-focused).
- Zero overlap (130–274px gap between `Feedback` and `NotificationBell`), exact 32px clear space around `<Logo />`, 113.9×44px target, crisp 2px focus ring, 0 horizontal overflow, 0 axe-core WCAG 2.2 AA violations, and left-to-right Tab order (`Feedback` → `Notifications` → `<main>`).

