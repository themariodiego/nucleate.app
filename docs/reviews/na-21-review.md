# Review: NA-21, story 2.3, invite members

Base `cee05a2`, branch `story/na-21`. The builder stopped at the size cap with the groundwork built; one branch, reviewed in two passes, the first while the rest was being built.

## First pass: the groundwork, as it stood at `390ff38`

`packages/shared`: `permissions.ts` (`can(actor, 'invite')`, one table) and `invitation.ts` (the schemas, at most 50 people a request, the refusals `member`, `invited`, `address`); the chapter store's `invite`, `invitationsFor`, `cancelInvitations`; the directory's `invitation_id` (migration `0007`). 562 handwritten lines. Read from git objects by a reviewer who did not see the build.

**Verdict: two must-fix, both small and both in the store; taken by the builder while the second part is built, not a formal return.**

### What this part holds for each criterion

- AC1: `inviteSchema` takes 1 to 50 people, each address in the one email form, each once after normalising, each with one of the three roles (`packages/shared/src/invitation.test.ts:8-32`). The store's `invite` is one transaction that names every refused address in the order asked and writes nothing (`apps/worker/src/chapter/chapter-store.test.ts:145`). Not held: the store itself bounds nothing, and says `member` only when the caller hands it the directory's user id.
- AC2: `invitationsFor` (id, email, role, createdAt; no token and no hash, the store has neither) and `cancelInvitations`, both for a lead only and only in the store they are called on; the directory's row carries the store's id, unique.
- AC3: the 14 days rest on one thing, the directory row's `expires_at` (`apps/worker/src/auth/invitation.ts:9, :28, :53`). An expired invitation keeps its store row, so it can be listed. From the store alone, pending and expired are the same row; cancelled is no row.
- AC4: `can(actor, 'invite')` is the only role decision in the shared package, the Worker and the web app at this commit. It is a table, tested as a table against every role; a role not listed gets no. The store's three methods ask it first.

### Must-fix

