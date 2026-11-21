# Review of the logotype from the brand's vector files

A small change that is not a story, on `chore/logo-vector`, between story 1.6 and the gate of Epic 1. The product owner uploaded the brand's symbol and logotype as vector files on 21 November 2026.

## Verdict: approve, after one correction

**21 November 2026.** Change set: `git diff 8d20cc7..7d2a8ce`, 20 files, about 840 lines added, of which about 560 are the reader of brand files and its tests. Two new subagents who did not see the builder's notes reviewed it at `d9ac280`. The design reviewer approved with no must-fix. The code reviewer returned it for one must-fix; the builder took it and the small items in `d9ac280..7d2a8ce`, which the orchestrator read and ran. The orchestrator ran on `7d2a8ce`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (489 tests), `pnpm check` and `pnpm e2e` (66 of 66), all passing, and ran thirteen hostile files through the reader before and after the correction.

### What the change holds

1. Every place draws the logotype from `brand/nucleate/Nucleate-Logotype-RGB-Positive.svg` or `-Negative.svg`: the app's shared `Logo`, the films' title cards, the gallery. No code names a PNG any more. Held by `e2e/na-14.spec.ts` (AC2), `e2e/na-15.spec.ts` (the title card), `scripts/lib/gallery.test.mjs` and `e2e/na-17.spec.ts`.
2. The file reaches a page only as an image, in which nothing can run or load. No policy or header changed. The gallery answers `logo.svg` with `default-src 'none'` and `nosniff`.
3. The reader, `scripts/lib/brand-drawing.mjs`, is an allow-list: what today's four brand files hold, and nothing else. The icon's files come out of their script unchanged.
4. No test weakened, skipped or deleted.
5. The documents say what the code does; the number typeface is called Automa, as in the Branding Wiki (question Q40, settled).

### Must-fix, taken

1. **A brand file the reader refuses could still reach the preview.** The app imported the file unread, and the preview is built and deployed on a push to an epic branch without a test being run: only `main` has a ruleset. It could misdraw, never run or load. Now `apps/web/vite.config.ts` reads the logotype through the reader before anything is built: with a `<script>` in the file, `pnpm build:preview` stops with "Nucleate-Logotype-RGB-Positive.svg holds an element, `<script>`" and leaves nothing to deploy. Held by a test in `e2e/na-14.spec.ts` that builds three times in a clone that is thrown away.

### Should-fix, taken

- A comment in a brand file may hold only plain ASCII without `<`, `>`, `&` or `--`: a comment holding markup or a control character passed before (run by the orchestrator: refused now).
- A size is more than 0 and at most 10000 a side.
- A test for each refusal that had none; words of their own for a refused comment and an entity.
- A film's title card takes the white file itself, so a card with the black logotype fails.
- The gallery's store is held to refusing `logo.png`.

### The design review

- **The brand's file, unaltered:** in 69 pictures of the app, 72 of the gallery and 6 title cards the logotype's box is pixel for pixel what the browser draws for the brand's file alone. Not stretched (870 to 122), pure black or pure white, nothing clipped, sharp at 1x, 2x and 3x.
- **In place:** 228 by 32 on every screen, centred, 48 above the card, nothing within its own height on any side.
- **What moved:** the logotype's own box only (228.2 wide where the PNG was 230.3; the letters 31.5 high where they were 32, because the file carries one unit of its own space). No other element moved on any single-card screen, gallery page or title card. Question Q41 is settled: the file's own box is the measure.
- **Drawn at once:** in 68 loads of the built app with an empty cache, fast and throttled, no frame shows a card without its logo.

### Carried, none from this change

- With forced colours and a dark scheme the canvas turns black and the black logotype cannot be seen. It was so before.
- `/authorize` signed out: the waiting card is the tall consent's skeleton, so the logo drops 153 pixels when the short "Sign in" card arrives. It was so before.
- The components page at 320 wide: the Logo's block is 4 pixels wider than the column.
- The old `logo.png` stays in the gallery's bucket, named by no page. Published films keep a title card from the PNG until their story is recorded again.
- Recording `e2e/na-14.spec.ts`: one test failed once on the recorder's own guard ("pictures smaller than the window they show") and passed twice alone. Expect it at the gate.

### Not checked

Any browser but Chromium (the white file is white only through its `<style>`, and only the test's own Chromium ever draws it), a real phone, a real screen reader, and the publish itself.
