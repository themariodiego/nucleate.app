# nucleate.app: product requirements

Version 1.0 · 19 November 2026 · Product owner: Mario Alzamora Fernández, co-managing director, Nucleate Denmark

This document says what nucleate.app is for and what it must do. The epics in `docs/epics/` and the stories in `docs/stories/` deliver it. Every story names the requirements it covers by ID.

## 1. Summary

nucleate.app is the place where a Nucleate chapter's volunteer team works. A lead publishes a task that says why it matters and what done looks like. A member claims it, does it, submits it and gets it reviewed. Finished work shows up in a feed, earns XP and lands in the member's own record. Around that loop sit the things a chapter needs to run itself without constant meetings: playbooks, onboarding, events, focus sessions, a weekly leaderboard, growth tools, a partners pipeline, and a connector that brings the chapter's context into each member's own Claude account.

Any chapter can adopt it. Each chapter gets its own closed workspace: its own members, tasks, points, playbooks and settings. Nothing is shared or visible across chapters.

## 2. Why

Nucleate Denmark restarts in November 2026 as an Associate chapter. It has about 15 volunteers with studies and jobs, no core grant, and three co-managing directors whose time is the bottleneck. Work is spread across Slack, Google Drive and Airtable, and most coordination happens in meetings or direct messages. Three things follow.

1. **Work has to be asynchronous.** People contribute in small windows. A task must be clear enough to finish without asking anyone.
2. **Volunteers stay when the work is visible and useful to them.** They need to see that their work mattered, and to leave with something they can put on a CV.
3. **The chapter has to fund itself.** Sponsors and partners need an owner, a next step and kept promises.

The app is built for Nucleate Denmark first and piloted there. It is designed so another chapter can start its own workspace from a guide.

## 3. Who uses it

| Role | Who | What they do in the app |
| --- | --- | --- |
| Member | Every volunteer | Claim and finish tasks, focus, read playbooks, sign up for and propose events, keep their record and goals |
| Coordinator | Leads a team (for example events or partnerships) | Publish tasks for their team, review work, own playbooks |
| Lead | The chapter's managing directors | Everything a coordinator does, plus members, teams, settings, proposals, chapter health, partners |
| Operator | Whoever runs the deployment | Creates a chapter workspace and invites its first lead. Cannot read any chapter's content |

## 4. What good looks like

Proposed targets for a four-week pilot with Nucleate Denmark. They are the product owner's to confirm.

- 80% of invited members finish onboarding within 14 days.
- A published task is claimed within three days (median).
- Submitted work is reviewed within 48 hours (median).
- At least 60% of members finish one task or more per month.
- The leads replace at least one recurring status meeting with the feed and the weekly digest.
- Every member can export a record of what they did.

## 5. Product principles

1. **Clear before clever.** A task without a finish line cannot be published. Every screen says what it is for in one line.
2. **Finished work counts most.** XP comes mainly from work someone else reviewed. Hours are a personal measure, never a ranking.
3. **Each chapter on its own.** No cross-chapter view, ranking or sharing. The database enforces it.
4. **Private by default.** A member's focus time, goals, record and 1:1 notes are theirs. The app never watches what people do on their devices.
5. **Calm.** White space, one main action per screen, plain words, slow soft motion. Encouraging, never shaming.
6. **Fits around the tools people have.** Slack stays the place for chat. Files stay in Drive. Claude stays in each member's own account. The app links to them; it does not replace them or hold their passwords.
7. **Small on purpose.** If a feature is not finished to the standard in `docs/ENGINEERING.md`, it is cut, not shipped half done.

## 6. Requirements

<!-- requirements:start -->
### Must have

