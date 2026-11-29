# NA-37 · Cheer and comment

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
