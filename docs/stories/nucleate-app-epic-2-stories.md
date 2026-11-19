Epic: [Epic 2: Chapters, people and access](../epics/nucleate-app-epics.md)

# Epic 2 Stories: Chapters, people and access

## Story 2.1: Sign in with an email link
**Work Item:** NA-19

**Covers:** R2

As an invited member, I want to sign in with a link sent to my email, so that I never need a password.

**Note for the builder:** In local and preview environments no email leaves the machine. Tests read the link from the outbox.

**Acceptance criteria**
- I can ask for a sign-in link with my email, and opening the link signs me in.
- If my email has no invitation I see the same neutral message as anyone else, and no link is sent.
- A link works once and stops working after 15 minutes; an old link shows a clear message and a way to ask for a new one.
- I stay signed in when I close and reopen the app, and I can sign out.

## Story 2.2: Start a chapter workspace
**Work Item:** NA-20

**Covers:** R1, R29

As the person who runs the app, I want to create a chapter and invite its first lead with one command, so that a new chapter can start without me seeing its content.

**Acceptance criteria**
- `pnpm chapter:create` with a name, a short name and a lead's email creates the workspace and sends the lead an invitation.
- The new chapter starts with a welcome playbook, an onboarding checklist and three tasks marked as examples.
- The person who ran the command cannot open the chapter's content afterwards.
- A short name that is already taken is refused with a clear message.

## Story 2.3: Invite members
**Work Item:** NA-21

**Covers:** R2, R3

As a lead, I want to invite people by email with a role, so that only people we chose can get in.

**Acceptance criteria**
- I can invite one person or paste a list of emails, and choose member, coordinator or lead for each.
- I can see pending invitations, resend one and cancel one.
- An invitation stops working after 14 days, and I can see that it expired.
- A member or coordinator cannot open the invitations page.

## Story 2.4: Set up my profile
**Work Item:** NA-22

**Covers:** R4, NF12

As a new member, I want to say who I am and what I want to learn, so that others can find me and leads can match tasks to me.

**Acceptance criteria**
- On my first sign-in I am asked for my name, and can add a photo, a line about me, what I study or work on, skills I have and skills I want to build.
- I can change these later and choose my time zone.
- Other members of my chapter see my name, photo, line and skills, and see my email only if I choose to show it.

## Story 2.5: Find people in my chapter
**Work Item:** NA-23

**Covers:** R4, R3

As a member, I want to see who is in my chapter, so that I know who to ask.

**Acceptance criteria**
- I can open People and see everyone in my chapter with their team and role, and search by name or skill.
- As a lead, I can change someone's role, pause their membership or remove them, and I am asked to confirm.
- The last lead of a chapter cannot be removed or made a member.
- A removed member can no longer open the chapter, and their past contributions stay under their name.

## Story 2.6: Organise teams
**Work Item:** NA-24

**Covers:** R3

As a lead, I want teams with a purpose and a coordinator, so that tasks and people have a home.

**Acceptance criteria**
- As a lead, I can create a team with a name and a purpose, and add members and a coordinator.
- Everyone in the chapter can see the teams and who is in them.
- As a member, I can ask to join a team, and a lead or its coordinator accepts.

## Story 2.7: Move around the app
**Work Item:** NA-25

**Covers:** NF9, NF5, R30

As a member, I want the same clear places on my computer and my phone, so that I always know where I am.

**Acceptance criteria**
- On a computer I see a rail with Home, Board, Focus, Rank, Events, Playbooks and Growth; on a phone the same places are in a bottom bar and a More sheet.
- The place I am in is marked, and the browser's back button works everywhere.
- Every place shows a helpful empty state before it has content, saying what will appear and what I can do first.
- A page that is not for my role says so plainly instead of showing an error.

## Story 2.8: Change chapter settings
**Work Item:** NA-26

**Covers:** R1, R17

As a lead, I want to set how our chapter works, so that the app fits us.

**Acceptance criteria**
- As a lead, I can set the chapter's name, time zone, the day the week starts and an accent from the Nucleate palette.
- I can choose how the leaderboard works: everyone with an opt-out (the starting setting), opt-in, or off.
- I can set the XP for small, medium and large tasks.
- Each change is listed in a history with who made it and when.

## Story 2.9: Keep each chapter's data to itself
**Work Item:** NA-27

**Covers:** NF1, NF6

As a member of one chapter, I want to be certain that nobody in another chapter can see or change our work.

**Acceptance criteria**
- Signed in to Alpha, when I change the address to a Beta page I see not found.
- An automated test calls every route and every connector tool as an Alpha lead asking for Beta's records, and is refused every time.
- `pnpm check:isolation` passes, and fails when a route is added that reaches chapter data without checking membership first.
