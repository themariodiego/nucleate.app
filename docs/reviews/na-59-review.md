# NA-59 · Story 8.5 · Offer perks

## Third review

**Verdict: approve.** The review is at `e7e3ca5`, after QA returned the story. The base is `d4ce222`, and the second review was at `a974a36`. A fresh code reviewer and a fresh design reviewer both approve. Neither has a must-fix or a should-fix.

**Checks at `e7e3ca5`:**
- `pnpm typecheck` and `pnpm lint` exit 0.
- `pnpm test` passes 1,451 of 1,451.
- `pnpm check` exits 0, with the shell at 179.5 KB of 180.
- `e2e/na-59.spec.ts` passes 32 of 32 on the pinned browser.
- GitHub's checks on `e7e3ca5` pass.

**QA's return is resolved.** In AC2, Nora's and Carl's Summit ticket steps now bring the card into view before their close-up. Carl's close-up also names Ask for it, so the frames show "You are a member.", "You qualify." and "Ask for it" whole. No assertion was changed or loosened.

**The second review's should-fix is resolved.** The screen-reader "Loading" now stands beside the aria-hidden shape. A new test reads the busy card's accessible tree, and it would have failed on the old markup. The waiting shape measures the same as before: it starts where the first perk starts and is 122 px high at every width. A layout-shift observer recorded no shift when the list replaces it.

**Nits (not blocking).**
- `e2e/na-59.spec.ts:588`: scope the `[aria-busy="true"]` locator to the card.
- `perks-screen.tsx:141`: the grey tag copies Tag's classes by hand.
- At 320 a short quoted name can split ("“Lab / tour”").
- "This page is for leads" (the shared not-for-your-role page) offers no way back.

## Second review

**Verdict: approve.** The review is at `a974a36`; the base is `d4ce222` and the first review was at `c13db7b`. A fresh code reviewer and a fresh design reviewer both approve, and neither found a must-fix.

**Checks at `a974a36`.** On the review machine:
- `pnpm typecheck` and `pnpm lint` exit 0.
- `pnpm test` passes 1,451 of 1,451.
- `pnpm check` exits 0. The shell is at 179.5 KB of 180 KB, which clears the code reviewer's open question.
- `e2e/na-59.spec.ts` passes 31 of 31 on the pinned browser.
- GitHub's checks on `a974a36` pass (pull request #27).

**First review's items: all resolved, each with a test that failed first.**
- **Sheet title.** The confirm sheet's title wraps inside the sheet at 320 (`wrap-anywhere` on the shared title, `ask-sheet.tsx:42`, proven with the new `linesOutside`). End season still lays out correctly. People's sheets do not use AskSheet.
- **Resend.** A resend after an unanswered send lists no second perk and tells the lead "Listed before your change."
- **Lead's own request.** It reads "Another lead will confirm it."
- **Name field.** Name is a one-line TextArea that shows a 60-letter name whole.
- **Quoted names.** Perk names are quoted in sentences. AC2's two expected strings gained the quotes and are no looser.
- **AC1 close-ups.** They name the List a perk button and the checked Coordinators radio.
- **Nits.** The nits were taken.

**Decisions made in this round, without asking.**
- A resend tells the lead what happened rather than freezing the fields.
- A lone lead is also told "Another lead will confirm it." (see Q123).
- The loading placeholder's tag lives in `perks-screen.tsx` to keep the shell's budget.

**Should-fix, left open for a later change (not blocking).**
- `apps/web/src/perks/perks-screen.tsx:145`. The screen-reader "Loading" sits inside the `aria-hidden` skeleton, so a screen reader is not told the page is loading. Move it beside the hidden part, as `events-waiting.tsx:25` does. The waiting test at `e2e/na-59.spec.ts:559` finds the skeleton through that span and needs another hook.

**Nits.**
- The grey tag copies Tag's classes by hand (`perks-screen.tsx:139`).
- The toast "Asked. Another lead will confirm." is 33 letters, against about 30.
- Import order at `rank-screen.tsx:10-11`.
- `whole` keeps a day on one line in Perks only; it belongs with the date helper if it is to hold everywhere.
- The Name hint "such as Lab tour." is unquoted.
- A short quoted name can split at 320 ("“Lab / tour”").
- Outside this story: People's remove question puts the keyboard on Remove, where DESIGN section 4 asks for Cancel (`people/change-sheet.tsx:106-123`, unchanged since before NA-59).

**Earlier tests that changed:** AC2's two strings gained quotes, and AC1's close-ups name what each step proves. Nothing was weakened, skipped or deleted.

