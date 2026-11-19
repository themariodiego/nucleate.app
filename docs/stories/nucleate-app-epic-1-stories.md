Epic: [Epic 1: Foundations](../epics/nucleate-app-epics.md)

# Epic 1 Stories: Foundations

## Story 1.1: Run the app with one command
**Work Item:** NA-13

**Covers:** NF11

As a builder joining the project, I want one command to start the app with demo data, so that I can see it working before I change anything.

**Note for the builder:** This is the first story, so it also brings the least it needs to be tested and shown: Playwright with the fast project, a basic evidence project that records video, and this story's spec. Story 1.3 completes the evidence mode (human pace, title card, captions) and adds the demo sign-in helper and the phone project. It is also the spike for items 1 to 5 in section 10 of the architecture document: write what you learn in `docs/spikes/`.

**Acceptance criteria**
- After `pnpm setup` and `pnpm dev` on a fresh clone, I can open the app in a browser and see the sign-in screen with the Nucleate logo.
- `pnpm doctor` tells me in plain words what is missing on my machine (Node, pnpm, browsers) and how to fix it.
- The demo data has two chapters, Alpha and Beta, each with a lead, a coordinator and three members.
- `pnpm test`, `pnpm lint` and `pnpm typecheck` pass on a fresh clone.

## Story 1.2: See the Nucleate look on one page
**Work Item:** NA-14

**Covers:** R30, NF3, NF5

As the product owner, I want a page that shows the building blocks of the interface, so that I can judge the look before screens are built.

**Acceptance criteria**
- I can open the components page and see buttons, cards, chips, inputs, big numbers, a toast and the orb, all in the Nucleate palette.
- The Nucleate logo is black on light backgrounds and has clear space around it of at least its own height.
- Text is set in Roobert when the font files are present, and in Arial when they are not.
- I can reach every control on the page with the keyboard and always see where I am.
- The page looks right at 360, 768 and 1440 pixels wide.

## Story 1.3: Prove a criterion in a real browser
**Work Item:** NA-15

**Covers:** NF10

As a builder, I want browser tests that run fast for me and slowly for a viewer, so that every acceptance criterion is proven and shown in a real browser.

**Acceptance criteria**
- `pnpm e2e` runs the smoke test quickly, and `pnpm e2e:evidence` plays the same test at human pace and saves a 1280 by 720 video with a title card and a caption for each step.
- A test can sign in as a demo lead, coordinator or member without anyone typing a password and without any real account.
- The smoke test also passes on a phone-sized screen.
- Signed in as a demo member, the smoke test reaches the home screen; signed out, it sees only the sign-in screen.

## Story 1.4: Check every pull request
**Work Item:** NA-16

**Covers:** NF11, NF10

As the product owner, I want every pull request checked by machines before I look at it, so that I only spend time on work that already passes.

**Acceptance criteria**
- When a pull request is opened, the lint, type, unit, database and browser checks and the backlog check run by themselves.
- When a check fails, I can open its log and, for browser tests, the screenshot and trace.
- A change pushed straight to the main branch is refused.
- The repository guide lists the protection settings for the main branch, and a script reports whether they are switched on.

## Story 1.5: Watch the evidence and accept from my phone
**Work Item:** NA-17

**Covers:** NF10

As the product owner, I want a preview link and the evidence videos for each epic, so that I can accept work from my phone.

**Note for the builder:** Needs a Cloudflare token for the preview environment and `staging.nucleate.app`. If they are not there yet, build and test everything that does not need them, list what is missing under Needs a human, and stop the story there.

**Acceptance criteria**
- Each epic's pull request shows a link to a preview of the app that holds demo data only.
- I can watch each story's evidence videos on a phone from a link in the pull request.
- The board page in the repository shows every story's status and evidence links, and changes with each move.
- When I merge an epic's pull request, its stories waiting for acceptance move to Done under my name.
- When I comment `send back NA-<number>: <reason>` on the pull request, that story goes back to In Progress with my reason as its to-do list.

## Story 1.6: Connect Claude to a first tool
**Work Item:** NA-18

**Covers:** R25

As a member, I want to add nucleate.app to my Claude account and call one small tool, so that we know the route works before building on it.

**Note for the builder:** A person has to add the connector in Claude. Prove the criteria with an MCP client in the tests, then ask the product owner to add the preview connector once and confirm it. This is the spike for item 8 in section 10 of the architecture document.

**Acceptance criteria**
- Signed in as a demo member, I can approve Claude's access on a screen that says what Claude will be able to see and do.
- A `who_am_i` tool answers with my demo name and chapter, and nothing from the other chapter.
- Without approval, the tool refuses.
- The spike note records what worked, what did not, the steps a person had to take in Claude, and where the connector will run.
