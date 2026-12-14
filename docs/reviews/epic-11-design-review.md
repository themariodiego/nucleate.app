# Design Review — Epic 11 (Claude and integrations)

**Branch:** `epic/11-claude-and-integrations`  
**Rounds:** Whole-epic pass on `eaf05b0` (59 axe-core scans, 53 screenshots) + `/authorize` Consent R2 on `355388a` (25 axe-core scans) + CI-fix delta pass on `bfaead6` (31 axe-core scans verifying compact `320×568` `/authorize` fit, `Settings` Slack card, and `EventDetail` `FileLinksCard` `<section>` wrapper)  
**Verdict:** **Approved (`0` Must-fix, `115` WCAG 2.2 AA axe-core scans with `0` violations and `0` incomplete, `0` horizontal overflows)**

---

## Screens Verified (320×568, 390×844, 1440×900)
1. **Task detail (`/alpha/task/<id>`)** — Co-existence of `Submitted through Claude`, `· through Claude` in Activity, `"Work on this with Claude"` secondary pill (`target="_blank" rel="noopener noreferrer"`), and `FileLinksCard` (all 5 link kinds + Add/error + inline Edit, Google Slides on `bg-yellow-tint text-ink`) alongside existing task controls and Epic 10 Season goals.
2. **Profile (`/alpha/profile`) & Connect Claude (`/alpha/profile/claude`)** — `ClaudeCard`, `ConnectClaudeScreen` (`font-sans` + `breakable(address)` `<code>`, unified `'Not used yet.'`, `More` active marker on phone bar & desktop rail, **0.0px** skeleton-to-loaded height delta across 320/390/1440px, Disconnect `AskSheet`).
3. **OAuth Consent (`/authorize`)** — Full Epic 11 consent (`identity chapter:read tasks:write`), read-only consent (`identity chapter:read`), identity-only consent (`identity`), loading skeleton (`Waiting`, **0.0px** card `y`/height/`scrollHeight` shift across all 10 measured transitions), edge states, keyboard focus on `Allow access` / `Don’t allow`.
4. **Settings (`/alpha/settings`), Import (`/alpha/settings/import`), & Invitations (`/alpha/invitations`)** — `History`, `Import`, and `Slack updates` cards co-existing cleanly on Settings; `<Segmented>` Members/Past events tabs with arrow-key switching, `More` active marker, and `--red-ink` problem rows on Import; `"Send invitations"` above the phone bottom bar at `320×568` (`468px <= 499px`) with calm `"Import from file"` card below.
5. **Playbook detail (`/alpha/playbooks/<id>`) & Events (`/alpha/events` + `/alpha/events/<id>`)** — `FileLinksCard` on playbooks and events; imported historical past events (`42 attended` date-only in list; `42 attended · 55 signed up` in detail) co-existing cleanly with `FileLinksCard`.
6. **Reduced motion (`prefers-reduced-motion: reduce`)** — `0` running animations and `0` transform transitions across all checked Epic 11 screens; every interactive control meets `>= 44×44px` touch targets with crisp 2px focus rings.

---

## Must-fix
None.

## Should-fix (Non-blocking polish for follow-up)
- `/authorize` loading skeleton (`Waiting`) wraps `<WhatItAsks scopes={scopes} />` in `invisible` to hold 0.0px shift, leaving a ~280–340px white blank inside the card during load; rendering grey `<Bar>` lines for those rows would look more composed while keeping 0px shift.

## Nits
- `/alpha/settings/import` `<ImportWaiting>` measures 8px shorter than loaded `ImportContent` (`gap-16` vs `gap-24`).
- `/alpha/task/<id>` Activity: when `· through Claude` wraps onto line 2 at narrow widths, the middot starts the wrapped line (readable, cosmetic).
- `/authorize` 16px Lucide icons sit ~1.8px low on single-line rows (`mt-4` vs `min-h-line` centering); `docs/DESIGN.md` §5 Consent paragraph still describes pre-Epic-11 identity-only copy fitting above 320×568 fold.
