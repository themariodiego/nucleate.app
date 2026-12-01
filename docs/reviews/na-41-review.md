# NA-41 — Read playbooks

**Verdict — Approved and ready for independent QA.** The authorized fourth review verified both short-title targets. Code and design approved the reader, and regression checks passed on `d67ac29`.

## First review

Code review approved the three criteria. Design review found two accessibility issues on the phone and desktop.

Reviewed `bd827d1...f1e51da` on `story/na-41`. The reviewers worked independently. Design inspected the library, both seeded guides, search and category filters, empty and missing states, loading, retry, heading navigation and the task link at 390 × 844 and 1440 × 900. Browser fixtures supplied the task link, empty library and network states.

| Criterion | Browser test | Result |
| --- | --- | --- |
| Browse by category and search within playbook text | AC1 checks a body-only match, combined filters and clearing the filters. | Covered |
| Show purpose, owner and last review | AC2 checks the visible values and review timestamp. | Covered |
| Read on a phone and jump to headings | AC3 checks the layout, line height, focus and visibility of the destination. | Covered |

## Must fix

- The standalone linked playbook in a task has a 20.4 px touch target at phone width. Give it the library title link's 44 px minimum target height. Screenshot in `test-results/design/NA-41/task-link.phone.png`.
- With focus in Search, the page shows “No playbooks match” without announcing the result. Use a persistent polite status region for the filter results. Screenshot in `test-results/design/NA-41/no-matches.phone.png`.

## Should fix

- Returning from a guide clears the category and text query. Restore them for the library history entry. See `apps/web/src/playbooks/playbook-screens.tsx`, line 21.
- The library and reader both show a single-field skeleton. At phone width its 186 px card grows to 499 px for the library and 681 px for the meetup guide. Use the controls and rows or reading sections appropriate for each route. See `test-results/design/NA-41/library-loading.phone.png` and `reader-loading.phone.png`.

There were no nits. The review regression run is due after both reviewers approve.


## Second review

Two fresh reviewers inspected `bd827d1...619d01c`. Code review approved AC1 through AC3 against the same tests listed above. The task link now has its minimum target height and the library announces search results while keeping focus in Search.

**Must fix.** At 390 × 844 a valid two-letter section heading, “AV”, gives its contents link a target of 21.4 × 44 CSS pixels. Give every contents link a minimum width and height of 44 pixels and verify a short heading can be followed. Screenshot in `test-results/design/na-41/second/phone-short-heading.png`.

**Should fix.** When a bookmarked heading loads slowly, the reader may have tabbed into the chapter navigation before the response moves focus. Preserve that intentional focus in `apps/web/src/playbooks/playbook-screens.tsx`, line 116. Both reviewers also flagged the generic loading skeleton described in the first review.

Code and design reported no nits. The independent regression run is due once the reviewers approve.


## Third review

Two fresh reviewers assessed `bd827d1...e0646cd`. The code reviewer approved all three criteria. Search announces its results with focus in Search, and the “AV” contents link now measures 44 × 44 pixels at 390 × 844 and 1440 × 900. Activating its empty padding focuses the correct heading.

**Must fix.** A guide titled “FAQ” has a 40.02 × 44 pixel standalone link in both library results and task detail. The project requires at least 44 × 44 pixels. Both sites use `titleLink` from `apps/web/src/ui/title-link.ts`. Reserve the minimum width in both places and cover a short guide title in both views. The design screenshots are `test-results/design/na-41/third/phone-library-short-title.png` and `phone-task-short-title.png` in the same folder.

The remaining suggestions are route-specific loading skeletons, preserving intentional focus when a bookmarked guide finishes loading, and restoring filters on browser Back. A comment in `apps/worker/src/api/api.ts` still describes the playbook route as future work.

The most recent builder verification on `afd715c` passed the three story tests, all 1,081 unit and Worker tests, the isolation and bundle checks, and all three builder recordings. The full browser run passed 298 of 299 cases. The older NA-37 phone notification case passed on isolated replay and in five repetitions on accepted main. The design finding prevented independent review approval and QA handoff.


## Authorized fourth review

The product owner authorized one additional correction cycle. Two independent reviewers assessed `bd827d1...d67ac29`. Code review approved AC1 through AC3. Design inspected the library, reader, task detail, filters, empty and missing states, loading, retry, keyboard navigation and heading jumps at 390 × 844 and 1440 × 900. On both screens at both sizes, a one-letter playbook title measured 44 × 44 pixels, and a press in the padding opened the correct guide. Neither reviewer found a must-fix or a nit.

Two optional improvements remain from this review: restore the library filters when returning from a reader, and shape each loading placeholder like the page it precedes.

Separate verification on `d67ac29` passed typecheck, lint, all 1,081 unit and Worker tests, and all 301 browser cases in one 30.8-minute run with one worker in UTC. The project checks passed for the backlog, migrations, isolation and build budgets.
