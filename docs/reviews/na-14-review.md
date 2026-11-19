# Review of NA-14: See the Nucleate look on one page

**Verdict: send back** (first review, 19 November 2026). Three must-fix items: two in the toast, one in the test for criterion 1. Both reviewers sent it back independently.

Change set: `git diff b220c68...story/na-14`, twelve commits, about 2,000 lines in 36 files, reviewed at head `33c9d78`. The review was done by a new `code-reviewer` and a new `design-reviewer` subagent. Neither saw the build or the builder's notes. The code reviewer reads and does not run. The design reviewer looked at both screens at seventeen window sizes and measured every width from 320 to 1440. Its pictures are in the session's scratch folder, under `review-na-14-design/`, which is not in git: they exist only on the machine that took them.

The orchestrator checked two findings before acting on them. The keyboard trap was reproduced in a browser: with nothing focused when the toast appears, four presses of Tab, Shift+Tab and Escape all leave focus on Undo, and the toast is still there eight seconds later. The orb assertions were read and are as described.

## Criteria to tests

All in `e2e/na-14.spec.ts`.

| Criterion | Test | Result |
| --- | --- | --- |
| AC1 | "AC1: the components page shows buttons, cards, chips, inputs, big numbers, a toast and the orb in the Nucleate palette" (line 74) | weak. Six of the seven parts are proven, and the palette step fails on any stray colour. The orb is not proven: see must-fix 3 |
| AC2 | "AC2: the logo is black on a light background, with clear space of at least its own height" (line 244) | ok. Black is read from the picture's own pixels, and clear space is real geometry on two screens and five sizes |
| AC3 | "AC3: text is set in Roobert when the font files are present, and in Arial when they are not" (line 303) | ok. It reads the fonts that text was drawn with from the browser's developer tools, not from the stylesheet. Limits: a stand-in font, and the dev server only |
| AC4 | "AC4: every control is reached with the keyboard, and the focus ring always shows where I am" (line 417) | ok for what it walks: one Tab per control in page order, so a missing or an extra stop fails. It does not reach must-fix 1 or 2 |
| AC5 | "AC5: the page looks right at 360, 768 and 1440 pixels wide" (line 488) | ok. Overflow, cut text, wrapped labels, gutters, columns and the accessibility check at each width |

Story 1.1's four tests are untouched and not weakened. `e2e/support/evidence.ts` has additions only.

## Must-fix

1. **The toast can trap the keyboard.** `apps/web/src/ui/toast.tsx:75-82`. On the first Tab the toast remembers what had focus. When nothing had focus, that is the page's body: the usual case when the control that raised the toast has left the page, and after a click in Safari. From Undo, every Tab and Shift+Tab is then cancelled and focus stays on Undo. A focused toast never times out, so it never leaves. Escape does nothing. The only keys that work are Enter and Space, which undo. That fails WCAG 2.1.2 and `docs/ENGINEERING.md:51` ("Escape closes"). Right: Tab is never cancelled without somewhere to send it, Escape dismisses the toast, and AC4 walks Tab from Undo back to the opener and the case of an opener that is gone.
2. **The toast can take the keyboard's place with it.** `apps/web/src/ui/toast.tsx:104`. With the keyboard on Undo, switch to another window for five seconds and come back: the toast has gone, focus is on nothing, and the next Tab lands on the first control of the page. The blur a browser sends on a window switch is read as the keyboard leaving, and nothing gives focus back when a toast is removed while it holds the keyboard. The guide says a toast stays while the keyboard is on it, and criterion 4 says I always see where I am. Right: a window that loses focus is not the keyboard leaving, and a toast that leaves while it holds the keyboard gives focus back to where it came from. Picture: `toast/kb-H-real-window-switch.png`.
3. **The orb is not proven.** `e2e/na-14.spec.ts:189-196`. The assertions pass for an orb that draws nothing: visible needs only a box, the round corner comes from the base class, and the animation's length is in the stylesheet whether or not anything moves. If the three variant rules at `apps/web/src/styles.css:184-198` failed, the orb would be transparent and AC1 green. Right: each variant's colours are asserted as drawn, or a pixel is sampled, and breathing is checked on the animation that is running.

