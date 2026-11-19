# Design guide

nucleate.app should feel calm, light and precise: the Nucleate identity, laid out with a lot of air on soft rounded cards, with slow glowing spheres as the one decorative idea. This guide is what builders follow and what the design reviewer checks against.

Three things feed it:

1. **Nucleate Brand Guidelines, version 1.0.** These are rules. Section 2 summarises them.
2. **The product owner's three reference images** in `docs/design-refs/` (kept out of git). These set the feeling: large rounded white cards on an off-white canvas, soft gradient spheres, pill buttons, very few elements per screen. Take the feeling. Do not copy the artwork, the illustrations or the layout one for one.
3. **Promethee** (a focus app the product owner uses), for how sessions, the feed and the leaderboard are structured. Not for its look, which is dark and competitive.

## 1. Principles

- **One thing per screen.** Each screen has one main action and says what it is for in one line.
- **Air.** When in doubt, add space and remove an element.
- **Black, white, grey and green carry the screen.** Blue, purple, yellow and red appear only as details. This is the brand's own hierarchy.
- **Spheres that connect.** The brand's graphics show nucleation: single spheres that join into larger shapes and light up in colour. The orb on the session screen, the soft backdrops and the empty states all come from that one idea.
- **Legible first.** The reference images use pale grey text. We keep the softness and still meet contrast. See section 8.

## 2. Brand rules (from the guidelines)

**Logotype.** Use the files in `brand/nucleate/`. Black on light backgrounds, white on dark. Clear space on every side at least the height of the logotype. Never recolour, rotate, stretch, add effects, redraw, or place it on a busy or low-contrast background. The symbol can stand alone as the app icon, favicon or avatar, but not next to the full logotype.

**Typeface.** Roobert Regular, from Displaay. It is a paid typeface: the font files go in `brand/nucleate/fonts/` only once the organisation confirms a web licence, and they are never committed to a public repository. Fallback: Arial Regular. Font stack: `"Roobert", Arial, Helvetica, sans-serif`. Build and test with the fallback so the app looks right either way.

**Line height.** The guidelines set headlines at 1.0 and body copy at 1.2.

**Colours.**

| Name | Hex | Use |
| --- | --- | --- |
| White | `#FFFFFF` | Cards, surfaces |
| Light grey | `#F9FAFC` | The canvas behind cards |
| Grey | `#E5E7EA` | Borders, dividers, quiet fills |
| Black | `#000000` | Text, primary buttons, the logotype |
| Green | `#13D6B0` | The brand accent: fills, the orb, progress, selected states |
| Blue | `#38C7E8` | Detail only |
| Purple | `#918AE1` | Detail only |
| Yellow | `#FFC162` | Detail only |
| Red | `#FC827F` | Detail only |

Complementary colours, made for graphs and tables. We also use the light ones as tints and the dark ones for text on those tints.

| | Light | Dark |
| --- | --- | --- |
| Green | `#A6FBE3` | `#045456` |
| Blue | `#AFF2FB` | `#043E66` |
| Purple | `#E3DEFF` | `#463473` |
| Yellow | `#FFEFC2` | `#EC8200` |
| Red | `#FFE4E2` | `#B20237` |

**Numbers.** The brand sets large key figures in the typeface Autonoma, in green, purple, red, yellow or blue on light or black backgrounds. If the organisation supplies Autonoma, use it for the big figures (XP, hours, place on the board). Otherwise use Roobert at a large size.

**Icons.** The brand draws icons on a 5 by 5 grid from the same idea as the symbol. Until that set is supplied, use one line-icon set (Lucide) at 1.5 pixel stroke, black or the secondary text colour. Never mix icon sets.

**Photography.** Portraits are black and white with a light grey overlay. Member photos in the app are shown in black and white for the same reason: it makes fifteen different profile pictures look like one team.

## 3. Tokens

Define these once as CSS variables and Tailwind theme values. Components use tokens only. A raw hex value in a component is a review finding.