| ID | Requirement | What it means |
| --- | --- | --- |
| R1 | Chapter workspace | Each chapter has its own closed workspace. Members see their chapter and nothing else. |
| R2 | Invite-only sign-in | People sign in with a link sent to their email, and only if a lead invited them. |
| R3 | Roles and teams | Lead, coordinator and member roles; teams inside a chapter. |
| R4 | Profiles and people | A profile for each member and a directory of the chapter. |
| R5 | Clear tasks | Leads and coordinators publish tasks that say why they matter and what done looks like. |
| R6 | Claim, submit, review | Members claim tasks, submit their work and get it reviewed by someone else. |
| R7 | The board | A board of Open, In progress, In review and Done that updates live. |
| R8 | Comments and notifications | Comments with mentions; notifications in the app and by email. |
| R9 | Nudges | Reminders for due tasks and a check on tasks that have gone quiet. |
| R10 | Home and feed | A home screen with a feed of what the chapter got done, with cheers and comments. |
| R11 | Playbooks | How-to guides (SOPs) that are easy to read, search, write and keep current. |
| R12 | Onboarding | A checklist that takes a new member to their first finished task. |
| R13 | Events | List, propose, approve and sign up for events, with a calendar file. |
| R14 | Event crew | Crew roles, event tasks, budget lines, check-in and a wrap-up. |
| R15 | Focus sessions | One-click focus sessions tied to a task, and a view of who is working now. |
| R16 | XP from finished work | A points ledger where reviewed work counts most; seasons. |
| R17 | Leaderboard and levels | A weekly chapter leaderboard, levels, a weekly streak and milestones. |
| R18 | My week | A personal weekly goal and a view of my own week. |
| R19 | My record | A record of each member's contributions that exports for a CV. |
| R20 | Goals and 1:1s | Personal goals for the season and shared 1:1 notes with a lead. |
| R21 | Opportunities | A place to share jobs, internships, grants and courses. |
| R22 | Feedback | A feedback button on every screen and an inbox for leads. |
| R23 | Chapter health | Numbers that tell leads how the chapter is doing, without ranking people. |
| R24 | Partners | A pipeline for sponsors and partners: stage, owner, next step, promises and renewals. |
| R25 | Claude connector | Members add nucleate.app to their own Claude account and work with their chapter's context. |
| R26 | Installable app | Installs on Windows, Mac, Android and iPhone; updates itself; says what is new. |
| R27 | Release email | Release notes by email to members who opted in. |
| R28 | My data | Each member can export or delete their data; a lead can export the chapter. |
| R29 | New chapter in 30 minutes | Another chapter can start its own workspace from a guide in half an hour. |
| R30 | Nucleate identity | Nucleate logo, typeface and palette in a calm, card-based style. |

### Nice to have

| ID | Requirement | What it means |
| --- | --- | --- |
| N2 | Perks | A list of perks and how to qualify. |
| N3 | Slack updates | Chapter updates posted to a Slack channel through a webhook. |
| N4 | Imports | Bring in members and past events from a spreadsheet file. |
| N8 | Command palette | Jump anywhere or start anything from the keyboard. |
| N9 | Search | One search box across tasks, playbooks, events and people. |

### Non-functional (these apply to every story)

| ID | Requirement | What it means |
| --- | --- | --- |
| NF1 | Isolation | No read or write across chapters. Enforced by the database and tested for every table and every connector tool. |
| NF2 | Privacy | EU hosting, the least data needed, no tracking of what people do on their devices, clear retention. |
| NF3 | Accessibility | WCAG 2.2 AA: keyboard, contrast, focus, reduced motion. |
| NF4 | Performance | Budgets for load, response to input and download size, measured on a mid-range phone. |
| NF5 | Craft | Every screen has designed loading, empty and error states; no layout jumps; motion follows the spec. |
| NF6 | Security | Permissions checked in the database, validated input, rate limits, an audit history, no secrets in the repository. |
| NF7 | Resilience | Actions show at once and roll back cleanly; the app opens offline; nothing typed is lost. |
| NF8 | Clear writing | Plain English, short sentences, sentence case, the same word for the same thing everywhere. |
| NF9 | Any screen | Works from a 360 pixel phone to a 1440 pixel desktop. |
| NF10 | Proof | Every acceptance criterion has a browser test and an evidence video. |
| NF11 | Maintainability | Strict types, small changes, one command to run, documentation that matches the code. |
| NF12 | Time and language | Dates in each person's time zone; all interface text in one catalogue, ready for translation. |
<!-- requirements:end -->

