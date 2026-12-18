# Design Review — Epic 4 Completion (Home at a glance & Find anything)

**Branch:** `epic/4-home-feed-and-notifications` (`HEAD` `88b38a8`, integrating `NA-38` *4.3 See my Home at a glance* and `NA-40` *4.5 Find anything*)
**Date:** 2026-12-17
**Verdict:** **APPROVED** (`0` Must-fix, `1` Should-fix, `2` Nits — `0` WCAG 2.2 AA axe-core violations across all checked states, `0` horizontal overflows, `0px` cold-load Home layout shift across 320 / 390 / 1440px, and zero NA-38 / NA-40 merge conflicts)

---

## Screens & States Reviewed

Verified across `320×568` (narrow phone), `390×844` (phone), and `1440×900` (desktop):

1. **Home (`/<chapter>/home`)** — `alpha.lead`, `alpha.member1`, `beta.lead`, `beta.coordinator`: populated (`What’s new` + `Dismiss`, `What are you working on?`, `My week`, `Up next`, `Your first steps`, `Notifications`, `Feed`, `<nav aria-label="Chapter tools">` + `NotificationBell`), rich held-task & multi-row `Working now` state, active session state, empty state, loading & cold-load skeleton shift check, API 500 error & empty-submit validation, narrow `320×568` header with `99+` unread badge, keyboard focus, `prefers-reduced-motion: reduce`, `forced-colors: active`, and all 4 chapter accents (`green`, `blue`, `purple`, `yellow`).
2. **Search (`/<chapter>/search`)** — `alpha.lead` & `alpha.member1`: idle, populated across all 4 groups (`Tasks`, `Playbooks`, `Events`, `People`, role-scoped tags), loading skeleton, no results + `"Clear search"` focus return, API 500 error, keyboard focus, and `forced-colors: active`.
3. **Surrounding Screens & Command Palette (Cohesion Pass):** `/alpha/board`, `/alpha/notifications`, `/alpha/events`, `/alpha/people`, `/alpha/playbooks`, `/alpha/focus`, and `Ctrl+K` Command Palette filtered to `Search`.

---

## Cohesion, Layout, Contrast, Copy & Accessibility Summary

- **Cohesion:** Home and Search read as one calm, light Scandinavian product alongside Epics 1–12 with zero post-merge visual regressions.
- **Tokens & Contrast:** Single font stack (`Roobert`), zero raw hex values or bracket utilities, `0` axe-core WCAG 2.2 AA violations across all audited Home and Search states, verified `--color-accent-ink` across all 4 chapter accents (including `#000000` on yellow).
- **Header Landmarks & 320px Fit:** `<nav aria-label="Chapter tools">` sits cleanly beside `<header>` (`role="banner"`), preserving the single-link banner contract while keeping 31px clearance at `320×568` (`scrollWidth === 320`, `0` overflow) even with `99+` unread notifications.
- **Zero-Shift Loading & Focus:** Cold-load Home skeleton (`home-waiting.tsx`) matched loaded cards with **`0px` `dy` and `0px` `dh`** across `320×568`, `390×844`, and `1440×900`. All tap targets `>= 44×44px`; keyboard `Dismiss` hands focus to `input[name="working"]`, `Clear search` returns focus to `input[role="searchbox"]`; `prefers-reduced-motion: reduce` zeros transitions.

---

## Findings

### Must-fix (`0`)
None.

### Should-fix (`1`, non-blocking)
- **`apps/web/src/home/home-start-form.tsx:79` (Home active session, `forced-colors: active`):** The primary-styled `"Open session"` `<Link>` sets `bg-ink px-24 text-body text-surface` without `border border-transparent`, so in Windows High Contrast its background fill is stripped without a fallback pill outline. Follow-up polish: add `border border-transparent` to match `"Start session"` and `"Dismiss"`.

### Nits (`2`, non-blocking)
- **`apps/web/src/shell/chapter-shell.tsx:674, 684`:** Header `Chapter tools` links omit `active:` press feedback (matching pre-existing `Feedback`, `PlaceLink`, and `BellLink` controls).
- **`apps/web/src/text/home.ts:18`:** `failed: 'Your home summary could not be loaded.'` lowercases `home` vs capitalized place name `Home`.
