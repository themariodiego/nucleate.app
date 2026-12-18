# Review — NA-38 (Story 4.3: See my Home at a glance)

**Branch:** `story/na-38` (`a21b329..b6f3126`)  
**Date:** 2026-12-17  
**Outcome:** **Approved → In QA** (Round 2: 0 Must-fix, 0 Should-fix)

## Round 1
- **Code Review (`8c2583e`):** `Changes requested` — 1 Must-fix (`home-start-card.tsx` sticky 409 `override` shadowing fresher `snapshot` updates) + 7 Should-fixes (AC1/AC2 close-up framing, `switchAccount` 412 tab return, 429/refusal fallback feedback, triple stacked error alerts on Home failure, missing `liveEvents.events` refresh, `home-start-card.tsx` file length) + Nits.
- **Design Review (`8c2583e`):** `Approved` — 0 Must-fix, 3 Should-fixes (single error alert on Home failure, Up next empty-state vertical rhythm, `linkLook` vertical padding & `min-w-control-dense`), 2 Nits.

## Round 2 (`b6f3126`)
- **Code Review:** **Approved** — 0 Must-fix, 0 Should-fix. All 4 ACs verified against `e2e/na-38.spec.ts`; `ticket.update` replaces sticky `override` on 409; single Home error alert; 429/refusal feedback; `liveEvents.events` wired; `home-start-form.tsx` extracted; `switchAccount` 412 tab-return and AC1–AC3 close-ups verified; unused `latestRelease.summary` dropped; What's new wrapped inside `VerifiedPanel`.
- **Design Review:** **Approved** — 0 Must-fix, 0 Should-fix. Delta screenshots verified at 320×568, 390×844, and 1440×900 across API 500 error state, Up next empty state & long/short titles, zero-shift live-seeded skeleton alignment, and Dismiss/Open session pressed states.
