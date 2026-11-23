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

**Logotype.** Use the brand's vector files in `brand/nucleate/`, as they are: `Nucleate-Logotype-RGB-Positive.svg`, black, on light backgrounds, and `Nucleate-Logotype-RGB-Negative.svg`, white, on dark. A vector file is sharp at every size and on every screen. The two PNG files beside them are no longer used. Clear space on every side at least the height of the logotype. Never recolour, rotate, stretch, add effects, redraw, or place it on a busy or low-contrast background. The symbol can stand alone as the app icon, favicon or avatar, but not next to the full logotype.

**Typeface.** Roobert Regular, from Displaay. It is a paid typeface: the font files go in `brand/nucleate/fonts/` only once the organisation confirms a web licence, and they are never committed to a public repository. Fallback: Arial Regular. Font stack: `"Roobert", Arial, Helvetica, sans-serif`. Build and test with the fallback so the app looks right either way.

The app looks for exactly one file, `brand/nucleate/fonts/Roobert-Regular.woff2`, when it is built or started (`apps/web/src/brand-font.ts`). With the file, the build carries the font and text is set in Roobert. Without it, the build knows nothing of Roobert, asks the network for nothing and text is set in Arial. The components page says which of the two a build is. Story 1.2 holds both: its third criterion on the app as `pnpm dev` serves it, and a test beside it on a build made in a clone and served under the pages' headers, where the font is fetched from the app's own address, which is all the pages' policy allows.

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

**Numbers.** The brand sets large key figures in the typeface Automa, in green, purple, red, yellow or blue on light or black backgrounds. If the organisation supplies Automa, use it for the big figures (XP, hours, place on the board). Otherwise use Roobert at a large size.

**Icons.** The brand draws icons on a 5 by 5 grid from the same idea as the symbol. Until that set is supplied, use one line-icon set (Lucide) at 1.5 pixel stroke, black or the secondary text colour. Never mix icon sets.

**Photography.** Portraits are black and white with a light grey overlay. Member photos in the app are shown in black and white for the same reason: it makes fifteen different profile pictures look like one team.

## 3. Tokens

Define these once as CSS variables and Tailwind theme values. Components use tokens only. A raw hex value in a component is a review finding.

The names below are the real ones, as `apps/web/src/styles.css` defines them: a colour `--color-ink` is the utilities `bg-ink`, `text-ink` and `border-ink`.

```css
@theme {
  /* colour */
  --color-canvas: #F9FAFC;
  --color-surface: #FFFFFF;
  --color-line: #E5E7EA;
  --color-line-strong: #878D9A;     /* the edge of a control: 3.3:1 on white, 3.2:1 on the canvas */
  --color-ink: #000000;
  --color-ink-hover: #2A2D33;       /* a black control under the pointer: white on it is 13.8:1 */
  --color-ink-soft: #5B616E;        /* secondary text: 6.2:1 on white, 5.0:1 on --color-line */
  --color-accent: #13D6B0;
  --color-accent-ink: #045456;      /* green as text or icon: 8.7:1 on white */
  --color-accent-tint: #A6FBE3;
  --color-blue: #38C7E8;   --color-blue-tint: #AFF2FB;   --color-blue-ink: #043E66;
  --color-purple: #918AE1; --color-purple-tint: #E3DEFF; --color-purple-ink: #463473;
  --color-yellow: #FFC162; --color-yellow-tint: #FFEFC2; --color-yellow-ink: #EC8200;  /* not for text on light: see section 8 */
  --color-red: #FC827F;    --color-red-tint: #FFE4E2;    --color-red-ink: #B20237;

  /* shape */
  --radius-card: 32px;        /* 24px below 480px wide */
  --radius-control: 999px;    /* buttons and chips are pills */
  --radius-field: 16px;
  --shadow-card: 0 1px 2px rgba(0,0,0,.03), 0 24px 60px rgba(16,24,40,.06);

  /* space, --spacing-4 to --spacing-96: 4, 8, 12, 16, 24, 32, 48, 64, 96 */
  /* type, --text-caption to --text-display-lg: 13, 15, 17, 20, 24, 32, 44, 64 */
  /* sizes with a name: --spacing-control is 52, --spacing-control-dense 44; --spacing-card is 32, 20 on a phone */
  /* columns: --container-form 440, --container-reading 720, --container-board 1120 */
  /* widths: --breakpoint-sm 480, below which is a phone; --breakpoint-lg 1024, from which a page may use two columns */

  /* motion */
  --ease-brand: cubic-bezier(.2,.8,.2,1);
  --transition-duration-fast: 150ms; --transition-duration-base: 250ms; --transition-duration-slow: 400ms;
}
```