```css
:root {
  /* colour */
  --canvas: #F9FAFC;
  --surface: #FFFFFF;
  --line: #E5E7EA;
  --line-strong: #878D9A;     /* the edge of fields only: 3.3:1 on white, 3.2:1 on the canvas */
  --ink: #000000;
  --ink-soft: #5B616E;        /* secondary text: 6.2:1 on white */
  --accent: #13D6B0;
  --accent-ink: #045456;      /* green as text or icon: 8.7:1 on white */
  --accent-tint: #A6FBE3;
  --blue: #38C7E8;   --blue-tint: #AFF2FB;   --blue-ink: #043E66;
  --purple: #918AE1; --purple-tint: #E3DEFF; --purple-ink: #463473;
  --yellow: #FFC162; --yellow-tint: #FFEFC2; --yellow-ink: #EC8200;
  --red: #FC827F;    --red-tint: #FFE4E2;    --red-ink: #B20237;

  /* shape */
  --radius-card: 32px;        /* 24px below 480px wide */
  --radius-control: 999px;    /* buttons and chips are pills */
  --radius-field: 16px;
  --shadow-card: 0 1px 2px rgba(0,0,0,.03), 0 24px 60px rgba(16,24,40,.06);

  /* space: 4, 8, 12, 16, 24, 32, 48, 64, 96 */
  /* type: 13, 15, 17, 20, 24, 32, 44, 64 */

  /* motion */
  --ease: cubic-bezier(.2,.8,.2,1);
  --fast: 150ms; --base: 250ms; --slow: 400ms;
}
```

**Type scale.** Display 64 and 44 (line height 1.0, tracking -0.02em), title 32 and 24 (1.1), body 17 and 15, caption 13. One weight, Regular, as the brand uses. Emphasis comes from size and colour, not from bold.

**Spacing.** Cards have 32 pixels of padding on desktop and 20 on a phone. Gaps between cards are 16 or 24. A page column is at most 720 pixels wide for reading and 1120 for the board.

## 4. Components

- **Button.** A pill, 52 pixels high (44 in dense rows). Primary: black with white text. Secondary: white with a grey border and black text. Quiet: text only. One primary button per screen. Pressed state scales to 0.98.
- **Card.** White, `--radius-card`, `--shadow-card`, no border. Cards never nest more than once.
- **Chip.** A white pill with a line icon and a label, for filters and tags. Selected: black with white text.
- **Stat.** A large figure with a small label under it, as in the reference ("7 days", "15 min/day"). The figure is black, or a brand colour for one highlighted number. The label is `--ink-soft`.
- **Orb.** The app's one flourish. A soft sphere built from two or three blurred radial gradients in brand colours, with fine grain, breathing slowly (6 second cycle, scale 1 to 1.04). Drawn in CSS or SVG so it stays sharp and small. Variants: green and blue for focus, purple for rank, yellow for events. Still when reduced motion is on.
- **Backdrop.** One or two very faint, large blurred spheres behind the canvas at the top of main screens. Never behind text.
- **Field.** 52 pixels high, `--radius-field`, a `--line-strong` border, black text, label always visible above. Errors in `--red-ink` with a sentence that says what to do.
- **Navigation.** Desktop: a slim rail on the left with icon and label, the symbol at the top, the person's avatar and place on the board at the bottom. Phone: a bottom bar with Home, Board, a centred Start button, Rank and More.
- **Sheet and dialog.** Rise from the bottom on a phone, centred on desktop, `--radius-card`, with the canvas dimmed 30%.
- **Toast.** A black pill at the bottom, one line, gone after four seconds, with Undo where an action can be undone.
- **Empty state.** A small still cluster of spheres, one line on what will appear here, and one button for the first step.
- **Board card.** Title, team chip, size, due date and the holder's avatar. Nothing else.
- **Feed item.** Avatar, name, what they did in one line, when, then cheer and comment. Session items show length and XP as two small stats.

Every component has default, hover, focus, pressed, disabled and loading states. Loading uses skeletons shaped like the content. Spinners are only for buttons.

## 5. Screens

