# nucleate.app epics
**Tracker:** `node scripts/board.mjs` · **Project:** NA

*Source: docs/prds/nucleate-app-prd.md*

## Epic 1: Foundations
**Work Item:** NA-1

**Milestone:** M0
**Covers:** R30 Nucleate identity, NF3 accessibility, NF5 craft, NF10 proof, NF11 maintainability, R25 connector route
**Description:** Everything later stories stand on: one command to run the app with demo data, the Nucleate look as real components, browser tests in two modes, checks on every pull request, a way for the product owner to watch evidence and accept from a phone, and proof that Claude can connect. It comes first because every other story is built and proven with these tools.
**Stories:**
- [Story 1.1: Run the app with one command](../stories/nucleate-app-epic-1-stories.md#story-11-run-the-app-with-one-command) · NA-13
- [Story 1.2: See the Nucleate look on one page](../stories/nucleate-app-epic-1-stories.md#story-12-see-the-nucleate-look-on-one-page) · NA-14
- [Story 1.3: Prove a criterion in a real browser](../stories/nucleate-app-epic-1-stories.md#story-13-prove-a-criterion-in-a-real-browser) · NA-15
- [Story 1.4: Check every pull request](../stories/nucleate-app-epic-1-stories.md#story-14-check-every-pull-request) · NA-16
- [Story 1.5: Watch the evidence and accept from my phone](../stories/nucleate-app-epic-1-stories.md#story-15-watch-the-evidence-and-accept-from-my-phone) · NA-17
- [Story 1.6: Connect Claude to a first tool](../stories/nucleate-app-epic-1-stories.md#story-16-connect-claude-to-a-first-tool) · NA-18

## Epic 2: Chapters, people and access
**Work Item:** NA-2

**Milestone:** M1
**Covers:** R1 chapter workspace, R2 sign-in, R3 roles and teams, R4 profiles, NF1 isolation, NF6 security, NF9 any screen
**Description:** Gives each chapter its own closed workspace with invited members, roles, teams and profiles, and the frame of the app that every later screen sits in. It also proves, by test, that one chapter can never see another's data.
**Stories:**
- [Story 2.1: Sign in with an email link](../stories/nucleate-app-epic-2-stories.md#story-21-sign-in-with-an-email-link) · NA-19
- [Story 2.2: Start a chapter workspace](../stories/nucleate-app-epic-2-stories.md#story-22-start-a-chapter-workspace) · NA-20
- [Story 2.3: Invite members](../stories/nucleate-app-epic-2-stories.md#story-23-invite-members) · NA-21
- [Story 2.4: Set up my profile](../stories/nucleate-app-epic-2-stories.md#story-24-set-up-my-profile) · NA-22
- [Story 2.5: Find people in my chapter](../stories/nucleate-app-epic-2-stories.md#story-25-find-people-in-my-chapter) · NA-23
- [Story 2.6: Organise teams](../stories/nucleate-app-epic-2-stories.md#story-26-organise-teams) · NA-24
- [Story 2.7: Move around the app](../stories/nucleate-app-epic-2-stories.md#story-27-move-around-the-app) · NA-25
- [Story 2.8: Change chapter settings](../stories/nucleate-app-epic-2-stories.md#story-28-change-chapter-settings) · NA-26
- [Story 2.9: Keep each chapter's data to itself](../stories/nucleate-app-epic-2-stories.md#story-29-keep-each-chapters-data-to-itself) · NA-27

## Epic 3: Task board
**Work Item:** NA-3

**Milestone:** M2
**Covers:** R5 clear tasks, R6 claim, submit and review, R7 the board, R8 comments, R9 nudges
**Description:** The core loop of the app: leads publish tasks with a clear finish line, members claim them, do them, submit them and get them reviewed. This is where asynchronous work happens, and what XP, the feed and the record are later built on.
**Stories:**
- [Story 3.1: Create a task with a clear finish line](../stories/nucleate-app-epic-3-stories.md#story-31-create-a-task-with-a-clear-finish-line) · NA-28
- [Story 3.2: See the board](../stories/nucleate-app-epic-3-stories.md#story-32-see-the-board) · NA-29
- [Story 3.3: Claim a task](../stories/nucleate-app-epic-3-stories.md#story-33-claim-a-task) · NA-30
- [Story 3.4: Submit my work](../stories/nucleate-app-epic-3-stories.md#story-34-submit-my-work) · NA-31
- [Story 3.5: Review submitted work](../stories/nucleate-app-epic-3-stories.md#story-35-review-submitted-work) · NA-32
- [Story 3.6: Discuss a task](../stories/nucleate-app-epic-3-stories.md#story-36-discuss-a-task) · NA-33
- [Story 3.7: Get nudged about due and quiet tasks](../stories/nucleate-app-epic-3-stories.md#story-37-get-nudged-about-due-and-quiet-tasks) · NA-34
- [Story 3.8: Start from a template](../stories/nucleate-app-epic-3-stories.md#story-38-start-from-a-template) · NA-35

## Epic 4: Home, feed and notifications
**Work Item:** NA-4

**Milestone:** M3
**Covers:** R10 home and feed, R8 notifications, N9 search
**Description:** Makes finished work visible. The feed replaces the status meeting: what got done, by whom, with a cheer. Home gathers a member's own next steps, and notifications reach them in the app and by email.
**Stories:**
- [Story 4.1: See what the chapter got done](../stories/nucleate-app-epic-4-stories.md#story-41-see-what-the-chapter-got-done) · NA-36
- [Story 4.2: Cheer and comment](../stories/nucleate-app-epic-4-stories.md#story-42-cheer-and-comment) · NA-37
- [Story 4.3: See my Home at a glance](../stories/nucleate-app-epic-4-stories.md#story-43-see-my-home-at-a-glance) · NA-38
- [Story 4.4: Get notifications in the app and by email](../stories/nucleate-app-epic-4-stories.md#story-44-get-notifications-in-the-app-and-by-email) · NA-39
- [Story 4.5: Find anything](../stories/nucleate-app-epic-4-stories.md#story-45-find-anything) · NA-40

## Epic 5: Playbooks and onboarding
**Work Item:** NA-5

**Milestone:** M3
**Covers:** R11 playbooks, R12 onboarding
**Description:** Holds the chapter's know-how where the work is. Playbooks say how things are done here; the onboarding checklist takes a new member from invitation to a first finished task.
**Stories:**
- [Story 5.1: Read playbooks](../stories/nucleate-app-epic-5-stories.md#story-51-read-playbooks) · NA-41
- [Story 5.2: Write and update playbooks](../stories/nucleate-app-epic-5-stories.md#story-52-write-and-update-playbooks) · NA-42
- [Story 5.3: Follow my onboarding checklist](../stories/nucleate-app-epic-5-stories.md#story-53-follow-my-onboarding-checklist) · NA-43
- [Story 5.4: See who needs help getting started](../stories/nucleate-app-epic-5-stories.md#story-54-see-who-needs-help-getting-started) · NA-44

## Epic 6: Events
**Work Item:** NA-6

**Milestone:** M4
**Covers:** R13 events, R14 event crew, NF12 time and language
**Description:** Covers an event from idea to wrap-up: any member can propose one, leads approve it, people sign up, a crew runs it from a checklist with a simple budget, and the wrap-up records what happened.
**Stories:**
- [Story 6.1: See events](../stories/nucleate-app-epic-6-stories.md#story-61-see-events) · NA-45
- [Story 6.2: Propose an event](../stories/nucleate-app-epic-6-stories.md#story-62-propose-an-event) · NA-46
- [Story 6.3: Approve or decline a proposal](../stories/nucleate-app-epic-6-stories.md#story-63-approve-or-decline-a-proposal) · NA-47
- [Story 6.4: Sign up for an event](../stories/nucleate-app-epic-6-stories.md#story-64-sign-up-for-an-event) · NA-48
- [Story 6.5: Run the event as a crew](../stories/nucleate-app-epic-6-stories.md#story-65-run-the-event-as-a-crew) · NA-49
- [Story 6.6: Check people in and wrap up](../stories/nucleate-app-epic-6-stories.md#story-66-check-people-in-and-wrap-up) · NA-50

## Epic 7: Focus sessions
**Work Item:** NA-7

**Milestone:** M5
**Covers:** R15 focus sessions, R18 my week
**Description:** Lets a member sit down, say what they are working on and focus, and see who else is working. Sessions are started and ended by the member. The app never watches what anyone does on their device.
**Stories:**
- [Story 7.1: Start a focus session](../stories/nucleate-app-epic-7-stories.md#story-71-start-a-focus-session) · NA-51
- [Story 7.2: Finish and share a session](../stories/nucleate-app-epic-7-stories.md#story-72-finish-and-share-a-session) · NA-52
- [Story 7.3: See who is working now](../stories/nucleate-app-epic-7-stories.md#story-73-see-who-is-working-now) · NA-53
- [Story 7.4: See my week](../stories/nucleate-app-epic-7-stories.md#story-74-see-my-week) · NA-54

## Epic 8: XP, ranks and perks
**Work Item:** NA-8

**Milestone:** M5
**Covers:** R16 XP, R17 leaderboard and levels, N2 perks
**Description:** The game layer. XP comes mostly from work that someone else reviewed, a weekly board shows the top of the chapter and each person's own neighbourhood, and levels and milestones mark progress over time. Built to motivate volunteers without shaming anyone.
**Stories:**
- [Story 8.1: Earn XP for reviewed work](../stories/nucleate-app-epic-8-stories.md#story-81-earn-xp-for-reviewed-work) · NA-55
- [Story 8.2: See the weekly leaderboard](../stories/nucleate-app-epic-8-stories.md#story-82-see-the-weekly-leaderboard) · NA-56
- [Story 8.3: See my level, streak and milestones](../stories/nucleate-app-epic-8-stories.md#story-83-see-my-level-streak-and-milestones) · NA-57
- [Story 8.4: Run a season](../stories/nucleate-app-epic-8-stories.md#story-84-run-a-season) · NA-58
- [Story 8.5: Offer perks](../stories/nucleate-app-epic-8-stories.md#story-85-offer-perks) · NA-59

## Epic 9: Growth
**Work Item:** NA-9

**Milestone:** M6
**Covers:** R19 my record, R20 goals and 1:1s, R21 opportunities
**Description:** What members take with them: a record of what they did that exports for a CV, goals for the season, shared 1:1 notes with a lead, and a board of opportunities.
**Stories:**
- [Story 9.1: Keep my record](../stories/nucleate-app-epic-9-stories.md#story-91-keep-my-record) · NA-60
- [Story 9.2: Set goals](../stories/nucleate-app-epic-9-stories.md#story-92-set-goals) · NA-61
- [Story 9.3: Hold 1:1s](../stories/nucleate-app-epic-9-stories.md#story-93-hold-11s) · NA-62
- [Story 9.4: Share opportunities](../stories/nucleate-app-epic-9-stories.md#story-94-share-opportunities) · NA-63

## Epic 10: Leading the chapter
**Work Item:** NA-10

**Milestone:** M6
**Covers:** R22 feedback, R23 chapter health, R24 partners
**Description:** Tools for the people running the chapter: feedback on the app itself, a small set of honest numbers about the chapter's health, and a pipeline for sponsors and partners, since funding is what keeps a chapter alive.
**Stories:**
- [Story 10.1: Send feedback about the app](../stories/nucleate-app-epic-10-stories.md#story-101-send-feedback-about-the-app) · NA-64
- [Story 10.2: Handle feedback](../stories/nucleate-app-epic-10-stories.md#story-102-handle-feedback) · NA-65
- [Story 10.3: See chapter health](../stories/nucleate-app-epic-10-stories.md#story-103-see-chapter-health) · NA-66
- [Story 10.4: Track partners and sponsors](../stories/nucleate-app-epic-10-stories.md#story-104-track-partners-and-sponsors) · NA-67
- [Story 10.5: Keep promises to partners](../stories/nucleate-app-epic-10-stories.md#story-105-keep-promises-to-partners) · NA-68

## Epic 11: Claude and integrations
**Work Item:** NA-11

**Milestone:** M7
**Covers:** R25 Claude connector, R5 file links, N3 Slack updates, N4 imports
**Description:** Brings the chapter's context into each member's own Claude account through a connector, and links the app to the tools the chapter already uses without holding anyone's passwords or tokens for them.
**Stories:**
- [Story 11.1: Use my chapter's context in Claude](../stories/nucleate-app-epic-11-stories.md#story-111-use-my-chapters-context-in-claude) · NA-69
- [Story 11.2: Act on tasks from Claude](../stories/nucleate-app-epic-11-stories.md#story-112-act-on-tasks-from-claude) · NA-70
- [Story 11.3: Connect Claude from the app](../stories/nucleate-app-epic-11-stories.md#story-113-connect-claude-from-the-app) · NA-71
- [Story 11.4: Post chapter updates to Slack](../stories/nucleate-app-epic-11-stories.md#story-114-post-chapter-updates-to-slack) · NA-72
- [Story 11.5: Bring in members and past events](../stories/nucleate-app-epic-11-stories.md#story-115-bring-in-members-and-past-events) · NA-73
- [Story 11.6: Attach files by link](../stories/nucleate-app-epic-11-stories.md#story-116-attach-files-by-link) · NA-74

## Epic 12: Install, release and trust
**Work Item:** NA-12

**Milestone:** M8
**Covers:** R26 installable app, R27 release email, R28 my data, R29 new chapter, NF2 privacy, NF3 accessibility, NF4 performance, NF6 security, NF7 resilience, NF8 clear writing, N8 command palette
**Description:** Turns a working app into one people can rely on: it installs, survives a weak connection, tells people what changed, respects their data, is accessible and fast, has been attacked by a reviewer, and can be adopted by another chapter from a guide.
**Stories:**
- [Story 12.1: Install the app](../stories/nucleate-app-epic-12-stories.md#story-121-install-the-app) · NA-75
- [Story 12.2: Keep working on a weak connection](../stories/nucleate-app-epic-12-stories.md#story-122-keep-working-on-a-weak-connection) · NA-76
- [Story 12.3: See what is new](../stories/nucleate-app-epic-12-stories.md#story-123-see-what-is-new) · NA-77
- [Story 12.4: Take my data with me or delete it](../stories/nucleate-app-epic-12-stories.md#story-124-take-my-data-with-me-or-delete-it) · NA-78
- [Story 12.5: Set up a new chapter in 30 minutes](../stories/nucleate-app-epic-12-stories.md#story-125-set-up-a-new-chapter-in-30-minutes) · NA-79
- [Story 12.6: Use every screen with a keyboard and a screen reader](../stories/nucleate-app-epic-12-stories.md#story-126-use-every-screen-with-a-keyboard-and-a-screen-reader) · NA-80
- [Story 12.7: Stay fast on a mid-range phone](../stories/nucleate-app-epic-12-stories.md#story-127-stay-fast-on-a-mid-range-phone) · NA-81
- [Story 12.8: Be safe by default](../stories/nucleate-app-epic-12-stories.md#story-128-be-safe-by-default) · NA-82
- [Story 12.9: Do anything from the keyboard](../stories/nucleate-app-epic-12-stories.md#story-129-do-anything-from-the-keyboard) · NA-83
- [Story 12.10: Pilot with a demo chapter](../stories/nucleate-app-epic-12-stories.md#story-1210-pilot-with-a-demo-chapter) · NA-84
