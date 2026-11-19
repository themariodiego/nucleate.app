Epic: [Epic 12: Install, release and trust](../epics/nucleate-app-epics.md)

# Epic 12 Stories: Install, release and trust

## Story 12.1: Install the app
**Work Item:** NA-75

**Covers:** R26

As a member, I want nucleate.app on my computer and my phone, so that it is one tap away.

**Acceptance criteria**
- I can install nucleate.app on Windows, Mac, Android and iPhone from the browser, with the Nucleate symbol as its icon.
- Opened from its icon, the app has no browser bars and opens where I left it.

## Story 12.2: Keep working on a weak connection
**Work Item:** NA-76

**Covers:** NF7, R26

As a member on a train, I want the app to keep working, so that a bad connection does not cost me my work.

**Acceptance criteria**
- With no connection I can open the app and read my tasks and the playbooks I opened before, and a banner says I am offline.
- Something I do offline is sent when I am back, or I am told plainly that it did not go through.
- My actions show at once, and undo themselves with a message if they are refused.

## Story 12.3: See what is new
**Work Item:** NA-77

**Covers:** R26, R27

As a member, I want to know what changed in a new version, so that updates are never a surprise.

**Acceptance criteria**
- When a new version is ready I am asked to refresh, and nothing I was writing is lost.
- What's new lists each release in plain words.
- Members who opted in get the release notes by email, sent by a lead after reading a preview.

## Story 12.4: Take my data with me or delete it
**Work Item:** NA-78

**Covers:** R28, NF2

As a member, I want control of my data, so that I can trust the app with it.

**Acceptance criteria**
- I can download everything the app holds about me.
- I can delete my account; my name is removed from past items, which stay as former member.
- As a lead, I can export the chapter's content.
- A privacy page says in plain words what is stored, where and for how long.

## Story 12.5: Set up a new chapter in 30 minutes
**Work Item:** NA-79

**Covers:** R29

As a lead of another chapter, I want a guide to start our own workspace, so that we can use the app without asking its builders.

**Acceptance criteria**
- Following the setup guide, a new chapter is live with its first lead invited in under 30 minutes.
- The guide names every account and setting needed and what each costs.
- The chapter's starter content is there and ready to edit.

## Story 12.6: Use every screen with a keyboard and a screen reader
**Work Item:** NA-80

**Covers:** NF3

As a member who does not use a mouse, I want every screen to work for me.

**Acceptance criteria**
- Every screen passes the automated accessibility check and can be used with a keyboard alone.
- Text and controls meet the contrast rules, including on tinted backgrounds.
- Movement stops when my device asks for reduced motion.

## Story 12.7: Stay fast on a mid-range phone
**Work Item:** NA-81

**Covers:** NF4

As a member with an ordinary phone, I want the app to feel instant.

**Acceptance criteria**
- Home, Board and a task open in under two seconds on a mid-range phone on 4G, and respond to a tap within a tenth of a second.
- The first load is within the size budget in the engineering guide.

## Story 12.8: Be safe by default
**Work Item:** NA-82

**Covers:** NF6, NF1

As a lead, I want the app reviewed for security before real members use it.

**Note for the builder:** Run the security reviewer over the whole application, not one change set. Each high finding becomes a send-back on the story that owns the code.

**Acceptance criteria**
- An independent security review finds no way to read or change another chapter's data or another member's private data.
- Sign-in links, invitations and the connector are rate-limited.
- Every change of role, membership, XP correction and chapter setting is in the audit history.

## Story 12.9: Do anything from the keyboard
**Work Item:** NA-83

**Covers:** N8

As a frequent user, I want a command palette, so that I can move without the mouse.

**Acceptance criteria**
- Pressing Ctrl or Cmd with K opens a palette where I can jump to any place, start a session or find a task.

## Story 12.10: Pilot with a demo chapter
**Work Item:** NA-84

**Covers:** R1, NF8

As the product owner, I want the whole app walked through by three roles before real members use it.

**Note for the builder:** The walk-through itself is done by people. Prepare everything they need, run it yourself first with the browser tools as each role, and record what you find.

**Acceptance criteria**
- On the staging site, the test script can be completed by a lead, a coordinator and a member with no help.
- All wording in the app follows the writing rules.
- Every problem found is either fixed or on the board as a new story.
