# Epic 8 · XP, ranks and perks · security review

**Verdict: no high finding.** This is the review of the epic gate on 9 December 2026, by a fresh security reviewer. The epic branch is at `e692138`.

**What was reviewed.**
- The diff was `git diff main...epic/8-xp-ranks-and-perks`.
- The session's own copy of `main` still stood at Epic 6 (`6f8ad65`), so the diff also carried Epic 7. Epic 7 was read only where it meets Epic 8.
- The isolation suite and Epic 8's Worker suites (`isolation`, `xp`, `rank`, `seasons`, `perks`, `progress`) were run: 278 tests in 6 files, all passed.
- No browser was driven, and nothing touched the preview.

**Findings:** two medium findings from this epic, one medium carried from Epic 7, and five low.

## Medium

### M1 · "Leave me off" is not kept as a choice (NA-56, NA-58)

Under opt-in, a member who never chose sees "Leave me off" already selected, but their stored choice is `null`. Under opt-out, `null` means listed. When a lead switches the chapter to opt-out, that member appears on this week's and last week's boards, and on every past season's board. Each board shows their XP and corrections. Nobody tells them.

Removal also deletes `rank_choices`. A member who chose to leave Rank and is later invited back is therefore listed again, with all their old season figures.

Code:
- `apps/web/src/rank/rank-screen.tsx:84-88`
- `packages/shared/src/rank.ts:125`
- `apps/worker/src/chapter/chapter-store.ts:845` and `:367-376`
- `apps/worker/src/chapter/rank.ts:68`

**Fix proposed:**
- Store `takingPart=false` whenever the page shows "off" to a member who has not chosen.
- When a lead's change would list more people, write `false` for every `null`.
- Keep `rank_choices` through removal, or reset it to off.
- Add a test for each.

### M2 · Rank and seasons show a member's corrections to other members (NA-56, NA-58; Q113)

`rankedXpKinds` includes `correction` (`packages/shared/src/xp.ts:47-53`). Any listed member can subtract the awards they see in the feed from a neighbour's weekly figure, and so read that week's corrections.

A season can also start now and be ended at once, with no limit on how many (`apps/worker/src/chapter/seasons.ts:38-80`). A lead can start a season, correct member X by +40, and end it five minutes later. Every listed member can then read that single correction on the season's board, for good.

`docs/SECURITY_PRIVACY.md:29` says a season "tells no more than the weeks it spans". That is untrue for a season shorter than a week.

The reviewer's judgement on Q113:
- Leaving focus XP out is right.
- Keeping corrections in goes against "Private by default". Until the product owner answers, the open question should default to the private option.

**Fix proposed:**
- Drop `correction` from `rankedXpKinds` until Q113 is answered.
- Correct the sentence in `SECURITY_PRIVACY.md`.
- Optionally, require a season to last at least one of the chapter's days.

### M3 · Q109, carried from Epic 7: "Working now" lets a watcher work out a member's focus time

Epic 8 does not make this worse, because focus XP is on no public figure. But `docs/SECURITY_PRIVACY.md:43` still promises "never since when or for how long", which is untrue (`apps/worker/src/chapter/working.ts`).

The reviewer's judgement: option B (nobody listed until they choose it) fits "Private by default". At the least, take option A's truthful sentence.

## Low

1. **A perk request tells the leads something the page does not warn about** (NA-59; Q123). Asking for an XP perk tells every lead the member had at least that much season XP, even if they are off Rank, and a request cannot be withdrawn. Code: `apps/worker/src/chapter/perks.ts:142-160`, `apps/web/src/text/perks.ts:28-31`.
   - **Fix:** add one sentence beside "Ask for it" saying the leads will see the request, and allow a member to withdraw a request that has not been confirmed.
2. **A lead can push audit entries out of view with corrections** (NA-55). The history shows the 100 newest entries and cannot page past them. Corrections are capped per entry (±500) but not in number. Code: `apps/worker/src/chapter/settings.ts:146-149`.
   - **Fix:** let the history page past 100 (it already returns `older`), or cap corrections per day.
3. **No limit on seasons or perks, and every Rank read sums the ledger once per season** (NA-58, NA-59). The ledger's only index starts with `member_id`, so each season's sum is a full pass. Thousands of seasons would slow the whole chapter's store. Code: `apps/worker/src/chapter/rank.ts:20-33`, `:68`.
   - **Fix:** show only the newest seasons and fetch older ones on request, add an index on `(created_at)`, and add the limiter from Q48.
4. **A sole lead can confirm their own perk through a second account** (NA-59). Code: `apps/worker/src/chapter/perks.ts:178`. This is accepted given the cost and the trail it leaves (an invitation and a role change).
   - **Optional fix:** list perk confirmations in the chapter's history.
5. **Unsent correction drafts outlive sign-out** (NA-55). The drafts are kept in `localStorage` (`apps/web/src/xp/correction-screen.tsx:108-111`). This is the same class as Epic 7's L3.
   - **Fix:** keep them in `sessionStorage`, or clear them on sign-out.

## Checked and found sound

- **Chapters.** All 20 new routes sit behind `signedIn` and `inChapter` and open only that chapter's store. They are all in `isolation.test.ts`, with Beta records for corrections, sessions, seasons, perks and perk requests. Ids taken from the address are checked before use. The connector is unchanged.
- **Roles.**
  - Correcting XP, starting and ending a season, listing a perk and confirming one all go through `can`.
  - Nobody can correct their own XP or confirm their own request.
- **Forged or double XP.**
  - A reused or foreign correction id gets 404 and writes nothing.
  - Unique indexes keep task, crew and onboarding awards to one each.
  - Focus XP is worked out again each day, capped at 6, and credited once.
  - Season XP for perks is read by the server.
- **Private data.**
  - History, progress and "My week" name no member.
  - An unlisted member is told only their own figure.
  - Perk requests are shown only to leads.
  - Nothing new reaches notifications, emails, the digest, the connector or logs.
  - The diff holds no secrets. User text is drawn as React text.
- **"Before story 8.2".** Settled: Rank counts only the kinds it names, so focus XP and any new kind are private by default. Tests hold this (`rank.test.ts:113`, `seasons.test.ts:308`, `progress.test.ts:178`).