In this guide the short names stand for these: `--ink` is `--color-ink`, `--line-strong` is `--color-line-strong`, `--fast` is `--transition-duration-fast`, `--ease` is `--ease-brand`.

**Type scale.** Display 64 and 44 (line height 1.0, tracking -0.02em), title 32, 24 and 20 (1.1), body 17 and 15, caption 13. One weight, Regular, as the brand uses. Emphasis comes from size and colour, not from bold. A heading breaks into lines of about one length, so that a title of two lines never leaves one word alone on the second: every heading is balanced (`text-wrap: balance`), set once for `h1` to `h6` in the base styles of `apps/web/src/styles.css` and on no screen by itself.

**Spacing.** Cards have 32 pixels of padding on desktop and 20 on a phone. Gaps between cards are 16 or 24. A page column is at most 720 pixels wide for reading and 1120 for the board.

**In the code.** The tokens live in `apps/web/src/styles.css` and nowhere else. Tailwind's own theme is switched off there, so the only named utilities that exist are the tokens': `bg-canvas`, `text-ink-soft`, `text-display`, `rounded-card`, `shadow-card`. That closes one door. The other is a value written in brackets, which still compiles: after a utility's name (`p-[13px]`, `bg-[#123456]`) or as a property written out whole (`[padding:13px]`), with or without a mark of importance (`!p-[13px]`). `pnpm lint` refuses each of these anywhere in `apps/web/src/` (`eslint.config.js`). A variant may have brackets (`aria-[busy=true]:`), because it says when and not what. The rule reads the code as it is written: a class name put together from pieces while the app runs is not seen by it, so do not build one. A step of space is named by its pixels (`p-16`, `gap-24`), and there is no step in between: `p-5` is not a class. The named sizes are `h-control`, `h-control-dense`, `p-card`, `max-w-form`, `max-w-reading` and `max-w-board`. The card's corner and the space inside it change together, at 480 pixels. The components page shows every token and every component: `/components` in the local app and the preview.

## 4. Components

