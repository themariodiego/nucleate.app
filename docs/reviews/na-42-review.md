# NA-42 — Write and update playbooks

**Verdict — Send back, second review.** The first review’s six findings have been addressed. Changing the comparison selection while a restore is pending can still hide a failed restore.

| Criterion | Coverage at first review |
| --- | --- |
| Write, preview and publish formatted content | AC1 covers headings, lists, links and checklists. |
| Compare versions and restore one | AC2 covers restore. Both selected versions were the defaults, so the test could pass if the selectors ignored changes. |
| Suggest a change and notify the owner | AC3 covers the member and the owner. |
| Flag a guide to its owner at six months | AC4 covers the age boundary and visibility by role. |

## Must fix

- Preserve unpublished playbook drafts across reload and conflict recovery, scoped to chapter, member and guide. Keep the original base version and the creation ID. Following “Open guide” after a conflict currently loses local work. See `apps/web/src/playbooks/guide-editor.tsx`, line 22.
- Persist unsent suggestion drafts. A delayed successful send currently clears subsequent edits and pulls focus back from navigation on a phone. Keep subsequent text and preserve intentional focus moves. See `apps/web/src/playbooks/guide-suggestions.tsx`, line 32.
- Record the actual publishing or restoring member, time, and restoration source in the write transaction. Treat earlier records with unknown attribution honestly. See NF6 and `apps/worker/src/chapter/playbooks.ts`, line 95.
- Verify both comparison selectors with at least three distinguishable publications. Change to a nondefault pair and check each labeled column. See `e2e/na-42.spec.ts`, line 68.
- At phone width the failed restore message appears below the second version, outside the viewport. Put the error beside the action that failed.
- Validate the individual required fields. A whitespace-only Purpose currently yields an error naming all four fields with focus on Preview. Identify the invalid field, associate its error and focus it.

The design reviewer checked the library, reader, editor, preview, comparison and restore, member suggestions, restricted editor, Home and Notifications at 390 × 844 and 1440 × 900. Screenshots of the draft, restore, and validation failures are in `test-results/design/NA-42/`.

## Follow-ups

When a guide remains open across its six-month deadline, refresh the due flag. Load the authoring views on demand. Keep the history navigation above its comparison during loading and consider the noninteractive tag style for “Review due”. Q1 permits the story to stay on one ticket with its publication, history, suggestion and review changes in readable commits.

The independent regression run is due after approval.


## Second review

Independent review on `339dc8e...926a5c6` approved AC1 through AC4 in code. AC2 now chooses a nondefault pair from three distinct publications and verifies both columns and the fourth version made by restore. The reviewers verified draft recovery, publication audit, field-specific feedback, intentional focus moves, and Back navigation.

**Must fix.** With v3 current, compare v1 and v2, start restoring v1, and change that column to v3 before the request returns. A refused write produces no visible or announced error at either tested width. Keep the error associated with its originating comparison column and identify the attempted version, or hold the associated selection while the request is pending. Screenshot in `test-results/design/NA-42/restore-changed-selection.desktop.png`.

During the same request both restore buttons show spinners and announce busy. Give the active button progress feedback and prevent another restore from the other column. Both previous code suggestions remain optional. Design reported no nits.