- **Home.** At the top, the question "What are you working on?" in display type with a Start session button. Below: my tasks, my week as three stats, working now, and the feed.
- **Board.** Four columns on desktop, one at a time on a phone with the column names as a segmented control.
- **Task.** A reading layout: title, why it matters, what done looks like (set apart on a tinted card), then activity. The main button changes with the state: Claim, Submit, Approve.
- **Session.** A single card in the middle of an empty canvas: the orb, what I am working on, the time, Pause and End. This is the calmest screen in the app. Follow `docs/design-refs/ref-2-session-screen.jpg` closely for structure.
- **Rank.** The week's top ten as a list of rows, a quiet gap, then my row with my neighbours. The top three get a brand-colour figure. No red, no arrows down, no last place.

## 6. Motion

Things fade and rise 8 pixels as they appear (`--base`). Cards moving between columns travel, they do not jump. A cheer makes the count tick and the icon pop once. Approving a task plays one soft burst of small spheres. Nothing loops except the orb. Everything stops under reduced motion.

## 7. Writing

- Plain English. Short sentences. Sentence case everywhere, including buttons and headings.
- Say what will happen: "Claim task", "Send for review", "Ask for changes". Never "Submit" or "OK" on its own.
- Speak to the person: "You hold three tasks. Finish or give one back to claim another."
- Errors say what happened and what to do next. Never blame, never apologise twice.
- One word per thing, everywhere: task, playbook, session, cheer, lead, coordinator, member, chapter, team, XP.
- Encourage, never shame. A missed week resets a streak without comment.
- No exclamation marks, no emoji in the interface, no jargon ("leverage", "synergy", "crush it").
- Dates as "Thu 19 Nov", times in the person's own time zone, relative times up to a week ("3 h ago").
- All text lives in one catalogue file so it can be reviewed in one place and translated later.

## 8. Accessibility

WCAG 2.2 AA is the floor.

- Body text is `--ink` or `--ink-soft`. Nothing lighter carries meaning.
- The brand green, blue, yellow and red are too light for text on white (between 1.6 and 2.4 to 1). Use them as fills with black text on top (black on green is 11 to 1), or use the dark partner for text and icons.
- Every control is reachable by keyboard, with a 2 pixel black focus ring offset by 2 pixels.
- Tap targets are at least 44 by 44 pixels.
- Colour never carries meaning alone: states also have an icon or a word.
- The orb and backdrops are decoration and hidden from screen readers.

## 9. Where we knowingly differ

- **The references use a serif for headlines. We use Roobert**, because the brand has one typeface. Large Roobert at line height 1.0 gives the same quiet confidence.
- **Body line height.** The brand's 1.2 is for short copy. Long text in the app (playbooks, task descriptions) uses 1.5 so it can be read comfortably. Labels and short lines keep 1.2.
- **Pale grey text** in the references becomes `--ink-soft`, for contrast.
- **Field borders are darker than the brand grey.** The edge that shows where a field is must reach 3 to 1 against its background, and the brand grey reaches 1.2 to 1. Fields use `--line-strong`. Cards, dividers and quiet fills keep `--line`.
- **Pastel rainbow spheres** in the references become spheres in the Nucleate colours and their light tints.
- **Light theme only** in this build. A dark theme can follow; the tokens are named to allow it.

## 10. Assets

In the kit: `brand/nucleate/nucleate-logo-black.png` and `nucleate-logo-white.png`, from the organisation's shared drive.

Still needed from a person (listed in `docs/STATE.md` under "Needs a human"):

1. The current brand kit (`Nucleate-brand-kit.zip` in the HQ shared drive, dated October 2026): vector logo, the symbol on its own, and any newer rules. If it differs from this guide, the brand kit wins: say so in `docs/handoff/questions.md`.
2. Roobert web font files and confirmation that the licence covers this app.
3. Autonoma, if the organisation has it.

Until the symbol arrives as a vector file, the app icon is a plain black rounded square with the wordmark's first letter. Never redraw the symbol by hand.