- **Button.** A pill, 52 pixels high (44 in dense rows). Primary: black with white text. Secondary: white with a `--line-strong` border and black text. Quiet: text only. One primary button per screen. Pressed state scales to 0.98. While its action is under way a button shows a spinner in place of its label, keeps its width, and keeps still: it answers neither the pointer nor a further press.
- **Card.** White, `--radius-card`, `--shadow-card`, no border. Cards never nest more than once.
- **Chip.** A white pill with a `--line-strong` border, a line icon and a label, 44 pixels high, that switches a filter on or off. Selected: black with white text.
- **Tag.** A label that cannot be pressed, such as the team on a board card. No screen of the product uses one yet: the components page shows it, and the board card is its first use (Epic 3). Its words in `--ink` on the quiet fill, `--line`: a pill one line of body type high (15 pixels of type, 26 of pill), with no border and no icon. It has one look, because it is no control and never takes the keyboard. A tag is always one line: a label too long for the room the tag is given is cut with an ellipsis inside the tag, so that nothing of a label is ever drawn outside its tag. The label keeps its own direction of writing. A chip is a control and is never used as a label, because it would be read out as a button that is not pressed.
- **Stat.** A large figure with a small label under it, as in the reference ("7 days", "15 min/day"). The figure is black, or the dark partner of a brand colour for one highlighted number (section 8 says why not the brand colour itself). The label is `--ink-soft`.
- **Logo.** One component, `Logo`, the only place the logotype's file is imported: the brand's vector file for light backgrounds, drawn as a picture. It is 32 pixels high, which makes the file's 870 by 122 a box 228 pixels wide; at 32 the letters are 31.5 high, because the file carries one unit of its own space. It carries its own clear space, 32 pixels on every side, so nothing can be set closer to it than the brand allows. It is centred above what it introduces, because a logotype aligned with a column of text would need that column to stand its own height away from the edge. One screen is drawn without it in a short window: see Consent in section 5.
- **Orb.** The app's one flourish. A soft sphere that glows: two or three radial gradients in brand colours with a light at its heart, fine grain over it, and no hard rim. It fades into a faint glow of its own colour that reaches past it and drifts to one side. It breathes slowly (6 second cycle, scale 1 to 1.04, the glow coming and going with it). Drawn in CSS so it stays sharp and small. On the session screen it is half as wide as its card. Variants: green and blue for focus, purple for rank, yellow for events. Still when reduced motion is on.
- **Backdrop.** One or two very faint, large blurred spheres behind the canvas at the top of main screens. Never behind text.
- **Field.** 52 pixels high, `--radius-field`, a `--line-strong` border, black text, label always visible above, one line of help in `--ink-soft` under it. Errors in `--red-ink`, on the border and in a sentence that says what to do, which takes the help's place. That sentence is an alert: a screen reader says it when it is drawn, wherever the keyboard is, and again for the next error. Where the help and the errors of a field take one line or two on a phone, the field keeps the room of two there (`steady`), so that nothing under it moves when one takes the other's place.
- **Navigation** (story 2.7, `apps/web/src/shell/`). Every screen of a chapter stands in its shell. From 480 pixels wide: a slim rail on the left, 96 pixels, with the symbol at the top, the seven places (Home, Board, Focus, Rank, Events, Playbooks, Growth) as an icon over a label, and at the foot the member's photo labelled More, which opens the sheet. In a window under 664 pixels high the rail, and the rail alone, is tighter (less room around each place and the foot, the symbol's clear space kept), so that all seven places and the foot fit a window 560 pixels high; in a shorter one the rail scrolls, and nothing lies over a place. Their place on the board joins the photo with Epic 8. Below 480: a bar at the window's foot with Home, Board, Focus in the middle as a black disc raised over the bar's edge (where a session will start, Epic 7), Rank and More; the bar keeps clear of a phone's home indicator, and a toast stands above it. The place in the address is marked by a black pill around its icon (the disc gets a black ring) and `aria-current`. The keyboard's ring is inside each way's edge, so that the window's foot never cuts it, and around the disc; More is marked while the place is behind it. Every target is at least 44 pixels. On a phone every chapter screen begins under the logotype; on a computer, beside the rail and its symbol, it has none. Screens start at the top of the window, so nothing above them moves.
- **Sheet and dialog.** Rise from the bottom on a phone, centred on desktop, `--radius-card`, with the canvas dimmed 30% (`apps/web/src/ui/sheet.tsx`). It is the browser's own modal dialog: the page behind it cannot be reached, and does not scroll while it stands, by wheel, key or finger (on a computer the page keeps a scrollbar's room, so nothing moves sideways), it opens with the keyboard on its first link that is drawn, Escape, Close and a press on the dimmed page close it, and the keyboard goes back to what opened it. The sheet behind More is a step of its own in the browser's history, so the back button closes it, and a way chosen in it takes its step's place. It holds the member's name and role; then the chapter's pages, on a phone after Events, Playbooks and Growth: Teams (story 2.6), with People first among them when story 2.5 brings it; then Your profile, Invitations for a lead where email can be sent, and Sign out. Settings and the leads' pages join them there (question Q13). More says to a screen reader that it opens a dialog (`aria-haspopup`).
- **Toast.** A black pill at the bottom, one line, with Undo where an action can be undone. One at a time: a new toast takes the place of the one on screen. Undo is in the brand green, 11 to 1 on black. A white line around the pill keeps its shape when it comes up over something black. What does not fit the line is cut off, so its words are written to fit the narrowest phone: at 320 pixels wide a toast without Undo has 240 pixels for them, about thirty letters.
  - **Time.** It fades away after four seconds. The four seconds run only while somebody can be reading it and nobody is on it: they stop while the window is not the one in use, while the pointer is on the toast and while the keyboard is on it, and they start again whole.
  - **Room.** A toast does not cover the control that raised it. The page keeps whatever the keyboard is on 96 pixels clear of the window's bottom edge, and moves a control clear if a toast would come up over it. A screen leaves 96 pixels free under its last content, so that there is room to move.
  - **Keyboard.** Tab is the browser's and a toast never takes it. One key, F8, moves the keyboard to Undo from anywhere on the screen, because nobody can tab across a page in four seconds. While the keyboard is in use, a toast names the key beside Undo, and a screen reader hears it with the message ("Task given back. Press F8 for Undo"). On Undo, Enter undoes and Escape dismisses the toast; Tab and Shift+Tab move on as from any control, and the toast leaves four seconds later. However a toast leaves while the keyboard is on it, the keyboard goes back to where it came from. If that place is gone, it goes to the screen's main content, never to nothing. A key press that something else on the screen has handled is left alone.