## 7. Not in this build

- Chat. Slack already does it.
- A design studio for marketing material. A brand page with assets and links covers the need.
- The app holding members' Google, Slack or Gmail access. Members reach those through their own Claude connectors.
- An assistant inside the app that runs on an API key. The connector comes first; this can follow once usage and cost are known.
- App store apps and a native desktop wrapper. The installable web app covers Windows, Mac, Android and iPhone.
- Anything across chapters: shared playbooks, network leaderboards, an HQ view.
- Focus rooms (scheduled sessions together) and a team leaderboard. Both wait for the pilot to show they are wanted.
- Payments and accounting. Event budgets record planned and spent amounts only.
- Public pages. Everything is behind sign-in.

## 8. How one task flows through the app

1. A coordinator publishes "Book the venue for the January meetup" from a template, with what done looks like, a due date and a linked playbook.
2. It appears on the board and in the weekly digest. A member opens it on their phone and claims it.
3. The member starts a 50-minute focus session on it, asks Claude (which can read the task and the playbook through the connector) to draft the email to the venue, and finishes.
4. They submit with a note and a link to the confirmation. The coordinator approves it the next morning.
5. The feed shows it, teammates cheer, the member gets XP, and the line "Booked the venue for a 60-person meetup" is added to their record.

## 9. From the brainstorm to the backlog

So that nothing said on 18 November is lost. "Decision" points to `DECISIONS.md`.

| Said in the brainstorm | Where it went |
| --- | --- |
| A place where the team works, mostly asynchronously, with things done the right way | R5 to R10, the task loop and the feed |
| Onboarding documents and SOPs | R11 playbooks, R12 onboarding |
| A job board where members take up tasks the leads delegate; Kanban | R5, R6, R7 |
| Gamified like Promethee: deep-work sessions, rankings, points linked to work done | R15 to R18, `docs/GAMIFICATION.md` |
| An AI chat linked to their Claude account with the right context | R25, the connector. Decision: no assistant inside the app in this build |
| Connected to Google Drive, Gmail, Slack and Airtable | Links (R5), Slack updates (N3), file import (N4). Decision: "How members reach their other tools" |
| A feedback button and form | R22 |
| A section for career development | R19 my record, R20 goals and 1:1s, R21 opportunities |
| Events: list, propose, sign up, leadership training | R13, R14. Training is a kind of event |
| Maybe a design platform for marketing | Not in this build. Decision P10 |
| Minimalistic, simple, easy to use, clear writing | R30, NF5, NF8, `docs/DESIGN.md` |
| Hosted on GitHub | Code, checks and releases on GitHub. The app runs on Cloudflare |
| Windows, Mac, iOS and Android | R26, an installable web app. Decision T4 |
| Version updates, releases announced by email | R26, R27 |
| A sponsor programme: lead lists, outreach, renewals, keeping sponsors informed | R24 partners |
| Event budgets approved by a lead | R13, R14: budget estimate, second approval over the limit, planned and spent |
| A perks programme, better perks for better work | N2 |
| 1:1s on professional goals; help finding student and full-time jobs | R20, R21 |
| Recording tasks so they can go on a CV | R19 |
| Clear KPIs for the leadership | R23 chapter health |
| Work that is easy and clear for the team | Principle 1; a task cannot be published without what done looks like |
| Agents for whatever makes sense | The connector today. Scheduled agents can follow once the pilot shows where |

## 10. Sources

- Product owner's brainstorm, 18 November 2026.
- Zartis "Claude Code Workshop", Copenhagen, 18 November 2026 (the build method).
- Promethee desktop app, version 1.4.2, looked at on 19 November 2026 (what to take and what to leave is in `docs/GAMIFICATION.md`).
- Nucleate Brand Guidelines, version 1.0 (summarised in `docs/DESIGN.md`).
- Decisions and their reasons: `DECISIONS.md`.
