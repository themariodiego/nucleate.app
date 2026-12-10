# NA-55 · Story 8.1 · Earn XP for reviewed work

## Fourth review

**Verdict — approve.** After QA could not film AC1 (its recording ran out of the test's 30 seconds while the local Worker answered slowly), the product owner decided on 8 December 2026 to run one more correction for the recording's time. At `4347a6e` the change against the approved `e9f2719` is `e2e/na-55.spec.ts` and one sentence of `docs/TEST_STRATEGY.md`; nothing under `apps/` or `packages/` changed, so no screen changed and only a fresh code reviewer looked. It approves with no must-fix and no should-fix.

- AC1's setup through the API moved, character for character, into `carlsWork(page)` (`e2e/na-55.spec.ts:109-127`), run by a fixture with its own minute (`:130-131`), the documented form and the one `e2e/support/evidence.ts:409` and `e2e/event-promotion-recovery.spec.ts` already use. Only AC1 asks for it.
- AC1 (`:134`) keeps every step, caption, close-up and assertion: 0, 10, 50, 30, 15, the total of 105 and the exact list of four (`:138-186`). No test was weakened, skipped or deleted.
- `docs/TEST_STRATEGY.md:48` says the pattern truly.

**Checks at `4347a6e`.** On the build machine: `pnpm typecheck` and `pnpm lint` exit 0, `e2e/na-55.spec.ts` 28 of 28 on the pinned browser; the builder's `pnpm test` 1,396 of 1,396, `pnpm check` exit 0 (shell 178.8 KB of 180) and two recordings in a row, 14 of 14 each. GitHub's Checks on [#23](https://github.com/themariodiego/nucleate.app/pull/23) were running when this was written; they passed at `e9f2719` with the same product code.

**Nits.** The fixture is named `carl` but gives the chapter, an owner and two tasks; "makes its chapter that way" in `docs/TEST_STRATEGY.md:48` undersells what the fixture makes.

## Third review

**Verdict — approve.** At `e9f2719` (base `e7ea091`; the last correction is `32f157f..e9f2719`), a fresh code reviewer and a fresh design reviewer each approve with no must-fix. Both must-fix of the second review are closed, and so are its should-fix 1 and the `safeParse` nit. Nothing closed before has come open again. All four criteria are proven by their tests; the last correction changed none of them. The code reviewer read and ran nothing (its shell is limited to git); the design reviewer drove the local app at 320, 390 and 1440.

**Checks at `e9f2719`.** On the build machine: `pnpm typecheck` and `pnpm lint` exit 0, `pnpm test` 1,396 of 1,396 in 102 files, `pnpm check` exit 0 (shell 178.8 KB of 180), `e2e/na-55.spec.ts` 28 of 28 on the pinned browser. GitHub's Checks on [#23](https://github.com/themariodiego/nucleate.app/pull/23) at this head: success, 1,221 browser tests passed, none failed (run 47953191959).

**The second review's items.**

| Item | State | Evidence |
| --- | --- | --- |
| Must-fix 1, the same correction twice | closed | `apps/web/src/xp/correction-screen.tsx:118` keeps one id across edits; `:168` `wasAnswered(error) ? notSaved : noAnswer`; `:163-167` on 409 `changed` say "Already saved, as first sent.", drop the edit and return to People. `e2e/na-55.spec.ts:724-776` lets the first save reach the server, drops its answer, changes the amount and saves again: one id sent, exactly one correction in the member's history. In the app, the chapter's history holds one correction per member with the amount first sent. |
| Must-fix 2, "Back to Home" | closed | `apps/web/src/xp/history-screen.tsx:33`; Enter, a pointer press and the browser's back all put the keyboard on Home's title (`e2e/na-55.spec.ts:631-636`). |
| Should-fix 1, one formatter | closed | `text.xp` (`apps/web/src/text.ts:16`, `:27`), used by Home, the history and My week; "−35" with U+2212 at 320, 390 and 1440 (`e2e/na-55.spec.ts:778-796`). |
| Nit, `safeParse` | closed | `apps/web/src/xp/xp-api.ts:29-33`. |

**Tests that changed with the rule**, each a consequence and not a weakening: "One press makes one correction…" expects "No answer. Save again." for an aborted request; "The correction's toasts are said whole on a phone 320 wide" proves "Not saved. Try again." with a real 500 and has a new step for the no-answer words.

### Must-fix

None.

### Should-fix

Not taken in this story; for the story that next touches these lines.

1. **Cancel lets go of the only id that makes a repeat safe** (`apps/web/src/xp/correction-screen.tsx:236-242` with `:168`). After "No answer. Save again.", or while a save is in flight, Cancel drops the draft and its id; a lead who then corrects the same member again can write a second correction. It needs the lead to let go first, and the chapter's history lists the first one. Right: keep the id of a send whose outcome is unknown beyond Cancel, or point the lead to the chapter's history.
2. **The correction form's skeleton is 18 pixels short at 390 for most names** (572 → 590 for three of four demo members): the skeleton writes "Home" where the name comes. `docs/DESIGN.md`, section 4. The shift is at the card's foot before anything there can be pressed. Right: a stand-in of a full name's length.
3. **"Already saved, as first sent." does not say how much stands**, and the draft is cleared. Right: the amount in the toast, e.g. "35 XP taken away, as first sent."
4. Still open from the second review: Save correction's width at 320 and 390; Home lists every XP entry above the feed (Q112); the history's total in body type; no test of the day's cap when the time zone changes (`apps/worker/src/chapter/xp.ts:157-160`); `e2e/na-54.spec.ts:154` computes its expected value with `focusXpOf`; two criteria steps without a close-up (`e2e/na-55.spec.ts:145`, `:296`); size.

### Nits

- `correction-screen.tsx:159`, `:167`: an answer that arrives after the lead left the page still navigates to People.
- `e2e/na-55.spec.ts:739-741`: an `expect` inside a route handler cannot fail the step directly; the later assertions catch it.
- While the correction's skeleton stands, the keyboard is on the body; the title takes it on arrival.
- Carried: an explicit `id: undefined` (`apps/worker/src/chapter/xp.ts:42`); quotes and full stop in `award-line.tsx:33`; the history's skeleton has the empty state's shape; corrections share the chapter history's hundred entries; a week's public XP minus public awards gives focus XP, a decision before story 8.2.

## Second review

**Verdict — send back.** At `10a4f84` (base `e7ea091`), a fresh code reviewer and a fresh design reviewer each checked the first review's items one by one and then looked at the whole change again. All eight must-fix and should-fix 1 to 3 of the first review are closed. Each reviewer found one new must-fix, both in lines the correction wrote: the form can make the same correction twice, and the history's way back drops the keyboard. All four criteria are still proven by their tests, and no test of an earlier story was weakened, skipped or deleted. The code reviewer read and ran nothing (its shell is limited to git); the design reviewer drove the local app at 320, 390, 768 and 1440.

**Checks at `10a4f84`.** On the build machine: `pnpm typecheck` and `pnpm lint` exit 0, `pnpm test` 1,396 of 1,396 in 102 files, `pnpm check` exit 0 (shell 178.8 KB of 180), `e2e/na-55.spec.ts` 24 of 24 on the pinned browser. GitHub's Checks on [#23](https://github.com/themariodiego/nucleate.app/pull/23) were running when this was written and run again on the corrected head.

**The first review's items.**

| Item | State | Evidence |
| --- | --- | --- |
| Must-fix 1, a refusal told a lead about a member's total | closed | `apps/worker/src/chapter/xp.ts:207-229` reads no total; a correction takes what it asks and a total may go under nought. `apps/worker/src/api/xp.test.ts:339-383` gives a lead the same answers with and without the member's focus time. `docs/SECURITY_PRIVACY.md:29`, `:43` and Q111 say it. |
| Must-fix 2, permissions | closed | `packages/shared/src/permissions.ts:59`, `:165`; asked by the store and both screens. |
| Must-fix 3, toasts cut | closed | Text width equals scroll width at 320, 390 and 1440. |
| Must-fix 4, keyboard on nothing | closed | Title on arrival, the member's Change after Save and Cancel, the card's title after a refusal. |
| Must-fix 5, navigation place | closed | Home at `/xp`, More at `/people/$id/xp`; "Back to Home" 94×44. See the new must-fix 2. |
| Must-fix 6, Home's link | closed | 68×44. |
| Must-fix 7, history width | closed | 720 at 1440, 625 at 768. The test (`e2e/na-55.spec.ts:693`) measures 1440 only. |
| Must-fix 8, skeleton | closed | Same height as the form at 320, 390 and 1440. |
| Should-fix 1 to 3 | closed | 409 `changed` on a repeat with other words; 401/404/412 to the access check (no test); Cancel discards the draft. |

**Tests that changed with the rules**, each judged a consequence of a changed rule and not a weakening: "more than they have" 409 → 200; a lead's own XP 409 → 403; a repeat with different words → 409 `changed`; 40 XP taken from a member who has 5; shorter demo reasons and close-ups on an entry's sentence in AC3 and AC4; one step title in `e2e/na-54.spec.ts` ("with its XP"), its figures still asserted.

### Must-fix

1. **The form can make the same correction twice** (`apps/web/src/xp/correction-screen.tsx:165-169` with `:116-121`; pinned by `e2e/na-55.spec.ts:435` and `:654`). When a request gets no answer the form says "Not saved. Try again.", though the correction may have been saved, and marks the draft sent, so the next edit goes under a new id and the member gets a second correction. On 409 `changed` it also says "Not saved" and changes the id, though a correction from this form stands under the old one. Right: the app's usual way, `wasAnswered(error) ? notSaved : noAnswer` (`profile-form.tsx:307`, `send-task.ts:112`): after no answer, the "No answer…" words and the same id until the outcome is known; on `changed`, say that one was already saved, never "Not saved".
2. **"Back to Home" on the XP history drops the keyboard** (`apps/web/src/xp/history-screen.tsx:23-35`). Pressed by keyboard, the keyboard lands on the page's body on Home; it is the only link of the change that leaves its page without `state: { pressed: true }`. `docs/DESIGN.md`, section 4, "Where the keyboard goes when its control leaves". Right: pass the state so Home's title takes the keyboard, with a test.

### Should-fix

1. **Two ways to write XP under nought** (`apps/web/src/focus/week-days.tsx:32`): My week writes "-35" with a hyphen in the day's column and in Total; Home and the history write "−35". One formatter (rule 9). Take this one with the must-fix: this story made the case possible.
2. **Correct XP's buttons at 320 and 390** (`correction-screen.tsx:234`): Save correction 168 wide with Cancel wrapped under it; other forms give the primary button the form's width and a quiet Cancel.
3. **Home lists every XP entry above the feed** (55 entries push the Feed 3,000 pixels down at 320). Q112; a few recent entries now that the history exists.
4. **The history's total is in body type**, where section 2 of the guide makes XP a big figure and section 5, written by this story, says body type. The guide or the page changes.
5. `apps/worker/src/chapter/xp.ts:157-160`: still no test for the day's cap when the chapter's time zone changes mid-day (first review's should-fix 4).
6. `e2e/na-54.spec.ts:154` still computes the expected focus XP with `focusXpOf`, the rule under test. Literals.
7. `e2e/na-55.spec.ts:145` and `:296`: two steps of criteria still name no close-up.
8. Size: about 1,280 product lines against the "about 600" of `docs/ENGINEERING.md`, section 3. Not to undo now; smaller stories from here.

### Nits

- `apps/web/src/xp/xp-api.ts:31`: `parse` inside the form's catch throws on a 409 of any other body; `safeParse`.
- `apps/worker/src/chapter/xp.ts:42`: an explicit `id: undefined` overrides the generated id.
- `apps/web/src/xp/award-line.tsx:33`: the quotes and full stop around a reason are in the component; a reason ending in "." reads with two.
- The history's skeleton has the empty state's shape (grows 173 pixels at 320 for a member with entries).
- The rules sentence leaves "day." alone on a line at 1440; the reason's error and hint say one thing two ways.
- Corrections share the chapter history's hundred entries with settings changes.
- A week's public XP minus public awards gives a member's focus XP: a decision before story 8.2.

## First review

**Verdict — send back.** At `06ff2a2` (head of `story/na-55`, base `e7ea091`), the fresh code reviewer and the fresh design reviewer each sent it back. The code reviewer found one defect of privacy and one rule decided outside the permissions function; the design reviewer found six faults on the two new pages. All four criteria have a test that proves them, no earlier test is weakened, and no award is given twice. The code reviewer read and ran nothing (its shell is limited to git); the design reviewer drove the local app at five widths.

**Checks at `06ff2a2`.** On the build machine: `pnpm typecheck` and `pnpm lint` exit 0, `pnpm test` 1,394 of 1,394 in 102 files, `pnpm check` exit 0 (shell 178.7 KB of 180). GitHub's Checks on the draft pull request [#23](https://github.com/themariodiego/nucleate.app/pull/23) were still running when this was written and run again on the corrected head.

| Criterion | Test | Code review |
| --- | --- | --- |
| AC1 | `AC1: I receive XP when my task is approved, by its size, when I finish onboarding, and when an event I crewed is wrapped up` (`e2e/na-55.spec.ts:92`) | ok. Small 10, large 50, onboarding 30, crew 15, total 105, all literals read on the history page. |
| AC2 | `AC2: focus time earns a little XP with a daily cap, so that finished work always counts for more` (`e2e/na-55.spec.ts:171`) | ok. 2, then 3, then 1, then nothing, 6 for the day, then a 25 XP task; literals. Sound at midnight: the day is read before the first session and after each end, and the scenario runs again in a new chapter if it changed. |
| AC3 | `AC3: I can open my XP history and see every entry with its reason` (`e2e/na-55.spec.ts:235`) | ok. Opened from Home; correction, focus and task entries with reason and time; another member's history holds nothing of hers. |
| AC4 | `AC4: a lead can correct XP with a reason, and I can see the correction` (`e2e/na-55.spec.ts:311`) | ok. Reason required, saved, listed in the chapter's history, read by the member with who and why, a coordinator refused on the page and with 403. |

### Must-fix of the first review

1. **A refusal tells a lead about a member's private total** (`apps/worker/src/chapter/xp.ts:212`, passed on as 409 at `apps/worker/src/api/xp.ts:41`, shown as "… has less XP than that." at `apps/web/src/xp/correction-screen.tsx:114`). A refused take-away writes nothing, is in no history, and says "total < k". Every other award is one a lead can add up, so a probe at that sum plus one says whether the member has earned focus XP, repeated as often as wanted and without a trace. That is against `docs/SECURITY_PRIVACY.md:29` ("Leads see chapter numbers, not individual focus time") and `:43`. `apps/worker/src/api/xp.test.ts:286-290` pins the behaviour. Right: no answer to a lead depends on the member's total. Choose the simplest rule that holds that (a total may go under nought, or it is held at nought where it is shown), prove it with a test that the answer to the lead is the same whatever the member holds, and say the choice and its consequence in Q111 and the two lines of the document.
2. **Who may correct is decided outside the permissions function** (`apps/worker/src/chapter/xp.ts:206`, again at `apps/web/src/xp/correction-screen.tsx:239` and by the button's place in `apps/web/src/people/change-sheet.tsx:151`). Rule 9 of `CLAUDE.md`: one permissions function. `packages/shared/src/permissions.ts:146` already holds the like rule for reviews with a subject. Right: `can(actor, 'correct-xp', { member })` with its row in `permissions.test.ts`, asked by the store and the screens.
3. **The correction's toasts are cut on phones.** "The correction was not saved. Tr…" loses its instruction at 320; "2 XP taken away from Alma Exa…" loses the name. `docs/DESIGN.md`, Toast: about thirty letters. Right: words without the name, as other forms say them (`/tmp/claude-0/s/021176433597/scratchpad/design-na-55/shots/correct-not-saved-narrow.png`).
4. **Correct XP leaves the keyboard on nothing four times**: on arrival from the sheet, after Save correction, after Cancel, and when the server refuses. The sheet's navigation in `apps/web/src/people/people-screen.tsx` does not say it was pressed, as Home's link to the history does. Right: the title on arrival, the member's Change after Save and Cancel, the card's title after a refusal.
5. **No place is marked in the navigation on either new page.** Right: More for `/people/$id/xp` (`behindMore` in `apps/web/src/shell/navigation.tsx`), Home for `/xp`; and the history has a way back.
6. **Home's link "XP history" is 68 by 18 pixels** on phones and is the only way to the history. Right: 44 high, as "My week" on Focus.
7. **The history's card is 440 wide** from 768 up, where section 5 of `docs/DESIGN.md`, written by this story, says the reading column. Right: the screen and the guide agree.
8. **The correction form's skeleton is shorter than the form**: the card grows by 220 pixels at 320, 156 at 390 and 120 at 1440. Right: a skeleton of the form's own room.

### Should-fix of the first review

Take 1 to 3, which lie in the lines the must-fix touch; the rest as they fit.

1. A replayed correction with a changed body answers 200 with the old one, and the page toasts success and drops the edit (`apps/worker/src/chapter/xp.ts:208-211`, `apps/web/src/xp/correction-screen.tsx:76-77`). Right: 409 when the body differs, or a new id once the draft is edited after a send.
2. The form's catch handles the refusal and 403 only; 401, 404 and 412 all say "Try again.", which can never succeed (`correction-screen.tsx:113-118`). The history hands these to the guard.
3. Cancel keeps what was typed for days; a lead who cancelled meant to let go.
4. A change of the chapter's time zone opens a new day's cap early (`xp.ts:157-160`): a Worker test that fixes what happens, and a line in Q110.
5. `e2e/na-54.spec.ts:154` computes its expected focus XP with `focusXpOf`, the rule under test. Right: the rule written out or literals.
6. Two steps of `e2e/na-55.spec.ts` (`:142`, `:297`) name nothing with a close-up.
7. Home lists every entry, up to a hundred lines above the feed (Q112); Save correction is not the card's full width as on every other form; My week writes a day under nought as "-10" with a hyphen and no way to the history.
8. Size — 995 product lines added in 24 files, against the "about 600" of `docs/ENGINEERING.md`, section 3. It should have been two change sets: focus XP with the history (AC1 to AC3), then the correction (AC4). Commit `2935320` mixes both.

Nits: once story 8.2 shows a week's XP, anyone can subtract the public awards and read a member's focus XP by day, which needs a decision before 8.2 (`docs/SECURITY_PRIVACY.md:43`); `docs/GAMIFICATION.md:61` is untrue for the day of the deploy; a removed member's focus rows stay in the ledger; nothing bounds how many corrections; corrections share the history's hundred entries with settings; `id?: string` spread after the generated id (`xp.ts:35`, `:42`); after midnight AC2's steps run twice in one film; the hint "One line." over a field that takes six; the history's skeleton has the empty state's shape; a reason with its own full stop reads with two.

**Other chapters and awards: no finding.** Both new routes are in the isolation suite with a correction of Beta's that must stand. A focus award is given once: only the end of a session writes it, a second end is 404, the alarm ends no session, and the moment is the server's clock. Under five minutes earns nothing, paused time counts nothing, and a session over midnight counts once, on the day it ended. A correction is written once with its history row in one transaction. `GET /xp` names no member, and no broadcast follows an award or a correction.

**The tests of earlier stories that this change alters: none weakened.** `apps/worker/src/api/week.test.ts` and `e2e/na-54.spec.ts` gain the XP their sessions now earn; 43 migrations become 44; the fixtures follow migration 0043; additions in the isolation suite, `xp.test.ts` and `permissions.test.ts`.

**What held on screen.** A double click on Save correction sent one request; what is typed survives a reload; both errors show at once with the keyboard on the first; no sideways scroll at any size; tokens and catalogue words only; axe (WCAG 2.2 AA) clean on the history, Home, My week, the sheet and the form.
