# Focus, XP and ranks

The product owner asked for the app to be gamified "like Promethee": focus sessions, rankings between members, points linked to work done. This page says what we take from Promethee, what we leave, and the exact rules. Every number here is a chapter setting with the default shown. Since story 2.8 a lead can set three of them on the chapter's settings page, the XP of a small, a medium and a large task, with the leaderboard's setting and the first day of the week; a larger task never earns less than a smaller one there, equal allowed; they are kept and shown there, and since story 3.5 an approved task credits whoever did it the XP its size has there at that moment. The weekly board is Epic 8's. The other numbers are not settings yet.

## What Promethee does (version 1.4.2, looked at on 19 November 2026)

- A composer at the top of the feed: "What are you working on?" and Start session. A count of people focusing now. A daily goal bar.
- A feed of finished sessions with length, XP, likes and comments.
- A panel for today's focus time, a streak in days and friends who are working now.
- A leaderboard with seasons and leagues. It shows the top ten, then skips to your own place and your neighbours. It ranks on hours and a "focus rate".
- Guilds: a space for a group with its own feed, leaderboard, members and analytics. The guild board ranks on the members' median hours and needs a minimum number of active members.
- Tasks as a simple list tied to sessions.
- Analytics: a weekly goal in hours, a bar per day, last week for comparison.
- A "What's new in this version" line at the top of the feed.

## What we take

| From Promethee | In nucleate.app |
| --- | --- |
| "What are you working on?" and one-click start | The first thing on Home. The member's own tasks are offered as answers |
| Feed of finished sessions | The chapter feed: approved tasks, shared sessions, events. It replaces the status meeting |
| Working now | A live list of who in the chapter is in a session |
| Top ten, then my own neighbourhood | The same. Nobody ever sees themselves at the bottom of a long list |
| Weekly reset and seasons | The same |
| A guild as a closed space | The chapter is the space. Each chapter stands alone |
| Weekly goal and a bar per day | "My week", with a goal the member sets for themselves |
| What's new line | The same, for each release |

## What we leave, and why

| Promethee | Why not here |
| --- | --- |
| Ranking on hours | Volunteers have studies and jobs. Hours measure spare time, not contribution. We rank on XP that comes mostly from finished, reviewed work |
| Daily streaks, 8 hours a day, 40 hours a week | That is a full-time builder's rhythm. We use weekly streaks and a weekly goal that starts at two hours |
| Measuring what you do on your computer | The app never watches a device. A session starts and ends when the member says so |
| A global board of everyone | Each chapter sees only itself |
| Leagues | Levels do the same job with less to explain. Leagues can come later if the pilot asks for them |
| Chat and rooms | Slack already does it |
| A dark, competitive tone | The Nucleate look is light and calm, and the wording encourages |

## XP rules

