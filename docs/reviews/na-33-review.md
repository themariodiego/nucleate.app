# Review of NA-33, story 3.6: discuss a task

## First pass (27 November 2026)

Range `4c64ddf..88a8431` on `story/na-33`. A fresh code reviewer read from git; a fresh design reviewer looked at 320 by 568, 390 by 844, 1024 by 768, 1280 by 800, at 200% and with forced colours emulated, as two members in two time zones and a lead, with axe clean on fourteen states; the orchestrator ran the five checks alone on `3e33344` (code head `88a8431`): typecheck pass, lint pass, 986 tests, the browser suite 245 of 247 in 13.3 minutes with both failures outside the story (story 2.6's chapter-start 409, the known collision, passed alone; story 1.4's AC2, which needs a green GitHub run of the checks to have opened an artifact, and the run on `d486ac7` is that run), `pnpm check` pass with isolation 142 of 142 and the shell at 160.7 KB of 180.

**Verdict: approved by both reviewers, no must-fix. Returned for one fix round**, because the product owner's answer A40 (a lead may delete, never edit, another's comment, listed in the chapter's history) is new behaviour, and the should-fix items go with it.

Criteria: all three proven by their tests (`e2e/na-33.spec.ts:87, 181, 286`), red without the code: the body kept as `@[id]` and shown as the name, the mentioned member told and nobody else; Edit and Delete on one's own row alone, 403 for another member and for a lead; seven rows in event order with times in two zones through the one date helper, and a live eighth. Rule 1 holds: the four routes go through the door and the actor, each in the isolation suite with a body and a real comment of Beta's; a mention of anybody not an active named member here is refused in the store; the body is rendered as text nodes only, 600 letters at most; comments on board tasks alone (404 off the board); migration `0012` adds one table; the live word stays one word. `edit-comments` is in the one `can()`, the first owner-only action, tested for every role. The activity is one sorted list, the send-back comment kept after a give-back or a reassign. The design reviewer judged the activity one conversation, the words in the guide's voice, the delete sheet in the rule's order, and kept story 3.5's top box beside the activity row (the holder's next step stands where the hand-in form is).

### Fix round

1. **Answer A40:** a lead may delete, never edit, another member's comment: a second action in the permissions table for deleting apart from editing, Delete offered to a lead on others' rows, the deletion listed in the chapter's history (A30's form) and in `docs/SECURITY_PRIVACY.md` among what leads can do; tests for the lead, for a coordinator and a member refused, and for the history's entry.
2. `apps/web/src/tasks/activity.tsx:153-156`, `comment-field.tsx:26-29`: the field limits the typed text to 600 but each `@Name` becomes a 39-letter `@[uuid]`, so a long comment with mentions is refused with the wrong words ("Write a comment."); check the body's length and say it is too long.
3. `activity.tsx:137-186`: one `useWriteComment` is shared by the new-comment field and every edit field, so a refusal while saving an edit appears under "Add a comment" and `busy` puts Save and "Add comment" in loading together; one writer per field, or key by the comment.
4. `activity.tsx:239`: an edit in progress is lost on leaving without a word, where `docs/ENGINEERING.md` section 5 says a comment's draft survives a reload; keep it as the new draft is kept.
5. After Cancel on an edit the keyboard lands on Delete, not Edit (`KeyboardPlace` hands by position); the guide says Edit takes the keyboard back when either leaves.
6. A kept draft after a reload waits some 1,100 pixels down with no word at the top; a quiet line that a comment waits, or carry to the gate with a reason.
7. `DECISIONS.md` S32 against S35: S32 rejected browser storage for drafts as needing a story and S35 adopts it for comments; one clause in S35 naming the departure.
8. The components page shows the two rows but not the chooser group ("Mention" over the buttons) nor "Nobody here matches."; add the one new control shape.

### Should-fix carried

- Stories 3.7 and 3.8: links in a comment are plain words (not asked; say so in DESIGN or carry); reuse `tell` and the `did` lines for nudges rather than a second event vocabulary (3.7).
- Gate and security: a comment draft stays in `localStorage` after sign-out on a shared device, as the board's filter does (Q69); `notificationsFor`'s per-row name query joins the carried `told` queries; look once at the mention's accent ink in a real contrast theme; story 1.4's AC2 needs a green GitHub run to open its artifact.

### Nits

`inOrder` casts `as T[]`; `setTries(tries + 1)` reads a stale closure; "Delete" and "Cancel" twice within `text.activity`; a member whose name is empty would make the mention's `replaceAll` rewrite every `@`; `commentDraftSchema` is a browser-only shape in `shared`; Edit and Delete stand 56 pixels apart.

### Size

About 980 lines of product code against the aim of 400. Separable: the activity of events alone (about 210 lines) before the story; the mention chooser (about 130) after plain comments. Not split now; noted for the epic report.

## Second pass (27 November 2026)

Range `d6b6cb7..bae5150` on `story/na-33`, the fix round, with the epic branch's Home skeleton fix (`cbefe45`) merged in afterwards. The same code reviewer read the diff from git; the same design reviewer looked again at 390, 1280 and 1440 with axe clean; the orchestrator ran the five checks alone on `6441918`: typecheck pass, lint pass, 989 tests, the browser suite 246 of 247 in 13.9 minutes with the one failure story 1.4's AC2, which needs a green GitHub run of the checks to have opened an artifact (the run on `cbefe45` is that run), `pnpm check` pass with isolation 142 of 142 and the shell at 161.1 KB of 180.

**Verdict: approved, In Review → In QA.** No must-fix from either reviewer.

What held: answer A40 is in through the one `can()`: `delete-comments` for the author or a lead, tested for every role (a coordinator and a member refused on another's; `edit-comments` still no role), the deletion written into the chapter's history as `comment-deleted` with the task and the author and no words, shown to leads with the settings by name; the too-long refusal computes on the stored body with its mentions; one writer per comment field; a kept edit under a key of chapter, task, member and comment; Cancel hands the keyboard to Edit; S35 names its departure from S32; the chooser is on the components page. Item 6 (a word when a kept draft waits far down) is carried to the gate with a reason. The two earlier tests changed (story 2.8's spec and the settings Worker test, the history's kinds) adjusted, not weakened. The orchestrator corrected one ARCHITECTURE sentence the round left behind (the author mark).

Between the two passes, two faults found by GitHub's runs on the epic branch were fixed on branches of their own and merged: story 3.5's spec paused the page's clock where a slow runner's page had already passed (`517dfdd`), and the Feed card's skeleton of story 3.5 was 17 pixels shorter than the loaded card, which the Home test of story 1.3 had passed locally only by measuring before the cards answered (`0b98cf5`; the test now waits for the page to settle).

### Carried

- Gate: a word when a kept comment draft waits far down the page; opening Edit writes an untouched draft to `localStorage` at once, and a kept edit of a comment deleted elsewhere is never removed; `toldEntry` asks two queries per deletion entry (joins the `told` queries); the first pass's gate list.
- Stories 3.7 and 3.8: the first pass's list.
