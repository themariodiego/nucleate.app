# Epic 4 — Home, feed and notifications

**Status** — Waiting for acceptance. The PR opens after its preview, public evidence and final broad checks are verified.

**Date** — 30 November 2026

**Pull request** — https://github.com/themariodiego/nucleate.app/pull/9

## What you can do now

Members can read chapter news, cheer and comment on someone’s work, and open unread notifications. Mentions and task-review results generate demo emails. Members can choose their email categories and use a category’s stop link while signed out.

## Try it

Use the demo door. Alpha’s lead is Asta Example and its member Ada Example. [Open the preview](https://demo.nucleate.app)

1. As Ada, open Home, cheer an entry, withdraw the cheer, and post a comment.
2. As Asta, mention Ada in a task comment. As Ada, open the bell and its notification, then reload to check the read state.
3. Open the demo inbox to read the generated mail. Open Email preferences from Notifications and change a category. The digest film demonstrates member-local Monday timing.

## Watch it

| Key | Story | Criteria | Passed | Videos |
| --- | --- | --- | --- | --- |
| NA-36 | Chapter feed | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-36/ |
| NA-37 | Cheers and comments | 3 | 3 | https://nucleate-app-evidence.pages.dev/na-37/ |
| NA-39 | Notifications and email | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-39/ |

All eleven public MP4s were verified by exact byte comparison against their independent QA originals, phone-width playback and seeking.

## Checks

| Check | Result |
| --- | --- |
| Clean installation | Frozen-lockfile installation passed on the epic checkout. |
| Types and lint | Passed on the final source and on the merged epic checkout. |
| Unit and Worker tests | 1,078 unit and Worker tests passed on the final source. |
| Browser suite | 296 cases passed locally at e3be4a6. The later retry-order correction passed its deterministic regressions and all 18 affected browser flows. The final epic must also pass the complete broad GitHub check. |
| Backlog, migrations, isolation and builds | Backlog, migrations, 175 isolation checks and both builds passed on the integrated source and the merged epic checkout. |
| Shell budget | 169.1 KB against 180 KB on the integrated build. |
| Accessibility and design | Independent review approved the integrated feed, discussion, notifications, preferences, demo inbox and stop screens beside the earlier Board, task activity and profile. Phone and desktop, 320-pixel header, keyboard, reduced motion and forced colours were checked. |
| Security | Independent review approved the full candidate and corrective deltas through 89644a9, with no remaining high, medium or low findings. |
| Preview | GitHub deploys this epic branch and verifies its demo sign-in. The final result is linked from PR #9. |
| GitHub checks | https://github.com/themariodiego/nucleate.app/pull/9/checks — all required checks must pass before the PR is made ready. |
| Performance | The size budget passed. Broader device performance work follows in Epic 12, as recorded for the preceding gate. |

The final code review approved all four NA-39 criteria and the delivery corrections. Queued mail survives a resume reconciliation gap, waiting jobs have a durable retry time, other eligible recipients continue receiving mail, and receipts prevent duplicate delivery. Ordered category choices preserve concurrent stops and enables, including across pause and resume.

## Decisions made without asking

- NA-39 sends the weekly digest on Monday at 09:00 in the member’s saved time zone, falling back to the chapter’s zone.
- Category choices belong to the member in that chapter. The categories are mentions, review results and weekly digests.
- Existing notices start unread. The bell counts all unread activity and shows the newest hundred. Opening grouped feed activity reads its current contributions. Later feedback makes that group unread again.
- NA-37 retains the original unconfirmed submission separately from a newer draft. Discarding its retry preserves the edited draft, and accepted comments remain visible.
- Valid email stop links persist their category choice through paused membership. Per-job delivery retries preserve mail and keep other recipients moving.
- Event and session feed kinds use demo publications until their authoring stories arrive.

## Known gaps

- Decision S3 schedules NA-38, the Home dashboard, after Epic 8, and NA-40, search, after Epic 6.
- Generated mail is verified through the demo inbox under A20. Production email setup follows in Epic 12.
- The unread list uses a plain loading message. The independent design reviewer recorded a nonblocking skeleton follow-up.

## Needs you

Watch the videos and try the preview, then accept or return a story using the steps below.

## To accept or send back

To accept, merge PR #9 with a merge commit. GitHub then comments with a link to create the board acceptance pull request. Open that link, create the pull request, and merge it after its check passes.

To return one story, comment on PR #9 using this format.

```text
send back NA-39: explain what needs changing
```