XP is an append-only ledger. Nothing is ever edited; a correction is a new entry with a reason. The ledger is built (story 3.5, `xp_ledger` in each chapter's store): one entry for each award, never a running total, and a member's XP is the sum of their entries. Of the rows below, the three task sizes, onboarding, the fast review and event crew awards are built, and since story 8.1 focus time and a lead's correction; the first version of a playbook comes with its epic. A member's XP is never shown without what earned it: Home lists their own awards, each with its kind and task ("5 XP for a fast review of “…”."), beside their total, and leads to their XP history, which has every entry with when it was earned. The rules that are numbers of their own are in `packages/shared/src/xp.ts` and `packages/shared/src/xp-history.ts`, which the store reads.

| Event | XP | Notes |
| --- | --- | --- |
| Task approved, small | 10 | |
| Task approved, medium | 25 | |
| Task approved, large | 50 | |
| Onboarding finished | 30 | Once |
| Event crewed and wrapped up | 15 | Once per event for each distinct crew role holder, when its owner publishes the wrap-up. Home links each award to its event. |
| Playbook published (first version) | 20 | To its author |
| Review done within 48 hours | 5 | To the reviewer. Rewards fast feedback. Within 48 hours of the submission it answers; approving and asking for changes both count, since both are the feedback; a task earns a reviewer this once, so a send-back and the approval that follows it earn 5, not 10 (story 3.5) |
| Focus time | 1 per 10 minutes | At most 6 a day, so one hour counts and more does not add XP |
| Correction by a lead | any | Needs a reason. Visible to the member |

The point of the caps: one medium task is worth more than four days of maximum focus XP. Finished work always wins.

As built in story 8.1:

- **Focus time.** XP is given when a recorded session ends, by the server's clock, and for the day's focus time, not for the session alone: a day's XP is one for each whole ten minutes of the sessions that ended on it, six at most, and the end of a session adds what the day has earned since the entry before. So 25 minutes and 25 minutes more are 2 XP and then 3, which is the 5 XP of fifty minutes, and one hour counts however it was split. A day is the chapter's own, by its clock, and a session counts for XP on the day it ended; "My week" shows a session's time on the day it started and its XP on the day of the award, as it does a task's. A session under five minutes is not recorded and earns nothing; one stopped after four hours earns by its member's answer, and never more than the day's six. Sessions recorded before story 8.1 earned nothing and are given nothing afterwards. Question Q110 asks whether these stand.
- **XP history.** `/<chapter>/xp`, a member's own page, which Home's line of their XP leads to: their total, the rule for focus time in one sentence, and every entry of their ledger, newest first, fifty at a time, each as a sentence with what earned it and when. It is told to nobody else, a lead included: its address names nobody. Question Q112 asks where it stands and what Home keeps beside it.
- **A lead's correction.** On People, Change for a member has "Correct XP", which leads to a page of its own: add or take away, a whole number from 1 to 500, and a reason of one line, which is needed. The member reads who made it and why on Home and in their XP history ("Greta Example took away 10 XP: “Approved twice by mistake”."). A correction is an entry like any other and is never changed: a wrong one is corrected by another. A lead does not correct their own XP (the one permissions function), a removed member is corrected no more, and no notification is sent. What a lead takes away is taken whatever the member holds, so a member's XP can be under nought: a refusal at "more than they have" would tell a lead about a total that is the member's alone (`docs/SECURITY_PRIVACY.md`, section 4). The member then reads their total with a minus sign on Home and in their history ("You have −5 XP."), never in red, and the entries say why. Each correction is also listed in the chapter's history on the settings page, which its leads read: who made it, whose XP, how much and why. No lead sees a member's XP history, which holds their focus time's entries. Question Q111 asks whether these stand.

Not rewarded, on purpose: comments, cheers, sign-ins, inviting people. Rewarding those invites noise.

## The weekly board

- Ranks members by XP earned since the chapter's first day of the week, in the chapter's time zone.
- Shows the top ten, then the viewer's own place with the one above and the one below.
- Equal XP shares a place.
- Resets weekly. Last week's final board stays viewable.
- A season board does the same over the season's dates.
- **Starting setting: everyone, with an opt-out** (the product owner's choice for Nucleate Denmark). A lead can change it to opt-in or off. A member who opts out is not listed, takes no place, and still sees their own numbers.
- Members who joined in the last 14 days are marked "new" rather than compared.

As built in story 8.2 (`/<chapter>/rank`, the place Rank): a week's XP is what the ledger holds of that week of the kinds Rank counts, named one by one (`rankedXpKinds`), which leave out focus time's, the member's alone, so that no sum of public awards tells anybody a member's focus time; a correction counts, since it corrects an award, and so a reader of Rank can work out a listed member's corrections of a week (question Q113). Equal XP shares a place and the next takes the place after all who share it (1st, 1st, 3rd). A place is taken by XP above nought: a week at nought, or under it after a correction, takes none and is last nowhere, and the member reads their own figure ("−10"). The top ten is every place up to the tenth, so people who share it are all there; then, after a gap and under the words "Around your place", the member with the one just above and the one just below, where those are not among the ten. Last week's board is not kept final, as the rule above has it: it is read from the ledger as it stands, by the chapter's settings as they stand, so a change of the week's first day or of the time zone redraws it, and nobody who left Rank since is on it. A member's choice is on Rank itself, "Show me" or "Leave me off", under the chapter's setting; where it is off there is no choice, and every member reads their own XP alone. Not built: the 14-day "new" mark, which no criterion of the story names. Question Q113 asks whether these stand.

As built in story 8.4 (Rank's third tab, Season): a lead starts a season with a name, one line of 40 letters at most, and a first and a last day on the chapter's calendar, the first today or later and the last a year at most after it, on a page of its own that the Season tab leads to (`/<chapter>/seasons/new`); one season at a time, so a season can be set to begin later, and no other starts until it has ended. It counts XP from its first day, or from the moment it was started where that is later, until its last day is over, or until a lead ends it sooner, which Rank asks first, since it cannot be undone. Its board is the weekly board's, over the season: the same kinds of XP (`rankedXpKinds`, never focus time's), the same members (`listedOnRank`), the same places. The next season starts at nought, as it counts nothing from before it began; a level is read from all the XP a member holds and carries on. An ended season's board is final: it is read from the ledger between the season's two moments, kept as it started, and nothing can be added between moments that have passed, so XP earned later, days that pass and a new time zone leave it as it ended. Who is on it is who is on Rank now: a member who leaves Rank or is removed is not on it, and leaves no gap (question Q120). The Season tab shows the newest season, and a menu chooses any earlier one. Nobody is told by a notification. Questions Q119 to Q121 ask whether these stand.

## Levels, streaks and milestones

- **Level** comes from all XP ever earned and never goes down. Since story 8.1 a lead's correction can take a total down, and under nought: story 8.3 decided what a level reads then (below, and question Q116). Thresholds: 0, 50, 150, 300, 500, 800, 1200, 1700, 2300, 3000. A profile shows the level and the distance to the next.
- **Streak** counts weeks in a row with at least one approved task or one session of 25 minutes or more. A missed week sets it to zero without any message.
- **Milestones** are a small fixed set: first task, first event crewed, onboarding finished, ten tasks, first playbook, first review. No more are added without the product owner.

As built in story 8.3 (a card "Your progress" on the member's own profile, `/<chapter>/profile`, under the form; the rules in `packages/shared/src/progress.ts`, the reading in `apps/worker/src/chapter/progress.ts`): all three are told to the member alone, a lead included, and the card says so; the person's page others read shows none of it (question Q115). The level is read from the total the member reads on Home, every kind of XP with focus time's and a lead's corrections: ordinary use never takes it down, a correction can, and a total at nought or under it is level 1 with the whole way to level 2 said ("60 XP to level 2." at −10); at 3000 and over, level 10 says "You reached the top level." (Q116). A week of the streak is the chapter's, as Rank and "My week" count it, with a task approved in it or a session of 25 minutes worked or more started in it; this week is not missed until it ends, so the streak runs to last week until something counts this week; the card says "This week counts.", "A task or a 25-minute session this week keeps it going." or, at nought, "… starts one.", and nothing of a streak that ended (Q117). The milestones are the story's five, each read from what earned it: a first task and ten tasks from the member's approved tasks in the ledger, a first event crewed from the crew award a wrap-up gives, onboarding from its award, and a first playbook from a playbook whose first version the member published (story 5.2); "first review" is not built, as the story does not name it (Q118). Nothing is kept for any of them: the card reads them when it is opened.

## Focus sessions

- Lengths: 25, 50, 90 minutes, or open. The server keeps the start time, so a reload or another device shows the right time.
- As built in story 7.1: one session a member at a time, on their own words or on a task they hold in progress. A session with a length counts down and is complete at its length; one with no limit counts up. A paused session counts nothing, however long it is paused. Question Q95 asks whether these two stand.
- A session ends with one line on what got done. Sharing it to the feed is the member's choice each time, with the last choice remembered.
- As built in story 7.2: End asks first, and the session goes on until End session is pressed; Keep going leads back. The line is needed to end a session that is recorded. A shared session shows the chapter the line, what the session was on and how long it was worked. A session under five minutes is told so before it ends, is asked nothing and leaves nothing. Questions Q100 to Q102 ask whether these stand. Since story 8.1 a recorded session earns XP for focus time by the day's rule (above).
- Under five minutes: not recorded. Left running: stopped at four hours, and the member is asked how long they really worked. The answer is a quarter of an hour from nought to four hours, and it is what the session keeps as worked.
- A member's focus time is private. Others see only that someone is working now (unless hidden) and the sessions that person chose to share.
- As built in story 7.3: "Working now" is on the Focus place, under the form. It lists who else in the chapter is in a session that counts at that moment, with what they are working on and no time: a paused session, one whose time is up and one stopped after four hours are not listed. A member is listed until they choose "Only you" under "Who sees that you are in a session" on their profile; hidden, they are told to nobody, a lead included, and their sessions are kept and recorded as before. The form says under its field who will see the words. Questions Q103 to Q105 ask whether these stand.

- As built in story 7.4: "My week" is a page of its own, which the Focus place leads to. The weekly focus goal is whole hours from 1 to 40, two until the member sets another, chosen from a menu and saved as it is chosen; it is one standing goal. The page shows the focus time of this week against it, and what is left of it or "You reached your goal this week.", and then this week and last week day by day: focus time, tasks done and XP, with each week's total. A week is the chapter's own, from the day its weeks start on, by its clock. A session counts on the day it started; a task and XP on the day of the award. XP is what the ledger holds: since story 8.1 that includes focus time's XP, on the day of its award, and a lead's correction, which can make a day's XP less than nought. Nobody else is told a member's goal, week or focus time, a lead included. Questions Q106 to Q108 ask whether these stand.

## Perks

A lead lists perks with what each is and how to qualify: by role, or by XP in the current season. A member who qualifies asks for the perk and a lead confirms. The app records it. It does not hand out anything by itself.

As built in story 8.5 (`/<chapter>/perks`, which a link on Rank leads to; the rules in `packages/shared/src/perks.ts`, the store's in `apps/worker/src/chapter/perks.ts`): a perk has a name of one line of 60 letters, what it is in one line of 200, and one rule. By role, it is for whoever holds the very role it names: a lead does not qualify for a perk for coordinators. By season XP, a whole number from 1 to 10000, it is for whoever has that much XP in the season that runs, counted as Rank counts a season (`rankedXpKinds`, never focus time's, a lead's corrections included); while no season runs, one to come included, nobody qualifies. Every member reads every perk, newest first, and where they stand with each: "You qualify." with "Ask for it", their own figure against one they do not reach yet ("You have 60 of 200 XP this season."), or their request and who confirmed it. A request is checked against the rule when it is made, once for each member and perk; a lead confirms another member's, never their own, asked first, and once. The leads read the requests on Perks, newest first; a member reads their own alone. Nobody is told by a notification, and nobody declines or withdraws. A perk cannot be changed or taken away yet. Questions Q122 to Q124 ask whether these stand.

## Guardrails

- No ranking of individuals on the leads' health page.
- No notification that compares a member with someone else.
- No public shaming mechanics: no last place, no "lost streak" banner, no red numbers.
- Every rule on this page is visible to members on a "How XP works" page, in the same plain words.
