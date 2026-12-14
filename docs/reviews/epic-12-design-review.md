# Design Review — Epic 12 (Install, release and trust)

**Branch:** `epic/12-install-release-and-trust`  
**Rounds:** Per-story fresh-eyes design reviews across all 10 stories (`docs/reviews/na-75-review.md` through `docs/reviews/na-84-review.md`) + whole-epic gate design pass on `6c5c833` across `320×568`, `390×844`, and `1440×900` (all 4 accents + `prefers-reduced-motion: reduce`), plus delta verification of CI fixes (`6a61da7` `<Centred>` grid & `ClaudeCard` CLS, `80025e9` 320px `PaletteList` wrapping, `38e05e4` `Sheet` Escape handling).  
**Verdict:** **Approved (`0` Must-fix, `0` Should-fix, `2` Nits, `52/52` gate WCAG 2.2 AA axe-core scans + `56/56` route `NA-80` sweep with `0` violations and `0` incomplete)**

---

## Screens & Flows Verified (320×568, 390×844, 1440×900)
1. **Install app & standalone resume (`NA-75`):** Calm `Install app` card inside `/<chapter>/profile` (native install button when supported + concise Windows, Mac, Android, iPhone steps; zero nagging banners; `More` sheet stays compact with no scroll at `320×568`).
2. **Offline reading & weak-connection queue (`NA-76`):** Calm offline banner, visited task and playbook reading offline, queued task moves and comments with optimistic rollback and plain-English refusal wording (`"This change could not be saved."`).
3. **Controlled updates & What's new (`NA-77`):** Non-disruptive update prompt that preserves unsaved drafts across reload, plain-English `/<chapter>/whats-new` release list, default-OFF `Release notes by email` opt-in on `/<chapter>/profile`, and lead email preview + single-send confirmation without exposing member emails.
4. **Your data & Privacy (`NA-78`):** `Your data` card on `/<chapter>/profile` (personal JSON download + typed confirmation account deletion to `Former member`), lead `Export chapter content` on `/<chapter>/settings`, and public `/privacy` page linked quietly from the `<Centred>` footer without shifting the logotype.
5. **Accessibility across all 56 user-facing screens (`NA-80`):** Skip-to-main-content link visible on first Tab with uncut 2px focus ring, WCAG 2.2 AA tinted border contrast across all four accents (`--accent`, green, blue, yellow), global `prefers-reduced-motion: reduce` support (`0` running animations), and keyboard-only workflows end-to-end.
6. **Mid-range phone speed (`NA-81`):** Lazy-loaded Home, Board, Task, Focus, Session, and Rank screens keeping initial shell at `168.1 KB` gzip (`< 180 KB`), CSS `8.6 KB` (`< 25 KB`), initial transfer `177.4 KB` (`< 210 KB`), and 4G + 4× CPU production timings `< 2s` for Home/Board/Task with `< 100ms` tap response.
7. **Command palette (`NA-83` + `80025e9`):** `Ctrl/Cmd+K` dialog with keyboard-only Arrow/Home/End/Enter/Escape navigation, scoped to places, `Start a focus session`, and published on-board tasks; `wrap-anywhere` wraps long task titles cleanly at `320×568` (`misfits: []`).
8. **Wording & pilot polish (`NA-84`):** Automated AST audit of 32 catalogue files (2,270 strings, 218 static toasts) fixed 7 copy/toast-length defects (`0` violations remaining) and kept all Epic 12 screens reading as one calm product next to Epics 1–11.

---

## Must-fix
None (`0`).

## Should-fix
None (`0`).

## Nits (Non-blocking)
- On `320×568`, very long task titles in the command palette wrap onto two lines as intended (`wrap-anywhere`), slightly taller than single-line place items (readable, zero clipping or overflow).
- `/<chapter>/profile` now holds Profile details, Claude, Install app, Release notes, and Your data cards in a single vertical column; the ordering is clear and scannable, though a future polish pass could group infrequent actions if more settings cards are added later.
