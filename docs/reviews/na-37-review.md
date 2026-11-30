# NA-37 · Cheer and comment

**Verdict — approve for independent QA.** Fresh code and design reviews assessed the film correction at `6b80d15`.

| Criterion | Independent code review |
| --- | --- |
| AC1 · Cheer once and take it back immediately | Covered by immediate counts, persistence, reversal and duplicate-gesture prevention by an ordinary member. |
| AC2 · Comment on someone’s work | Covered by posting, recovery and another ordinary member reading the author and words. |
| AC3 · One notification for the author per item | Covered by grouped notifications for two items. The final keyboard step asserts and close-ups the actual Book the room destination heading. |

Code review found no must-fix, should-fix or nit. The application source matches the preceding reviewed build. The correction changes the last recording step, preserves its keyboard assertions and gives the destination heading a matching caption and readable phone-width frame.

**Checks on the reviewed source.** Typecheck, lint, 447 related tests, 14 focused browser cases, all 1,042 unit and Worker tests, and all 278 full browser cases passed. The full run reported zero skipped, unexpected or flaky cases. Migrations, 168 isolation checks, both builds and the 167.0 KB shell budget passed. All eight builder recordings passed with no missed close-ups. These passing checks were verified from the reports for the reviewed source; the review added documentation and tracker metadata.


**Independent design approved with no findings.** The reviewer inspected Home/feed and notifications, cheer states, discussion loading/empty/filled/saving/read and post errors/retry/discard, publication loading/filled/error/retry/unavailable, and task Activity at 390 × 844 and 1440 × 900 as a member. Screenshots are archived at `/tmp/na-37-independent-design/`.

## Prior reviews

**Verdict — approve for independent QA.** At `2f6942d`, AC1 and AC2 demonstrate actions by ordinary members on another member’s work. The previously approved application and Worker sources at `8f2b89b` are byte-identical at this review head. The remaining changes cover evidence setup and the test clock.

| Criterion | Result and proof |
| --- | --- |
| AC1 · Cheer once and take it back immediately | Covered. The test identifies Carl as a member and Nora as the person who finished the task. Carl cheers and withdraws the cheer while each request is held. The test checks the count and pressed state before the response and after reload. A failed write restores the count. |
| AC2 · Comment on someone’s work | Covered. Carl posts through the composer. Nora signs in separately as an ordinary member, reopens the discussion and reads Carl’s name and exact words. The test also distinguishes retrying a lost acknowledgement from discarding a failed original and posting a correction. |
| AC3 · One notification for the author per item | Covered. Two people cheer Nora’s first task and another cheer goes to her second task. Nora sees exactly two notices, with the right counts and distinct destinations. |

The changed test clocks use time from the page under test. All existing action and outcome assertions remain. Membership is checked in the chapter transaction before feedback is read or written. The composite primary key preserves idempotence, and the grouped notification query uses the item and its author.

At 390 × 844 and 1440 × 900 the reviewer replayed a declined post, edited its replacement, discarded the old retry and checked that the composer kept focus and Tab reached Post comment. The reviewer inspected the resulting screenshots and phone-width recording frames. The earlier independent design pass covered the rest of the same application build, including the published item, grouped notifications, loading, empty and error states. No blocking findings remain. Guarding repeated Enter on the discussion disclosure remains an optional follow-up.

**Review provenance.** This return used the orchestrator fallback in the review-pr skill. Fresh reviewer launches were rejected by the model provider, and the local Codex runner could not refresh its session. This final check of the changed evidence was not a fresh-eyes review. Independent code and design reviews of the unchanged application are retained below.

**Review checks on this head.** Typecheck and lint passed. All 1,042 unit and worker tests and 278 desktop and phone browser cases passed (18.8 minutes). The backlog, migrations, 168 isolation checks and both builds passed. The shell was 167.0 KB against a 180 KB budget.

## Prior reviews

**Verdict — send back for ordinary-member acceptance evidence.** At `8f2b89b`, the independent design reviewer approved the shared keyboard fix. Code review found two gaps in the actors used by the acceptance tests.

| Criterion | Independent code review |
| --- | --- |
| AC1 · Cheer and undo | Weak. The lead performs the two transitions. AC3 shows a member cheering, but never taking the cheer back. |
| AC2 · Post a comment | Weak. The lead posts through the composer. The ordinary member's write in this test uses the API. |
| AC3 · Group activity notifications | Covered. Two people cheering one item produce one notice, and the second item has its own notice. |

**Must fix.** At `e2e/na-37.spec.ts:51` and `:110`, sign in an ordinary member for the cheer/undo and composer steps. Have a second member reopen the discussion and verify both the author and the comment. Retain the pre-response assertions, reload and retry coverage.

**Design approved.** At 390 × 844 and 1440 × 900, focus held during loading, posting, failure, retry and recovery. The controls measured at least 44 pixels high and axe found no WCAG AA violations in the open discussion. Screenshots were saved to `test-results/design/NA-37/independent-keyboard/`. Code review also suggested guarding repeated Enter on the Comments disclosure, a nonblocking follow-up at `apps/web/src/feed/feed-actions.tsx:277`.

The builder passed all 278 browser and 1,042 unit and worker tests. Independent approval checks and QA follow correction of the evidence.

## Prior reviews

**Verdict — send back for the shared keyboard regression.** Two fresh reviewers assessed `60f49ff`. The failed-comment correction authorized in A43 is covered. A pending save still allows focus to land on a button that becomes disabled when the response arrives. This is part of the keyboard fix authorized in A44.