## First review

**Verdict: changes needed (first return).** This review is of `c13db7b` against base `d4ce222`. A fresh code reviewer approves with no must-fix. A fresh design reviewer finds one must-fix.

**Checks at `c13db7b`** (on the review machine, unless noted):
- `pnpm typecheck` and `pnpm lint` exit 0.
- `pnpm test` passes 1,451 of 1,451.
- `pnpm check` exits 0. The shell is 179.5 KB of its 180 KB.
- `e2e/na-59.spec.ts` passes 16 of 16 on the pinned browser.
- GitHub's checks on `4d390a5` pass (pull request #27).

**What holds.**
- **Criteria and tests.** Both criteria are proven by their tests in the browser and in the Worker. The Worker tests cover no season, a season still to come, the exact threshold, a double request, a double confirm that keeps the first, a 403 for members and coordinators, and a lead refused on their own request.
- **Isolation.** All four routes are under `/api/c/:chapter` with `signedIn, inChapter`, reach only `chapterStore(c.env, c.var.chapter)`, and are in `isolation.test.ts` with real records of Beta's.
- **Permissions.** Permissions go through `can` (`offer-perks`, `confirm-perks`), and self-confirmation is refused before the role check.
- **Privacy.** The privacy note (Q123, `SECURITY_PRIVACY.md`) is judged acceptable.
- **Tests.** No test was weakened. The migration count goes from 46 to 47, and the table count from 40 to 42.
- **Design.**
  - Rank does not move as it loads.
  - The Season tab stays above the fold at 320×568.
  - The confirm sheet opens on Cancel and keeps Tab inside it.
  - After an action, the keyboard lands on the new sentence with no scroll.
  - The form refuses an emptied XP field and the values 0, 1.5, 20000 and -3.

### Must-fix

1. **The confirm sheet's title runs off the sheet at 320.** With a long perk name (60 letters, which the form allows), "Confirm Konstantinopouloulea…" is cut at the window's edge. The title should wrap inside the sheet as the Perks page does. Either put `wrap-anywhere` on the shared title (`apps/web/src/ui/ask-sheet.tsx:41`), checking the other sheets, or wrap the name where the question is built (`apps/web/src/perks/perk-requests.tsx:232-234`). Prove it with a test at 320.

### Should-fix (take them in this round)

1. **A resend can list a second perk.** `apps/web/src/perks/perk-form.tsx:89`: if the first send went unanswered and the lead edits the words, the `changed` 409 is sent again under a fresh id, and two perks are listed. Perks cannot be removed yet (Q124). Keep the words fixed once a send has gone unanswered, or tell the lead the first one was listed.
2. **A lead's own request says "A lead will confirm."** Nobody can confirm it if the lead is the chapter's only lead. Say "Another lead will confirm it", in line with the task page's "Another lead will review it". Consider what a lone lead is told. Code: `apps/web/src/perks/perks-screen.tsx:43`, `apps/web/src/text/perks.ts:264`.
3. **The Name field cuts a long name with an ellipsis at 320.** Use the one-line `TextArea` as DESIGN's Field asks and as "What it is" already does (`apps/web/src/perks/perk-form.tsx:160-165`).
4. **Perk names are not quoted in sentences.** Quote them as the app does elsewhere: "Nora Example asked for “Book club”" and "Confirm “Lab tour” for Nora Example?" (`apps/web/src/text/perks.ts:272`, `:277`).
5. **Two close-ups do not name what their step proves.**
   - `e2e/na-59.spec.ts:132` should name the "List a perk" button.
   - `e2e/na-59.spec.ts:146` should name the checked radio, not the group.

### Nits (take what is cheap)

- A role perk says the same thing twice: "For coordinators" and "Coordinators can ask for it." (`perks-screen.tsx:60`).
- "You qualify." is in ink, where DESIGN asks for soft ink. Either change it or say so in DESIGN.
- A day breaks across lines at 320 ("Wed" / "9 Dec"). Keep the day together with non-breaking spaces.
- The waiting skeleton is not a perk's shape.
- A lead with no perks sees two empty cards. "Asked for" could wait until a perk exists.
- "No perks yet." should say what will appear.
- The role pills' order matches no other order in the app. "1e3" is taken as 1000 XP.
- One line in Q123: a "For leads" perk in a chapter with one lead can never be confirmed.
- `rank-screen.tsx:5` has the import order wrong, and `rank-screen.tsx:118` has a long comment line. Three functions are named `ruleOf`.

The design reviewer's screenshots are in the review machine's scratchpad and are not kept.
