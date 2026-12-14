# Review: NA-75 (Story 12.1: Install the app)

- **Branch:** `story/na-75`
- **Reviewed Commit:** `f5e5202` (rebased cleanly onto `epic/12-install-release-and-trust` as `c9e8ba4`)
- **Code Review Verdict:** Approved (`0` must-fix, `0` should-fix; 1 minor nit noted)
- **Design Review Verdict:** Approved (`0` must-fix, `0` should-fix, `0` nits; 16/16 WCAG 2.2 AA axe-core scans clean)

## Scope
- `apps/web/public/manifest.webmanifest`, monochrome PNG icons (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon-180.png`), `apps/web/public/sw.js`
- `apps/web/src/pwa/{boot,install,last-place}.ts`, `apps/web/src/profile/install-card.tsx`, `apps/web/src/text/pwa.ts`
- `apps/web/src/shell/chapter-shell.tsx`, `apps/web/src/app.tsx`, `apps/web/vite.config.ts`, `packages/shared/src/headers.ts`
- `scripts/lib/app-icon.mjs` + tests, `e2e/na-75.spec.ts`, `docs/ARCHITECTURE.md`, `docs/handoff/questions.md` (`Q147`)

## Review Summary
- **Round 1:** Code review flagged `useEffect` placement in `ChapterShell`, same-chapter cross-user verification via `api.me(saved.chapter, saved.memberId)`, install prompt focus lifecycle (`<KeyboardPlace elseTo={title}>` + keeping button mounted while awaiting `ev.prompt()`/`userChoice`), and AC2 caption length. Design review flagged prompt focus drop, `#F9FAFC` manifest `background_color`, `Other devices` button styling when sole control, and `leading-reading` on platform steps.
- **Round 2 (`f5e5202`):** All Code R1 + Design R1 items resolved cleanly. Shell bundle `174.5 KB / 180 KB`, 0 DB migrations, 0 extra `<script>` tags in `index.html`, 55/55 unit tests passed, 16/16 WCAG 2.2 AA axe scans passed across `320×568`, `390×844`, and `1440×900`.
