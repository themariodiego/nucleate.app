# NA-55 · Story 8.1 · Earn XP for reviewed work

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