| Criterion | Independent code review |
| --- | --- |
| AC1 · Cheer and undo | Covered by the test that holds the server response while toggling the cheer. |
| AC2 · Post a comment | Covered by the two-member comment test. The declined write, lost acknowledgement and separate edited draft have browser coverage. |
| AC3 · Group activity notifications | Covered by the test of one notification for each feed item. |

**Must fix.** At `apps/web/src/feed/feed-actions.tsx:195`, tabbing from the composer to Post comment while the write is pending puts focus on a button that becomes disabled on success. Keep a usable focus target before and after the response. Add a held-response test that presses Tab during the save and verifies the next Tab stop after completion.

**Design approved.** The reviewer inspected the feed, discussion, grouped notifications, publication and return navigation at 390 × 844 and 1440 × 900. The reviewer recommends naming the retry action consistently in the error message and on its button. See `test-results/design/NA-37/independent-60f49ff/phone-discussion-post-error.png`.

The builder passed all 276 browser and 1,042 unit and worker tests. Independent review returned the story before the approval checks or QA recordings.

## Prior reviews

**Verdict — needs a person after two returns.** At `928bb21`, both fresh reviewers found the three acceptance tests sufficient, and design approved. One code finding blocks QA.

## Remaining finding

At `apps/web/src/feed/feed-actions.tsx:172`, after a post fails, editing the restored text disables Post comment. The member can retry the original text but cannot discard it and send the correction. Provide a deliberate way to discard the unconfirmed submission and post the edited draft. Verify that a write known to have failed publishes only the correction, and distinguish it from a lost acknowledgement of a write the server already accepted.

Design verified the full-row notification link, saved drafts, grouped notices, loading, failure, retry and keyboard states at 390 × 844 and 1440 × 900. The notification link occupies the 47.5-pixel row. Two nonblocking notes remain. The closed discussion’s error could say “Open Comments to try again”. Separating the longer recovery scenarios from AC2 would make future failures easier to locate.

All 1,042 unit and worker tests, lint, types, full repository checks and the 166.7 KB budget passed independently. The builder passed 266/266 browser tests and recorded all three criteria. QA has not started. [Story branch](https://github.com/themariodiego/nucleate.app/tree/story/na-37)

## Second review

**Verdict — send back, second review.** At `a76feae`, independent code and design reviewers verified all three criteria and the earlier focus fixes. Two issues still need correction.

- `apps/web/src/feed/feed-actions.tsx:86` loses the submitted comment when a member types a second draft before the first request fails. The newer text survives, but Try again would send the newer text. Preserve the failed comment under its submission ID and keep the new draft editable. Verify that after reload the member can retry the failed comment once and keep typing the new one.
- The subject link in the new grouped author notification is 109.6 × 19 CSS pixels within a 48-pixel row. A tap 12 pixels above or below the center misses. Extend the link’s hit area to the intended row height and verify it meets the 44 × 44 minimum on both screen sizes. Screenshot in `test-results/design/na-37/r2/phone-one-cheer-notice.png`.

The reviewers checked immediate cheer/take-back, saved comments and the separate linked counts on two items. Design also inspected loading, empty, filled, pending, error, retry and keyboard states on the feed, notifications and task comment form at 390 × 844 and 1440 × 900. No should-fix findings remain on this pass.

Type checking, lint, all 1,042 unit and worker tests, migrations, isolation, builds and the 166.5 KB shell budget passed independently at the review head. The builder passed 265/265 browser tests. These two must-fix findings preceded the approval run.

## First review

**Verdict — send back.** Independent code and design reviewers checked `c65b2f5..5043f01`. The cheer and saved comment work. Posting during a slow request and recovering the keyboard position need changes. The notification test also needs a second item owned by the same person.

| Criterion | Test and finding |
| --- | --- |
| AC1 · Cheer and take it back | The test holds the server response, verifies the displayed count immediately in both directions, and checks persistence after reload. |
| AC2 · Comment | Another member sees the saved comment and author. The optimistic state and dismissal during submission need coverage and fixes. |
| AC3 · One notice per item | Weak. Two people cheer one item, but a single notice for all of an author’s work would pass. |

## Must fix

- `e2e/na-37.spec.ts:149` should create two items for one author. Have different members cheer the first and one member cheer the second. Verify two independently linked notices with counts of two and one. Include the count and title in the recorded close-up.
- `apps/web/src/feed/feed-actions.tsx:36` shows only a spinner during submission. Display the pending comment and count at once, reconcile success, and restore the count and draft with an error on failure. Test with a delayed response.
- `apps/web/src/feed/feed-actions.tsx:40` discards a successful response if the discussion closes while posting. Update the count and clear the matching submitted draft even when closed. Preserve a newer draft. Cover closing, reopening, and a response that arrives afterwards.
- Pressing Enter on Comments opens the discussion and leaves focus on the toggle. Escape on the toggle must also close the panel and keep focus there. Screenshot in `test-results/design/na-37/r1/escape-from-comments-phone.png`.
- When Try again successfully reloads a discussion, focus falls back to main and the next Tab goes to Fill in your profile. Keep focus at the discussion so the keyboard can reach its composer. Screenshot in `test-results/design/na-37/r1/discussion-retry-focus-desktop.png`.

## Should fix

Use the shared single-gesture protection for cheers so a held Enter or double-click does one thing. Reserve composer space during loading. Disable Post comment for a blank draft, and use reading line height for posted comments. The notification empty state should also describe feedback on the reader’s work.

## Checks and screens

The independent run at `5043f01` passed types, lint, all 1,042 unit and worker tests, 168 isolation checks, migrations, builds and the 166.0 KB shell budget. The builder passed all 265 browser tests. Design checked cheer, comment and notification states, loading, errors, retry and keyboard navigation at 390 × 844 and 1440 × 900. Must-fix findings preceded the full approval run.