Must-fix 1 and 2 have one root: the toast listens for Tab on the whole document and keeps its own record of where the keyboard was. The same code ignores `defaultPrevented`, so with a toast up the first Tab is pulled out of any widget that uses Tab itself, and a toast replaced while Undo has focus drops focus to the body (`toast.tsx:74`, `:156`).

## Should-fix

The orchestrator's choice of what the fix pass takes and what is carried is in the ticket's comment and in `docs/STATE.md`.

### What a person sees

1. **Undo's focus ring.** The white ring sits on the pill's own edge. On a white card or the canvas three quarters of it is white on white. Right: the whole ring on black. Picture: `states/toast-undo-4-focus.png`.
2. **The toast covers the button that raised it** on the sign-in screen in every window under about 455 pixels high: the label reads "E…k" for four seconds. Right: the toast clears the control that raised it. Picture: `signin/kb-844x390-3-enter.png`.
3. **White controls barely answer a press.** Secondary button, quiet button and chip, pressed with Space or Enter: only the 1 pixel border changes, inside the focus ring. Right: the fill changes too, as it does on black controls. Picture: `sheet-rm-press.png`.
4. **A busy button still answers the pointer** with hover and pressed looks, and the page shows it only frozen. The spinner adds 24 pixels, so a button that hugs its label will jump wider when its action starts. Right: a busy button keeps still, and one live example that keeps its width. Picture: `states/loading-3-pressed.png`.
5. **The three kinds of button are never side by side** from 1024 to 1440: they need 478 pixels and the card gives 468. Picture: `sections/1440-3-buttons.png`.
6. **The single column stretches** from 481 to 1023 wide: fields up to 927 wide where the guide gives a form 440, cards up to 991 where reading is 720. Picture: `sections/1023-6-inputs.png`.
7. **The page reads as a token sheet before it reads as the product.** It opens with 22 swatches and eight lines of type. At 360 wide the first button is more than three screens down, and the orb is last. Right: the components first, the orb near the top, the tokens after, and each detail colour beside its light and dark partner. Picture: `page-360x740-full.png`.
8. **The orb reads as a glossy ball.** A crisp disc with a white highlight, nothing glowing past the rim, shown at 85 to 145 pixels. The guide asks for a soft, slowly glowing sphere. Right: a softer rim or a faint halo, and one orb at session size. Taste. Picture: `orb-1440.png`.

### Code and tests

9. `e2e/support/accessibility.ts:16`. Only violations are read. What axe cannot work out, such as contrast under a fixed element, is filed as incomplete and dropped. The caption strip is on the page during two of the runs, and "with the toast on screen" holds only if axe finishes inside four seconds, which nothing asserts.
10. `scripts/check-components-page.mjs:7`. Nothing shows this check can fail: its two marks are copied from `main.tsx`, so a renamed route would pass on a build that carries the page. Right: one control, a build with the switch on that the check must refuse.
11. `e2e/na-14.spec.ts:427`. The ring's colour is read once while it is still fading, so the test can fail by turns. Right: poll, or reduced motion.
12. `e2e/support/evidence.ts:83-87`. `beat` is a bare wait with no catch-up, which `docs/TEST_STRATEGY.md:29` forbids four lines above where it documents `beat`. A Tab step can be missing from the video and nothing fails.
13. `e2e/na-14.spec.ts:450-454`. True by construction: it selects disabled controls and asserts they are disabled.
14. `apps/web/src/ui/chip.tsx`. The only chip is a toggle. `docs/DESIGN.md:119` still asks for a "team chip", which is a label. A builder who uses `Chip` for it ships a dead button that says "not pressed".
15. `apps/web/src/styles.css:5-6` and `docs/DESIGN.md:103`. "A component cannot reach past the tokens" is not true: bracketed values such as `p-[13px]` still compile and no lint rule refuses them. No component uses one today.
16. `apps/web/vite.config.ts:25`. The switch reads the environment's name from the process only. Cloudflare's plugin also takes it from settings files. The two can disagree, as far as traced only towards "no page". `docs/ARCHITECTURE.md:211` says they agree.
17. `e2e/na-14.spec.ts:392-413`. The font is proven on the dev server only. The path that ships, a build, has no test.
18. Documents that are no longer true: `CLAUDE.md:56` and `docs/ENGINEERING.md:9` say one text catalogue, and `components-page/words.ts` is a second, for a sound reason given only in the file; `docs/PLAN.md:117` still puts the backdrop and the empty state in this story; `docs/DESIGN.md:117` makes "the next Tab goes to Undo" a rule for the whole app; `docs/DESIGN.md:64-96` names `--canvas`, `--fast` and `--ease` where the real variables are `--color-canvas`, `--transition-duration-fast` and `--ease-brand`.
19. Size. About 2,000 lines against a guide of 600. Commits 2 to 9 read one topic each. Two do not: `23eba1b` is 881 lines, and `0abbc07` mixes seven changes across ten files.