- **Select.** One of a few choices in a row of a list, such as a person's role: the browser's own menu, which every phone and keyboard knows, in the shape, the 17-pixel type and the states of a field, 44 pixels high. (A control set under 16 pixels makes a phone's browser zoom the page when it takes focus.) It has no label of its own on screen, because its row says what it belongs to; a screen reader is told what it chooses and for what ("Role for …").
- **Empty state.** A small still cluster of spheres, one line on what will appear here, balanced, and one button for the first step. Where the first step is already on the screen, as the form above the list of pending invitations is, it has no button of its own. Until a place of a chapter has content of its own, its first step is the part of the member's profile that serves it, opened with the keyboard on that part, and offered as a change once the member has filled it (question Q57).
- **Avatar.** A member's photo, round and in black and white, 32 pixels on the rail's More, 64 in a form and the sheet, and 96 on a person's page; without a photo, the first letters of the first two words of their name in `--accent-ink` on `--accent-tint`, hidden from screen readers because the name stands beside it. A photo that cannot be loaded gives way to the letters, and a name not said yet has none.
- **Board card.** Title, team tag, size, due date and the holder's avatar. Nothing else.
- **Feed item.** Avatar, name, what they did in one line, when, then cheer and comment. Session items show length and XP as two small stats.

Every component has default, hover, focus, pressed, disabled and loading states. Loading uses skeletons shaped like the content. Spinners are only for buttons. A skeleton takes exactly the room of what replaces it, so that nothing moves when the content arrives: it is the screen's own layout with a grey bar along each line of its words, and a sentence whose length is not known yet keeps the same lines before and after (`apps/web/src/home-screen.tsx` is the first). Where it is not yet known which screen follows, as on the way in while the app asks who is signed in, the logo stands with an empty card. On any screen of a chapter, while it asks who the person is there, the rail or the bar is drawn with the places alone, with nothing of the chapter in them (no photo, no More), and the room of Home's card is kept where the screen will stand, with nothing drawn in it: the canvas beside the rail stays empty, and a member, the usual case, sees nothing move when the answer comes. Somebody who is not a member there, or who still owes their name (the name step comes first), sees the rail or the bar come and go (the orchestrator's decision in the first review of story 2.7).

How the states look, the same on every control:

| State | Black controls (primary button, selected chip) | White controls (secondary and quiet button, chip) | Field |
| --- | --- | --- | --- |
| Hover | Fill `--ink-hover` | Fill `--line` | Border `--ink-soft` |
| Focus | The ring of section 8 | The ring | The ring, and the border turns `--ink`, under the pointer too. A field with an error keeps its `--red-ink` border in every state |
| Pressed | Fill `--ink-soft`, and the scale to 0.98 where motion is welcome | Fill `--line` and border `--ink`, and the scale | |
| Disabled | Fill `--line`, text `--ink-soft` (5.0 to 1) | Border `--line`, text `--ink-soft` (6.2 to 1) | Fill `--canvas`, border `--line`, text `--ink-soft` (5.9 to 1) |
| Under way | The look at rest with a spinner. No hover, no press | The same | |

A press always changes the fill as well as the scale, so that it answers when reduced motion has switched the scale off, and from the keyboard, where no hover comes first. A link in a line of text is `--ink` and underlined: under the pointer the underline goes, a press turns it `--ink-soft`, and its focus is the ring. A whole card that is a link, as in the evidence gallery, has no edge at rest but its shadow; under the pointer it gets the edge of a control, `--line-strong`, and a press gives it the fill `--line` and the edge `--ink`, as a white control. A control that is switched off keeps text that can be read, and a chip that is switched off still shows whether it was selected.

Built so far: button, card, chip, stat, orb, field, toast and logo (story 1.2), the tag (story 1.6), the select and the empty state (story 2.3), the avatar and the page of cards from the top of the window (story 2.4), and the sheet and the symbol (story 2.7), in `apps/web/src/ui/`. The backdrop, skeletons as a component and the rest arrive with the first story that needs them.

## 5. Screens

- **A place before it has content** (story 2.7). One card: the place's name as the title, and its empty state. Home has who is signed in under its title.
- **A page that is not for my role** (story 2.7, `NotForYourRole` in `apps/web/src/shell/places.tsx`). One card beside the rail: "This page is for leads", and one sentence: who may do what the page is for, and what the member is ("Only a lead of Alpha can invite people. You are a member."). Both come from the one permissions function (`whoMay`). No error, no button: the rail is the way on.
- **An address inside a chapter that is none of its pages.** One card beside the rail: "There is no page here", and "Check the address, or choose a place to go on."
- **Home.** At the top, the question "What are you working on?" in display type with a Start session button. Below: my tasks, my week as three stats, working now, and the feed.
- **Board.** Four columns on desktop, one at a time on a phone with the column names as a segmented control.
- **Task.** A reading layout: title, why it matters, what done looks like (set apart on a tinted card), then activity. The main button changes with the state: Claim, Submit, Approve.
- **Session.** A single card in the middle of an empty canvas: the orb, what I am working on, the time, Pause and End. This is the calmest screen in the app. Follow `docs/design-refs/ref-2-session-screen.jpg` closely for structure.
- **Sign in** (`/`, and `/sign-in`, where a sign-in link leads). One card: the title, one line on how it works, the email field and the one button. What was typed that is no email address is said under the field; the card grows by that line, because a field keeps room only where it has a hint to hold it. Once a link is asked for, the card says "Check your email" and one sentence that is the same for every address, invited or not. The sentence repeats the address the link was asked for, in small letters and without spaces around it, as the server reads it, so that a slip can be seen; an address of any length breaks inside the card, which keeps its width, and so does its button. A secondary button, "Use another email", brings the form back with that address in the field and the keyboard on it. A link that no longer works has a card of its own, with one button to ask for a new one; somebody who is signed in is taken to their home instead. A link that could not be checked says that the screen could not be loaded, and is not spent: "Try again" or loading the page again tries it again. A send that failed is a toast. Where sign-in by link does not answer, which today is everywhere but the local app, the card has the title, the sentence "Sign-in links are not switched on yet." and no form; on the preview the link to the demo page stands under it.
- **Invitations** (`/<chapter>/invitations`, a lead's; story 2.3). Two cards under the logo, from the top of the window, so that nothing above a list moves when it grows. The first: the title, one line on what the page is for, a field for addresses, the people to invite, and the one primary button, "Send invitations". Enter after an address makes it a row, and in an empty field does nothing: sending is the button's. A pasted list becomes rows at once, each address once and as the server reads it. Each row has the address, a select for the role, which starts as member, and "Remove". What is no address stays in the field with a sentence under it, which leaves as soon as the field is emptied or holds only addresses; an address the server refuses keeps its row, with what happened and what to do in `--red-ink` under it, said with the row's controls to a screen reader, and nothing is sent until every row can be. One send takes fifty people. Of a longer list the rest waits in the field, and once the fifty are invited it is taken as a paste is: the next fifty become rows, each with its role to choose. The form then comes back into view with the keyboard on the field, a sentence above the rows says how many were invited and how many wait, and what can be done now, for a role is chosen on a row only. While the field holds more than the rows, it says so ("50 invited. 70 more wait. Choose roles for the 50 below and press Send invitations again."; with every row removed by hand, "50 invited. 20 more wait in the field: press Enter to choose their roles."); once everybody who waits is a row, "50 invited. 20 more wait here: choose their roles and press Send invitations again." The toast counts too, and never says "Invitations sent." while somebody waits. Whenever the button is held back by what the field holds, the field comes into view with the keyboard on it. A row that is removed, here or among the pending, hands the keyboard to the same button of the row that takes its place, and the window stays where it is; only an empty list gives it to the field, or to the list's heading. Because the next row then stands where the press was, such a button takes one press for each gesture: the second click of a double click or of two quick taps, and a key that is held down, do nothing. So does "Send invitations", which moves up under the pointer when the last row leaves. The second card: who is invited and has not joined, newest first, each with the address, the role and "14 days left" or "Expired", and "Send again" and "Cancel". Both show at once and are taken back with a toast if the server refuses. An address of any length breaks inside its card. A member or a coordinator who comes to the address gets the page that is not for their role. Where no email can be sent, which today is everywhere but the local app, the sheet does not offer the way to the page, and at its address one card says that invitations are not switched on yet, with no form.
- **Invitation** (`/invitation`, where an invitation's link leads). Somebody new is signed in and taken to the chapter that invited them. Somebody who has an account gets one card: that they are now a member, that the invitation did not sign them in, and the way to sign in. One that no longer works has a card of its own, which says that an invitation works once, within 14 days, and what to do: sign in for somebody who has joined, ask a lead for somebody who has not.
- **Consent** (`/authorize`). Where an app such as Claude sends a person to approve its access. One card, like the sign-in screen: that an app asks, as whom the person answers, a short list of what the app will be able to see, one sentence on what it cannot do, and where its access is sent, then Allow access as the one primary button and Don't allow under it. The screen says only what is checked, and every word on it is the product's own. What an app calls itself is checked by nobody, and anybody can register a name, so the screen shows none and is told none (answer A17). Three ways of marking a name as the app's own claim were built and each left a name a way to pass for the screen's own words: as the heading, between quotation marks, and alone in a tag, whose fill a contrast theme does not draw and a screen reader does not announce. So the screen is the same, word for word and pixel for pixel, whatever the app called itself. A name comes back when it is a verified one (Epic 11), and is then marked as the app's by more than a fill. The line on where its access is sent stands right above the two answers, in `--ink` at the body size like the screen's other sentences, and is the last thing read before the answer: it is the one thing the screen says of the app. It names the place in words a member knows, "Claude, at claude.ai" or "an app on this device", never an address of the device, and tells the member to allow only if they started connecting there themselves just now. Both answers are on screen with what was read, without scrolling, down to a window of 320 by 568 pixels: in a window under 664 pixels high the screen gives the logo's block to the card and begins 16 pixels from the top (`tall` on `Centred`, the variant `short:` in `apps/web/src/styles.css`), and the space between its parts steps down from 24 to 16, which keeps both answers on screen for the longest name a profile takes, 60 letters (story 2.4). The type and the buttons keep their size at every size of window.
- **Profile** (story 2.4). Before any screen of a chapter, while a member has no name there: "Welcome to <chapter>", the sentence that says who they are signed in as, which is their own email until then, one line saying that only the name is needed now, and the profile's form with "Save and continue" and "Sign out" under it. Nobody is held: the step comes back on the next visit until a name is saved, and after it the screen they came for. The form: the photo with "Add a photo" (or "Change photo" and "Remove photo") one above the other beside it, the room of "Remove photo" kept while there is nothing to remove, so that nothing moves when a photo comes or goes and "Remove photo" hands the keyboard to the button above it; then Name, A line about you, What you study or work on, Skills you have and Skills you want to build, the last two typed as lists separated by commas. A photo shows at once and is taken back with a toast if the server refuses it; a file that is no picture, or one over 10 MB, gets a sentence under the buttons. `/<chapter>/profile` has the same form under "Your profile", with the time zone, which shows the device's until one is chosen and names each zone by its place and offset ("Copenhagen (GMT+1)") so that it reads whole on the narrowest phone, and "Who sees your email", which starts at "Only you"; "Save changes", and "See how others see you" under it. Saving never loses what was typed: a refusal says "Not saved. Try again.", a save with no answer "No answer. Save again.", and two quick presses save once. A long name or line breaks inside its card wherever it is shown.
- **Person** (`/<chapter>/people/<id>`). One card: the photo at 96, the name as the title, the line, then what they study or work on, their skills, what they want to build and, if they chose to show it, their email, each under a small label. Nobody, a member who has not said a name and another chapter's address get the same card, "There is nobody here", whichever it was. In one's own chapter it stands beside the rail and says "Check it, or choose a place to go on."; at an address of a chapter one is not in, it stands alone, says "Check it, or go to your chapter." and has "Go to your chapter".
- **Teams** (`/<chapter>/teams`, story 2.6, behind More). Two cards beside the rail, from the top. The first: the title, one line on what the page is for and, for a lead, the form that creates a team: "Team name" (40 letters at most) and "What the team is for" (one line, 140 at most), each with its hint, and the one primary button, "Create team". Spaces alone are no name and no purpose; a name of another team of the chapter, whatever its capitals and spaces, is refused under the field ("There is a team of this name already. Choose another."). The button is under way until the server answers and takes no second press; once the team is made it is in the list, the form is empty and the keyboard is on the name, for the next. Not shown at once, because a name can be refused. The second card: every team by name, each name a link to the team, with what it is for and one quiet line: who is its team coordinator, how many are on it, and, for a member who may answer them, how many ask to join. No teams yet is the empty state, with no button: for a lead the form is above it.
- **Team** (`/<chapter>/teams/<id>`). For every member of the chapter. The first card: the team's name as the title, what it is for, and where the member stands, said as it changes: "You are on this team." with "Leave team"; "You asked to join. A lead or the team coordinator will answer."; "Your request was not accepted. You can ask again." with "Ask to join"; or "Ask to join", the screen's one primary button. A lead asks nothing: they add people, themselves among them. The second card, "Members": the team coordinator first, marked "Team coordinator" under the name, then the others by name, each with their photo at 32 and nothing else of them. A lead adds one member of the chapter at a time from a select of everybody not on the team, and has "Make team coordinator" and "Remove" on each row. Nobody on it yet is the empty state. While somebody asks to join, a card "Asking to join" stands between the first card and "Members", for a lead and the team's coordinator only: each asker with "Accept" and "Decline" on one line under the name. It goes when the last request is answered, and the keyboard goes to "Members". Every change shows at once and is taken back with a toast if the server refuses it or no answer comes; the team is then asked for again. A row that leaves hands the keyboard to the same button of the row after it, or to the list's heading, and takes one press for each gesture, as on the invitations page. The team is asked for again whenever the window comes back into use, so that a request answered meanwhile shows. A team's coordinator is a "team coordinator" wherever it is named, never "coordinator", which is a role in the chapter. An address of no team has its own card: "There is no team here".
- **Rank.** The week's top ten as a list of rows, a quiet gap, then my row with my neighbours. The top three get a brand-colour figure. No red, no arrows down, no last place.

## 6. Motion

Things fade and rise 8 pixels as they appear (`--base`). Cards moving between columns travel, they do not jump. A cheer makes the count tick and the icon pop once. Approving a task plays one soft burst of small spheres. Nothing loops except the orb. Everything stops under reduced motion.

## 7. Writing

- Plain English. Short sentences. Sentence case everywhere, including buttons and headings.
- A heading is a title, not a sentence: it never ends with a full stop ("This screen could not be loaded"). The sentences under it end with one.
- Say what will happen: "Claim task", "Send for review", "Ask for changes". Never "Submit" or "OK" on its own.
- Speak to the person: "You hold three tasks. Finish or give one back to claim another."
- Errors say what happened and what to do next. Never blame, never apologise twice.
- One word per thing, everywhere: task, playbook, session, cheer, lead, coordinator, member, chapter, team, XP.
- Encourage, never shame. A missed week resets a streak without comment.
- No exclamation marks, no emoji in the interface, no jargon ("leverage", "synergy", "crush it").
- Dates as "Thu 19 Nov", times in the person's own time zone, relative times up to a week ("3 h ago").
- All text of the product lives in one catalogue file, `apps/web/src/text.ts`, so it can be reviewed in one place and translated later. The components page and the demo page (`/demo`, where a visitor to the local app or the preview chooses a demo person to be) are not part of the product: their words live beside them and are left out of production with them.

## 8. Accessibility

WCAG 2.2 AA is the floor.

- Body text is `--ink` or `--ink-soft`. Nothing lighter carries meaning.
- The brand green, blue, yellow and red are too light for text on white (between 1.6 and 2.4 to 1). Use them as fills with black text on top (black on green is 11 to 1), or use the dark partner for text and icons.
- The dark yellow is the exception among the dark partners: `--yellow-ink` reaches 2.7 to 1 on white and 2.4 to 1 on its own tint, which is not enough for text of any size. Yellow is a fill with black text on it, never text on a light background (question Q27).
- Every control is reachable by keyboard, with a 2 pixel black focus ring offset by 2 pixels. On a black surface, such as a toast, the ring is white and inside the control's edge, so that all of it is on the black. When the keyboard brings a control into view, the page leaves 32 pixels above it, so the ring is never cut by the window's edge, and 96 below it, which is the room a toast takes.
- The edge that shows where a control is reaches 3 to 1 against what is behind it: fields, secondary buttons and chips have a `--line-strong` border.
- Tap targets are at least 44 by 44 pixels.
- Colour never carries meaning alone: states also have an icon or a word.
- The orb and backdrops are decoration and hidden from screen readers.

## 9. Where we knowingly differ

- **The references use a serif for headlines. We use Roobert**, because the brand has one typeface. Large Roobert at line height 1.0 gives the same quiet confidence.
- **Body line height.** The brand's 1.2 is for short copy. Long text in the app (playbooks, task descriptions) uses 1.5 so it can be read comfortably. Labels and short lines keep 1.2.
- **Pale grey text** in the references becomes `--ink-soft`, for contrast.
- **The borders of controls are darker than the brand grey.** The edge that shows where a control is must reach 3 to 1 against its background, and the brand grey reaches 1.2 to 1. Fields, secondary buttons and chips use `--line-strong` (questions Q25 and Q28). Cards, dividers and quiet fills keep `--line`.
- **Pastel rainbow spheres** in the references become spheres in the Nucleate colours and their light tints.
- **Light theme only** in this build. A dark theme can follow; the tokens are named to allow it.

## 10. Assets

In the kit, in `brand/nucleate/`: four vector files, which the product owner added on 21 November 2026. They are the logotype and the symbol, each in black for light backgrounds (`Nucleate-Logotype-RGB-Positive.svg`, `Nucleate-Symbol-RGB-Positive.svg`) and in white for dark ones (the same names with `Negative`). Each file is one outline. The logotype's is 870 by 122 and the symbol's 206 by 122, and each keeps one unit of its own space around the outline. Two PNG files of the logotype from the organisation's shared drive, `nucleate-logo-black.png` and `nucleate-logo-white.png`, are still in the folder and are no longer used.

**Where the logotype is drawn.** Three places, each from a vector file as it is, and each as a picture (an `<img>`): a browser draws a picture's file shut off from the page, so nothing in it can run or fetch anything, and it is never written into a page as markup. The app draws the black one, carried in its script (`apps/web/src/ui/logo.tsx`), and the black symbol at the top of the rail the same way, read by the same reader (`apps/web/src/ui/symbol.tsx`). The title card of an evidence video draws the white one on black (`e2e/support/captions.ts`). The evidence gallery draws the black one, published as `logo.svg` (`scripts/lib/gallery.mjs`).

**A script reads a brand file through one reader,** `scripts/lib/brand-drawing.mjs`: the icon's script, the films, the gallery and the app's build. It lists what such a file may hold, which is what the four files hold: the XML declaration, comments, one `<svg>` that says its size and a few things that draw nothing, at most one `<style>` whose rules each fill one class with black or white, and one `<path>` with its outline and at most such a class. A file with anything else is refused with a message that names what was met, because it could change what a browser draws, or fetch or run something. It also says which ink a file draws in, and a script that asks for the other is refused. The app takes its file as it is, so its build reads the logotype through the reader first, before anything is built or served (`apps/web/vite.config.ts`): with a file the reader refuses, or the white one in the black one's place, the build stops and names the file, and no build is left to deploy. That holds for the preview too, which GitHub builds and deploys from an epic branch without running a test. `pnpm test` reads all four files through it. A new kind of file from the brand is read by a person, who adds to the list what it needs.

Still needed from a person (listed in `docs/STATE.md` under "Needs a human"):

1. The current brand kit (`Nucleate-brand-kit.zip` in the HQ shared drive, dated October 2026): any newer rules. The logotype and the symbol are no longer waited for: they arrived as vector files on 21 November 2026 (above and below). If it differs from this guide, the brand kit wins: say so in `docs/handoff/questions.md`.
2. Roobert web font files and confirmation that the licence covers this app.
3. Automa, the typeface for large numbers, if the organisation has it.

The symbol arrived as a vector file on 21 November 2026: `brand/nucleate/Nucleate-Symbol-RGB-Positive.svg`, one outline in black. **The app icon** is that symbol in black, in the middle of a white disc as wide as the icon, at about 74% of the disc's width, with nothing drawn outside the disc. It is the mirror of nucleate.org's own icon, which is the symbol in white on a black disc, and it is the product owner's decision of the same day. One look serves everywhere, as the page's icon and as the icon the Claude connector names: on a dark tab bar the disc carries the symbol, and on a light one the disc is not seen and the symbol stands alone. `node scripts/app-icon.mjs` makes it (`scripts/lib/app-icon.mjs`): the symbol's outline is taken from the brand's file as it is, moved into the middle of the disc, and never redrawn, recoloured or stretched: what is made larger or smaller is the drawing as a whole. It writes three files into `apps/web/public/`: `icon.svg`, the drawing, which the page links for browsers that take one; `favicon.ico`, the same picture at 16, 32 and 48 pixels, for those that do not and for whatever asks at that address unasked; and `icon.png`, at 512 pixels, which the connector names, because the protocol requires its clients to draw PNG and only recommends SVG. A test holds the drawing to what the script composes from the brand's file, and a browser test holds each bitmap to the drawing. The install icon of Epic 12 can be made from the same file, in that story. Never redraw the symbol by hand.