1. `apps/worker/src/chapter/chapter-store.ts:158` (with `:88`) — "A cancelled invitation makes nobody a member, whatever link is still out: `join` finds none" is untrue once the same address is invited again: `join` finds an invitation by email alone, so the cancelled invitation's link opens the new one, with the new role, for as long as its directory row is there, and at this commit nothing removes that row. The test (`chapter-store.test.ts:155`) tries only the case without a second invitation. Right: `join` is handed the directory row's `invitationId` and takes only the store row with that id and email (email alone only for a row with no id, which story 2.2 left on developers' machines). Test: cancel, invite the address again; the cancelled id joins nobody and the new one does. That makes the store the truth whatever the directory still holds.
2. `chapter-store.ts:144` (order at `:148`; promised again at `packages/shared/src/invitation.ts:39`) — "newest first" has no test: remove `orderBy` and everything stays green. Right: two invitations at two times, and two at one time, asserted in order.

### Should-fix, to take with the second part

- `chapter-store.ts:125` (parameter at `:112`) — `member` is refused only when the caller hands a `userId`; with it left out a member is invited again and that row never goes. `userId?` makes forgetting silent. Right: a required `userId: string | undefined`, and a test of the address the directory does not know.
- `chapter-store.ts:161` — `cancelInvitations` answers a count, so a route handed several ids cannot know which directory rows to remove. Right: answer the ids it cancelled.
- `chapter-store.ts:139` — the rollback is not tried: a list with one address twice, handed straight to the store, should reject and leave `invitationsFor` unchanged.
- `chapter-store.test.ts:131` — the test says "a coordinator, a member" but never shows that the two joined in those roles.
- `packages/shared/src/invitation.ts:55` — "signed in … for somebody who is in no other chapter" is not what Q52 says ("a known email … asks for the usual sign-in"). A person the directory knows who is in no chapter falls between the two. One rule, written the same in the comment and in Q52's "Meanwhile".

### The second part must not get wrong

1. **Who and where.** Routes go under `/api/c/:chapter` behind `signedIn, inChapter` (`apps/worker/src/api/api.ts:31`). The actor is `c.var.userId`, the store is `chapterStore(c.env, c.var.chapter.id)`. Nothing of `people[].userId`, `barred`, `now` or a role comes from the request. Each new route is in the isolation walk. Invite and resend write the outbox, so they answer in the local app only; the page needs words for where they do not.
2. **Every directory statement about an invitation named by id** (read for days left, delete for cancel, replace for resend) carries `chapter_id = c.var.chapter.id`, and only for an id the store has just answered for. An id from the request must never reach the directory on its own: `invitation_id` is unique across all chapters, so that would be a way across.
3. **No role is read outside `can`.** A route calls the store's method and turns `undefined` into the refusal; it never looks at `member.role`. A screen calls `can(me.member, 'invite')` only to leave out the entry and to show the "not for your role" page. Resend has no store method: it must pass through one that asks `can` before the directory is touched, or it is the one route that decides for itself.
4. **Only `inviteSchema`'s output goes to the store.** The store compares exact strings. The directory lookup of `users.email`, the demo people's addresses and `barred` must use that same parsed form.
5. **`userId` for every asked address the directory knows**, looked up for those addresses only. Do not create a `users` row when inviting: `sendLink` sends a sign-in link to any email the directory knows (`auth/sign-in.ts:28`), and Q52's "known email" would become everybody invited.
6. **What a lead can learn.** Only `invited`, or `refused` with `member`, `invited`, `address`. `member` comes from the store alone, so an account elsewhere is invisible; keep status, shape and answer free of any directory error or user id. Answer the pending list with the fields of `pendingInvitationsSchema` only.
7. **A malformed address or a duplicate fails `inviteSchema` whole and names no address.** The screen must say which pasted line is wrong and merge duplicates after the same normalising, before it sends; a bare 400 must never be what a lead gets for a pasted list.
8. **All or nobody across both halves:** store first, then one directory batch for all rows and emails; if the batch fails, take the store's rows back with `cancelInvitations(actor, ids)`. Look up D1's limits for a batch of up to 100 statements and for queries in one request before relying on it (rule 8; the reviewer has not verified it). A Worker that stops in between still leaves store rows with no directory row: the list must show them as expired, and resend must work with no old row to replace.
9. **"Pending" is the store's row.** Days left come from the directory's `expires_at` for that id and chapter, with `clock.now()` and the same bound as `auth/invitation.ts:53`. Never from the store's `createdAt`, which a resend does not change, and never from a second "14".
10. **Resend:** one batch that deletes the old directory row (id and chapter) and writes the new one through `invitationTo` with the same `invitationId`. The unique index refuses a second live row; do not catch and ignore that. It must work on an expired invitation. An expired address invited again answers `invited`, so the words must point to "send again".
11. **Cancel:** the store first; delete the directory's row only when the store cancelled something, in this chapter.
12. **Opening:** directory row by hash and not ended, then the store joins the invitation with that row's id (must-fix 1), then membership and delete. A row with no id joins by email as today. Q52: decide "known to the directory" or "in no other chapter" and say it once; for the one not signed in, no `startSession` and no cookie; a cancelled, expired, spent and never-made link all answer the same 404 and name no chapter.
13. **Demo:** `barred` is the demo people's addresses, only where `__LOCAL_OR_PREVIEW__`. The helper that lets days pass must change the directory's `expires_at`, behind the seed token, in the local app only.
14. **Documents that become untrue with part two:** `docs/ARCHITECTURE.md:168` (`can(actor, action, subject)`, "every object method calls it"), `:99` and `:147` (what `join` is handed), `:121` (the row's columns), Q52's "Meanwhile".

### Carried

- `apps/worker/src/chapter/schema.ts:19` — an invitation does not record who invited, and `invite` and `cancelInvitations` write no history entry (NF6). No history table exists yet: story 2.8.
- `packages/shared/src/permissions.ts:20` — nothing stops a later `role ===` in a route or a component. A lint rule that allows reading `.role` for a decision only in that file would hold rule 9.
- Nits: export `Action` beside `can`; "a chapter's store asks here before it does anything" should say "anything a role decides", and an action not in the table throws rather than answering no; `address` for a well-formed address will say it is a demo person's where the demo data is loaded; `auth/invitation.ts:33` spreads whatever keys a caller's object has; `demo.test.ts:276, :280` write rows by position; one store test of 47 lines holds five behaviours.

## Second pass: the routes and the opening of an invitation, as they stood at `6e71c52` (`390ff38..6e71c52`, about 860 added)

Read from git objects while the builder built the lead's page. The four criteria's browser tests are the third pass's.

**Verdict: two must-fix, both small; taken by the builder with the page, not a formal return.**

### The first pass, item by item

Both must-fix and the five should-fix are fixed, each with its test: `join` takes the store row with the directory row's invitation id (`apps/worker/src/chapter/chapter-store.ts:88-104`, `chapter-store.test.ts:204`); the order has its test (`:179`); `userId` is required; `cancelInvitations` answers the ids; an address twice is refused before any write; the two roles are shown; Q52 is said one way ("known to the directory") in the shared package and the Worker.

### The 14 points, as the code stands

| | | |
| --- | --- | --- |
| 1 | Who and where | held: behind `signedIn, inChapter`, actor and chapter from `c.var`, local only; `apps/worker/src/api/invitations.test.ts:119-152` (401 signed out, 404 for the other chapter's lead with no store reached, 404 on preview, production and no environment) |
| 2 | The directory by id only with the chapter, and only after the store | held: `invitations.test.ts:133, :150` (the other chapter's lead with this chapter's id gets 404, the row and its 14 days stand) |
| 3 | No role read outside `can` | held in the Worker: `invitations.test.ts:136` (member and coordinator, 403 at all four routes). The screen's half is the page's |
| 4 | Only `inviteSchema`'s output | held: `invitations.test.ts:154-185` |
| 5 | A `userId` for every address, no `users` row at inviting | held: `invitations.test.ts:92, :266` |
| 6 | What a lead learns | held: `invitations.test.ts:187` (an account elsewhere and a stranger: same status and headers) and exact bodies |
| 7 | Malformed and duplicate lines | the page's; the route answers 400 with no body |
| 8 | All or nobody across both halves | held: `invitations.test.ts:337`. A store row with no directory row is listed as expired and can be sent again: no test (should-fix) |
| 9 | Days left from the directory | held: `invitations.test.ts:297` (to the millisecond) and `:239` (14 again after 20 days) |
| 10 | Resend | held: one batch, delete then write, the unique index not caught; `invitations.test.ts:223` |
| 11 | Cancel | held: `invitations.test.ts:252` |
| 12 | Opening | held in code, one test missing (must-fix 1). Tested: the chapter is the row's and no other store is reached; one of two at once; somebody known gets no session and no cookie; cancelled, expired, spent and never-made alike in status, body and headers, naming no chapter (`invitations.test.ts:270`) |
| 13 | Demo | held: `invitations.test.ts:196, :318` |
| 14 | Documents | not yet built |

Looked at and found sound: the token comes from the fragment and is sent by POST, as a sign-in link's; two resends at once leave one row; a resend that crosses a cancel leaves at worst a directory row that opens nothing, because the store decides; a cancel and an opening at once leave nobody half a member; a failed directory batch takes the store's rows back and a retry is safe; nobody is signed in to a chapter that did not invite them or as a person other than the address's. The use of D1 batches is inside the limits the builder read in Cloudflare's documentation (a batch is one query, at most 100 small statements here).

### Must-fix

1. `apps/worker/src/auth/invitation.ts:84` — no test fails if `invitationId: null` is handed to `join` here; the store then finds the invitation by address alone and the first pass's must-fix 1 is back. Every route test of a cancelled link deletes the directory's row first, so none reaches the store with a stale id. Right: a Worker test that invites, keeps the first link, cancels in the store only (the directory's row stays, as after a failed delete), invites the address again, and opens the first link: 404 and no member; the second: 200.
2. `apps/web/src/invitation-screen.tsx:41` and `apps/web/src/text.ts:34` still say that somebody "in no other chapter" is signed in. The rule is "known to the directory". Both say what `auth/invitation.ts:49-52` says.

### Should-fix, to take with the page

- `apps/web/src/text.ts:31` — "Ask a lead of your chapter to send a new one" is wrong for the likeliest reader of a spent link: its owner, a member already. Say that somebody who has joined signs in with their email.
- `apps/worker/src/api/invitations.ts:30` and `:129` — a store row with no link is repaired only by these two lines, and nothing tries them. One test: remove the directory's row, the list says 0 days, resend gives 14.
- `apps/web/src/invitation-screen.tsx:47` — the token is sent as the page loads; Q48 lists that for sign-in links as to be changed before real email, and should name `/invitation` too.

### What the page must not get wrong

1. Who may: `can(me.member, 'invite')` and nothing else, to leave out the entry and to show "not for your role". A 403 from the list is that same page, not an error.
2. `ask` turns 403 and 409 into `failed` (`apps/web/src/api.ts:32-37`). Both need their own refusal in the one client; the 409's body is the list of refused addresses.
3. Where the routes do not answer (preview, production) a lead gets 404: say that invitations are not switched on there, from the build's own switch, as the sign-in screen does.
4. Inviting: 201 carries the whole pending list, so use it. 409 means nobody was invited: name each address with its reason and keep what was typed. `invited` on an expired invitation points to "Send again". 400 has no body, so check each line with the shared email schema, merge duplicates after normalising and stop at 50 before sending. After a 500 reload the list before a retry: the invitations may exist.
5. Send again and cancel answer 204 with no body. A 404 on either means it was opened or cancelled a moment ago: reload and say so. Show the change at once and roll back with a message on failure.
6. Days: the server's `daysLeft` only, 0 is "Expired"; no date arithmetic in the browser.
7. Addresses show in this list, to leads only. No roster with emails.
8. A signed-in person in no chapter still gets the sign-in screen (`apps/web/src/app.tsx:30`); in the local app this story can make that person (a stranger invited into Alpha, then a reset). Carried by the orchestrator's decision.
9. Somebody signed in as one person who opens another's invitation is told "You are now a member" and then lands on their own home; the words should fit both.
10. Loading, empty and error states; every word in `text.ts`.

### Carried from the second pass

- `auth/invitation.ts:81` — the person is written before the store is asked, so a link whose store row is gone makes its address known to the directory. Reachable only through a leftover directory row. And nothing ever removes a directory row that can open nothing (`invitations.ts:140`). Epic 12, with retention.
- Nits: `signedIn: !known` rests on a read made before the insert; the stranger's own status is never asserted at `invitations.test.ts:194`; a second `ofTheDemo` beside the operator's; an address twice is answered `invited` in the store.

## Third pass: the lead's page, the criteria and the documents, code head `db2e3e4` (`6e71c52..db2e3e4`, about 890 added; 2,262 handwritten lines in all)

### Criteria → tests (`e2e/na-21.spec.ts`)

- AC1: ok — "AC1: I invite one person or paste a list of emails, and choose a role for each" (:75). One address typed and made a coordinator; a pasted list with capitals, spaces and one address twice becomes three rows; one is made a lead; the pending list shows each role; the outbox holds one invitation each; the lead and the coordinator open theirs and are that role.
- AC2: ok — "AC2: I see pending invitations, resend one and cancel one" (:146). Two listed with role and days (9 after five days); cancel removes one; resend shows 14 again and still does after a reload; the cancelled link and the link before the resend both say "no longer works" with no session; the new link makes her a member.
- AC3: ok — "AC3: an invitation stops working after 14 days, and I see that it expired" (:194). Days pass through the local helper, which moves the directory's end for one address; the exact millisecond is the Worker's test. Both halves are shown: "Member · Expired" for the lead, and the link dead with its own words and no session; one of 13 days still opens.
- AC4: ok — "AC4: a member or coordinator cannot open the invitations page" (:228). Both roles: no button on home, "This page is for leads" with no form at the address, and 403 at all four routes, the three that write included.
- No film can show a token: links are opened by address, and the outbox step shows the link without its token.

### The second pass, item by item

Both must-fix and the three should-fix are fixed: a Worker test fails when `join` is handed no id (`apps/worker/src/api/invitations.test.ts:283`); the two sentences say "known to the directory"; a spent invitation's words fit somebody who has joined; a store row that lost its link is listed as expired and can be sent again (`:252`); Q48 names `/invitation`.

### The page's ten points

`can` is the only role decision, at `apps/web/src/home-screen.tsx:178` and `invitations/invitations-screen.tsx:233`; the one client knows 403 and 409 and no earlier caller changes; the not-switched-on page is held by `pnpm check` on the preview's real build; each refused row keeps its address and role with the reason, lines are read with the shared email schema, duplicates merge, 50 at most; the server's days only; no toast, title, address, log or stored value carries an address; the states exist. Not held: two changes that overlap (must-fix 1).

### Must-fix

1. `apps/web/src/invitations/invitations-screen.tsx:121` — `change` rolls back to the list as it was when the button was pressed. Two changes that overlap and are both refused leave it wrong: cancel A, then cancel B before A's answer; A's refusal restores the whole list, B's restores "the list without A". If the reload at `:131` fails too, as it does while the connection is down, A stays hidden while its link still works, under a toast that says to try again. Right: undo the one change on the list as it stands (put the row back, or its days, by id), or take one change at a time; a browser step with two cancels held and then refused, both rows back.
2. `apps/web/src/app.tsx:34` — "carried in docs/STATE.md" is not so yet. The orchestrator's: the state page gets the line at the merge.

### Should-fix (code)

- `apps/web/src/text.ts:70` — "Nothing was sent. Try again." is shown for every send that got no good answer; when the answer was lost after the server wrote, it is untrue, and a second try reads "Already invited". Words that do not claim it, pointing to the list below.
- `e2e/na-21.spec.ts:84` — AC1's first step names nothing with `closeUp`, though its proof is words; at `:114` the close-up is the first row alone, where the step's proof is three rows.
- `invitations-screen.tsx:179` — "could not be loaded" with its retry, and the reload after a send with no answer (`invite-form.tsx:122`), are tried by nothing.
- `home-screen.tsx:141` — every member's and coordinator's home card is a button's height taller, with an empty row, so that a lead's card does not move.
- Nits: `daysLeft: 14` is a second home of the Worker's lifetime; changing a refused row's role drops its reason; a pasted list is added to everything in the field; `as Role`; two functions over a hundred lines; a session that ends between two requests gives "could not be loaded" with a retry that cannot work.

### Design review of the screens

A reviewer who did not see the build looked at every state of Home, the invitations page as a lead, a coordinator and a member, the opening of an invitation, the preview's build and the components page, at 320 by 568, 390 by 844 and 1440 by 900, with the pointer and with the keyboard alone. Held as built: both `/invitation` cards read right for somebody who has joined and somebody who has not; send again and cancel show at once and are taken back with a toast on failure; pasted lists come out once each, in small letters; every tap target is 44 high; the empty state and "Expired" follow the guide; the select belongs to the field's family.

**Must-fix (design)**

3. Home, somebody who joined by invitation, all three sizes — the address in "You are signed in as …" does not break and runs out of the card: the page is 723 wide in a 320 window and 505 in a 390 window for the 51-letter address, and scrolls sideways. Since this story it is the first screen every invited person sees, because their name is their address until story 2.4. Right: the address breaks inside the card, as everywhere else.
4. Invitations, more than 50 pasted — the field says "You can invite 50 people at a time. Send these first.", and "Send invitations" sends nothing: no request, no toast, 50 rows still waiting, the button about 4,400 pixels below the sentence. The only way out is to delete the remaining addresses by hand, which loses them. Right: Send sends the fifty rows and keeps the rest in the field for the next round; and whenever Send is held back by what the field holds (a malformed word takes the same path), the field comes into view with the keyboard on it.
5. Invitations, the field's error — it never leaves by being corrected: take the malformed word out as the sentence asks, and the red edge, the sentence and `aria-invalid` stay under an empty field, also beside the toast "Invitations sent." Right: the error leaves when the field is emptied or holds only addresses, and on a send that worked.

**Should-fix (design)**

- "Remove" and "Cancel" far down a list, on a phone and by keyboard — the window jumps to the top (Remove on the 11th of 14 rows scrolled from 1117 to 0 and put the keyboard in the field, which opens a phone's keyboard). Right: the keyboard goes to the same button of the next row without scrolling, and to the field or the heading only when the list is empty.
- Choosing another role on a refused row removes its red reason, though the row is still refused.
- After a refused Send at 320 wide the first refused rows are above the window, and the reasons are not tied to their rows' controls, so a screen reader hears only the toast.
- An address then Enter twice sends the invitation at once as a member, before a role could be chosen. Right: Enter in an empty field does nothing; sending is the button's.
- "Cancel" ends somebody's link in one tap with no way back; the guide gives a toast Undo where an action can be undone.
- The select's type is 15 pixels; iOS Safari zooms the page when a form control under 16 takes focus (not shown here: Chromium is the only browser installed). Right: the field's 17.
- On the preview's build (question Q53) the sentence is clear, but the page reads unfinished: a title card at the top of an empty window with "Back to home" outside it, and Home there still offers "Invite people", which leads only here. Right: one centred card with its button inside, like "This page is for leads".
- As a member or coordinator the waiting state shows the title "Invitations", then everything jumps to a centred "This page is for leads".
- "Try again" by keyboard on a list that was not loaded leaves the keyboard on the page's body.
- Fifty rows make the page about 5,900 pixels tall, in a 440-pixel column also at 1440 wide.
- The words of a refusal say what happened and not what to do: add "Remove it to send the others."
- Home, the empty band on a member's and a coordinator's card: keep it for now. The card has one height for all three roles and while loading, so nothing moves; it goes when story 2.7 gives the lead's entry a place of its own.

**Nits (design):** "Cancel" alone as a label; no line between the rows to invite; the skeleton's bar and its 2 pixels; a long address breaks in the middle of a word; the square ring on the heading; the select's arrow; "Press Enter" on a phone; the keyboard after a failed Cancel.

## Verdict of the third pass: sent back, the story's first return

Four must-fix: 1 (two overlapping changes that are both refused can leave a live invitation hidden), 3, 4 and 5. Must-fix 2 is the orchestrator's, at the merge.

### Decided by the orchestrator for the fix round

- **Taken with them**, because a lead meets them at once, or they are words, or QA would fail them: the window does not jump on Remove or Cancel; a refused row keeps its reason when its role is changed, and each reason is tied to its row's controls; Enter in an empty field does nothing; "Nothing was sent. Try again." says no more than is known and points to the list; a refusal says what to do ("Remove it to send the others."); the select's type is the field's; the preview's page is one centred card with its button inside, and Home on the preview does not offer "Invite people"; AC1's steps name their proving words with `closeUp` (three rows, not the first alone).
- **Carried:** an Undo on Cancel (the first Undo toast has carried items of its own); the jump from the waiting title to "This page is for leads" and the keyboard after "Try again" (story 2.7, with the general page for a role); one line per row from 1024 wide and a count on the button; tests for "could not be loaded" and for the reload after a send with no answer; the nits; a person's name being their address on Home (story 2.4).
- **Size:** 2,262 handwritten lines on one branch in three passes. It split cleanly where the passes fell: the store, the permission and the four routes; the invitation's own link with Q52; the lead's page. The next story this large is split there before it is built.

## Fourth look: the fix round only (`db2e3e4..1bd1204`, 373 added and 127 removed)

**Code review: approve.** The rollback is undone by id on the list as it stands, with the reload waiting until every change is answered; worked through for two refused cancels with a failing reload, a refused cancel beside a resend that succeeds, a refused resend after a reload, a 404 while another change is in flight, and two presses on one row. The new test fails without the fix and holds the answers itself, so it does not depend on speed. The address on Home breaks through one class on one sentence, and no shared component changed. With more than fifty, what stays in the field is exactly the addresses not sent, in order. Every path that sets the field's error has one that clears it. The helper fixed in `fb046f1` waits for the right thing and hides no fault of the app. The three changed expectations of this story's own spec each prove the new behaviour.

**Design review, second look: sent back, one must-fix.** Gone, at all three sizes: the long address on Home (and Home for the three demo roles is byte for byte the first look's picture); Send held back by a malformed word, which now brings the field into view with the keyboard on it; the field's error; the jump on Remove and Cancel; a refused row's reason, which stays through a role change and describes its row's controls; Enter in an empty field; the new words, true in every case that could be made and fitting at 320; the select at 17 pixels; the preview's page as one centred card, and Home there with "Sign out" alone.

### Must-fix

6. Invitations, more than fifty pasted, after the first press of Send (seen with 51, 53 and 120) — the dead end is gone, and the new fault is that nothing says so where the lead is. The toast says "Invitations sent.", the window is left in the middle of the pending list (about row 31), the field with the 70 that still wait is some 4,000 pixels above, and the sentence under it was removed by the send. A lead who pasted 120 is told they were sent and 70 were not. The second press then sends the rest as members without ever showing them as rows, so no role can be chosen for them.

### Should-fix, taken with it

- Cancel and Remove pressed twice: the row that takes the removed row's place now stands under the finger with the keyboard on its button, so a second press acts on it. Two taps 150 ms apart, or a double-click, cancelled two invitations under one toast; Enter held on Cancel for two repeats cancelled three. The double press could do this near the top of a list before the round; the round extends it to rows far down, and the held key is new.
- `apps/web/src/invitations/invitations-screen.tsx:174` — `withIt` takes the first rows of the list unfiltered: if the cancelled row is already back in the list, higher up than it stood, it then stands twice and the row after it is dropped. It needs a hung cancel, a reload in between, a row above having left, the cancel refused and the last reload failing. One line.

### Carried from the fourth look

- A reload's answer is taken whenever it arrives, and the form's reload does not wait for changes under way: it can put back a row whose cancel then succeeds, or show old days after a resend that worked, until the next reload.
- `apps/web/src/connector/consent-screen.tsx:181` — the same sentence with a member's name, which is their address until story 2.4, has no break there.
- "Remove it to send the others." under the only row; "No answer." after the session ended, where the server did answer; with 12 rows the Send button is 25 presses of Tab from the field; after a refused send at 320 the first refused rows are above the window; the two controls of a row stand 4 apart at every width, so one's focus ring touches the other.

## Verdict of the fourth look: sent back a second time, the last return the method allows

To do for the builder, three items and nothing else:
1. After a send that leaves addresses in the field: what is left is taken as a paste is (the next fifty become rows, so that each has its role; any more stay in the field with the sentence about fifty at a time); the form comes into view with the keyboard on the field; a sentence there says how many were invited and how many wait; and the toast counts, and never says "Invitations sent." alone while addresses wait. A step in the test of 53, and one with more than a hundred.
2. A second press of the same gesture on Cancel or Remove does nothing: the second click of a double, a key that repeats. A browser step for each.
3. `invitations-screen.tsx:174`: both halves from the list without the row.

## Fifth look: the second fix round (`bf3cedf..3bc2daf`), by fresh reviewers on Opus

The reviewers of the earlier looks could not be resumed: this account reached its Fable limit (it resets on 26 November 2026, 17:00 UTC). A builder on Opus finished the second fix round's hand-over: it found the three items committed, added one test step for Remove, gave two films their close-ups, broke each fix and named the test that failed, and ran the five checks twice and the story's spec three times, all green.

**Verdict: two must-fix. The story has used both returns the method allows.**

What holds, both reviewers agreeing: after every send that leaves people waiting, at all three sizes, the form is back in view with the keyboard on the field, and the next fifty are rows with their roles; the toast counts ("50 invited, 70 more wait.") and says "Invitations sent." only when nobody waits; a refused or lost answer on the first fifty recovers cleanly; a malformed word anywhere stops the send before anything goes. On a middle row and on the last pending row, a double tap, a double click and Enter held each take one row, and a deliberate press a second later takes the next. Item 3 is done. The four criteria's tests are untouched and ok, and no assertion is weaker.

### Must-fix

1. **A double click or double tap on the last row's Remove sends every remaining row** (`apps/web/src/invitations/invite-form.tsx:243`, the Send button). When the last row leaves, "Send invitations" moves up under the pointer, and the second press of the same gesture lands on it. Seen in the browser at 320 and 390 by touch (four rows sent as members under "Invitations sent.") and at 1440 by mouse (two rows sent with the roles they had). On the only row, the second press puts "Enter an email address…" under the field. Invitation emails go out that nobody pressed Send for. Right: Send ignores a click with `event.detail > 1` (a second send in one gesture is never meant), with a browser step: double-click the last of two rows' Remove, one row stays and the pending list is unchanged.
2. **An untrue sentence** (`apps/web/src/text.ts:74-75`, `invite-form.tsx:175-178, 199-201`): with more than a hundred pasted, "50 invited. 70 more wait here: choose their roles and press Send invitations again." counts the addresses still in the field as rows; roles can be chosen for 50, and the next Send sends 50. True words say what can be done now, for example "50 invited. 70 more wait. Choose roles for the 50 below and press Send invitations again."; when everybody waiting is a row, today's words stay. `docs/DESIGN.md:155` and the test's `waitHere(70)` change with it. (The design reviewer counts this a should-fix: the count is true, and nobody is sent without a row.)

### Carried from the fifth look

- `invited` is cleared only by a later send that leaves nothing behind: after removing every waiting row by hand and pasting anew, the sentence comes back about a send that is long over.
- At 1440, after a Send that leaves rows, the first waiting row's Remove stands where Send stood: a deliberate click a second later removes that row with no toast.
- A malformed word in the second batch holds back the fifty good rows and is moved to the start of a one-line field that shows its end.
- Telling a second tap from a deliberate one is proven in Chromium only; an iPhone and VoiceOver want a look on a device.
- Nits: "Send these first." is red straight after a success; the toast covers Send at 320 for its four seconds; "50 invited" counts the last send only; quick clicks in one place take one row until the pointer pauses; after the final send of many rows the window is left in the pending list.

## The short pass, by the product owner's choice (`3523854..b58d3e6`)

After the fifth look the story had used both returns the method allows. The product owner chose one short pass on exactly the two must-fix, checked by the orchestrator, with no sixth review round.

- **Item 1** (`49fbd19`): "Send invitations" takes `oncePerGesture`, the same helper as Cancel and Remove, which now cancels the second click of a gesture (`event.detail > 1`) with `preventDefault`, so the form is not submitted; a single click and Enter on the button still send (a click from the keyboard counts none). Tests: a double click and two quick taps on the last of two rows' Remove leave one row and send nobody; on the only row a double click leaves no error. With the old line back, both fail (1 pending where 0 was expected), and the only-row step fails with an error under the field.
- **Item 2** (`b58d3e6`): `waitHere` is given the rows and the total. While the field holds more than the rows: "50 invited. 70 more wait. Choose roles for the 50 below and press Send invitations again."; with every row removed by hand: "… 20 more wait in the field: press Enter to choose their roles." (a case the items did not name, with its own test); once everybody who waits is a row, the words of before. `docs/DESIGN.md` quotes them. With the old words back, both tests of 120 fail at their first step.

**Checked by the orchestrator.** The two diffs do what the items ask and nothing else. Pictures at 390 wide: before the fix, a double tap on the last of two rows sent the other one under "Invitations sent."; after it, one row stays, nothing is sent and no error shows. At 320 the new sentence fits in three lines. The five checks on `228a0fc` (code `b58d3e6`): `pnpm typecheck` exit 0, `pnpm lint` exit 0, `pnpm test` 596 passed, `pnpm e2e` 105 passed in 7.0 minutes, `pnpm check` exit 0 (the shell 100.1 KB of 180 KB), and the story's spec once more alone, 16 passed. The builder's own runs on the same code: the five checks and the spec twice, all green.

**Moved to In QA.**

Carried with the fifth look's list: with some rows removed by hand while the field holds addresses, the next Send adds the field's addresses as members (as a typed address always has been); "Send these first." is red straight after a success.