## Nits

- Toast: it rises in over 250 milliseconds and is gone in one frame. A fade out would match.
- Field, focused with the pointer on it: the border is the hover grey, because hover wins. The guide says black.
- Big numbers: at 360 wide the third figure stands alone on a second row, and two of three figures are coloured where the guide gives colour to one figure of a group.
- Header, 320 to 332 wide: the logotype is 3 pixels off centre. Below the 360 the product promises.
- Type block: single words only, so line height cannot be judged. The 1.5 for long text has no token yet.
- Not on the page: a quiet button switched off, a secondary button under way, a chip that is selected and switched off (which, by the source, is drawn unselected while it says pressed).
- Field: an error under a field with no help line adds 26 pixels and pushes what is below it. For story 2.1.
- Both screens have the tab title "nucleate.app".
- `e2e/support/measure.ts:34`, `:91`, `:157`: dead guards. `e2e/na-14.spec.ts:51` repeats parsing that `asRgb` has, and "the card is the thing with a shadow" is written three times.
- `e2e/na-14.spec.ts:19`: three minutes for every test, in the fast run too.
- `e2e/support/fresh-clone.ts:47-50`: a second `startApp` without `stopApp` orphans the first server.
- `apps/web/src/ui/logo.tsx:4`: "the only import" is a comment. Nothing fails on a second one.
- `apps/web/src/ui/card.tsx:4`: "the look is not changed" is a promise `className` cannot keep.
- `apps/web/src/styles.css:138`: 480 is written a second time beside its token. Line 181: the orb's grain is a `data:` picture, a second reason for the content security policy item carried to story 1.5.
- `scripts/check-components-page.mjs:14` matches on the absolute path, so a checkout under a folder named `components` fails every file.
- No `DECISIONS.md` entry for the build switch (added by the orchestrator as S14).

## What holds

- **What ships.** A build names the environment in one function, called once. It fails closed for a missing, empty or misspelt name, with eight unit cases. A build on the machine has no page code, no `/components` and none of the page's words.
- **The font.** Nothing of Roobert is in the repository, and a build without the file asks for nothing. The stand-in is an openly licensed font, a development dependency, copied under Roobert's file name only inside a clone that is thrown away.
- **The house rules.** No raw colour or bracketed size in any component. Sample text is invented. Three new dependencies, each pinned, each in the right list.
- **The numbers.** Every contrast pair passes: text from 5.0 to 1 up, control edges 3.2 and 3.3 to 1, the focus ring 20 to 1. All 19 controls are at least 44 pixels high. Every measured gap is on the spacing scale. No sideways overflow and no broken word at any of 1,121 widths.
- **The sign-in screen.** The logo and the card still arrive in the same frame in 54 recorded loads. The uneven band under the button is gone.
- **Carried from story 1.1.** All taken: sizes as tokens, hover states, the accessibility check on the sign-in screen, one `Logo` component with one inlined import.
- **Isolation, permissions, secrets.** No route, store or permission changed. No secrets, no real names, no skipped or deleted tests.
