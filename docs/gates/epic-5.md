# Epic 5 — Playbooks and onboarding

**Waiting for product-owner acceptance** · 1 December 2026 · [Pull request #11](https://github.com/themariodiego/nucleate.app/pull/11)

## What you can do now

Members can find a chapter guide by category or by a word inside it, follow a heading on a phone, and suggest a change to its owner. Leads and coordinators can preview formatted guides, publish a version, compare any two versions and restore one. The owner sees when a guide needs review.

Home checks off a member’s first steps as they happen. Finishing the checklist earns 30 XP and one feed entry. Leads can edit the chapter checklist and see who has gone more than 14 days without progress.

## Try it

Open the demo door and choose a person in Alpha. [Open the preview](https://demo.nucleate.app/)

1. As **Alma Example**, open Playbooks, search for “projector” and open “Prepare a meetup room”. On a phone, use “On this page” to jump to “Open the doors”. Open Home to see which first steps remain.
2. As **Aksel Example**, the coordinator, open that guide, edit it and preview before publishing. Open Version history, compare two versions, then restore the earlier one. Look for a new version containing the restored text.
3. As **Asta Example**, the lead, open **More → Manage onboarding**. Add a custom step and check the member list. Switch to a member, mark the step complete on Home, then reopen the lead report. The AC3 recording demonstrates the 14-day ordering with aged demo data.

## Watch it

| Story | Passed | Build rounds by cycle | Returned | Evidence |
| --- | --- | --- | --- | --- |
| NA-41 · Read playbooks | 3 of 3 | 3 + 1 + 2 + 2 | 3 | [Library and mobile reader](https://nucleate-app-evidence.pages.dev/na-41/) |
| NA-42 · Write and update playbooks | 4 of 4 | 5 + 3 + 2 + 3 + 3, plus 4 amendments in the last review | 4 | [Publishing, versions, suggestions and review flags](https://nucleate-app-evidence.pages.dev/na-42/) |
| NA-43 · Follow my onboarding checklist | 3 of 3 | 6 + 4 | 1 | [Automatic steps and the single award](https://nucleate-app-evidence.pages.dev/na-43/) |
| NA-44 · See who needs help getting started | 3 of 3 | 5 + 3 + 1 | 2 | [Checklist configuration, progress and inactivity](https://nucleate-app-evidence.pages.dev/na-44/) |

## Checks

| Check | Result |
| --- | --- |
| Clean setup, types and lint | Passed from a fresh install with a frozen lockfile. The environment, types, ESLint and formatting checks passed. |
| Unit and Worker tests | All 1,124 tests passed across 79 files. |
| Browser regression | All 364 cases passed on the integrated branch, 327 desktop and 37 phone. There were no skips or retries. |
| Backlog, migrations and chapter isolation | The backlog and schema checks passed, along with 192 chapter-isolation checks. Populated upgrade paths retain the deployed onboarding migration and existing guide, version and checklist data. |
| Compressed JavaScript | The shell used 176.1 KB of its 180 KB budget. The Playbooks route used 6.5 KB of its 60 KB budget. |
| Accessibility | All 42 WCAG 2.2 A/AA scans passed, covering 21 screens and states at both 390 and 1440 pixels. The scanner reported no violations or incomplete checks. |
| Design | The independent reviewer approved the combined experience at phone and desktop sizes. A one-character title measured 44 × 44 pixels in the library and on a task. [Design review](../reviews/epic-5-design-review.md) |
| Security | Independent defensive review found no high-severity issues. Two medium findings involve stale tabs on a shared browser. Two low findings concern notification retention and the size of suggestion histories. [Security review](../reviews/epic-5-security-review.md) |
| Deployed preview | The health endpoint answered. The public browser checks verified the unsigned demo door. GitHub verified that the door opened with the code and signed in the Alpha lead. [Deployment proof](https://github.com/themariodiego/nucleate.app/actions/runs/46673623572) |
| Performance | With a mobile 4× CPU slowdown and Fast 4G, the public sign-in, demo door and components page reached largest contentful paint in 1.31, 1.28 and 1.45 seconds. All three measured zero layout shift. A 390-pixel local reader showed its suggestion input 63 ms after a tap. Worker-side latency percentiles require runtime telemetry. |
| Recording playback | All 13 criterion MP4s were present. One recording per story played in Chromium at 390 pixels. QA also verified each published file against its original. [Evidence gallery](https://nucleate-app-evidence.pages.dev/) |
| GitHub checks | GitHub passed the clean build and all 364 browser cases on the same integrated tree. [Integrated run](https://github.com/themariodiego/nucleate.app/actions/runs/46673633369) · [Current PR checks](https://github.com/themariodiego/nucleate.app/pull/11/checks) |

A later GitHub run exposed a phone test that waited for a synthetic middle-click to open a tab. Desktop still exercises the native middle-click. The touch test now opens the link rendered by the app in a fresh tab in the same signed-in browser. The notification refusal, receipt and unread-count assertions remain in place. Independent review approved the change, and the notification tests passed all 12 executions across three repetitions. [Notification regression](../../e2e/playbook-notification.spec.ts)

## Decisions made during implementation

- **NA-41.** Search includes the title, purpose and guide text and ignores case and accents. Section links use position, which keeps repeated headings distinct. Existing unheaded text remains readable. Chapter leads own the starter guide, and a missing review date is shown as unknown. These choices affect the reader or its seed data.
- **NA-42.** Restoring publishes a new version and preserves earlier history. Each publication records its author and time. Older versions without that information remain unattributed. A review is due six calendar months after the last review, or after creation when there is no recorded review. A new publication counts as a review. Chapter leads receive suggestions when there is no active individual owner.
- **NA-42.** Each author can resume their unpublished guides from the library in the same browser. Independent edits merge by field. If two tabs change the same field, the author chooses the wording to keep. A bell link identifies its intended recipient, and an older unbound notification address opens a recovery screen. Playbooks loads as one route to keep the application shell within budget.
- **NA-43.** A saved profile name satisfies the profile step. Team membership and a genuine claim count, and a successful connector exchange establishes the connection step. Expired, unrenewed connections without surviving proof count when the member next connects or renews. Historical guide visits that were never recorded become visible on the next visit.
- **NA-44.** Built-in steps can be enabled and reordered. A custom step is completed by the member. A nonempty completed checklist earns its award once, even if the lead later edits the list. An empty checklist earns nothing. The report includes active members. It puts a member first if they have unfinished steps, have never graduated, and their last progress on an enabled step or their join date is more than 14 full days ago. Within each group, longer membership comes first, then name.
- **NA-44.** For an older connection whose rotation proves the original exchange but whose exact original exchange time is unavailable, the report uses the grant’s creation time. A renewal does not restart the inactivity timer. The award is recorded when the application can first verify completion.

- **CI timing.** Two GitHub jobs reached the 45-minute limit. A slower runner reached case 277 of 364 despite installing the browser in about one minute. The full Checks job now allows 65 minutes. The single test that installs a fresh clone and runs the entire unit, lint and type suites allows seven minutes. All checks still run with their existing assertions. [Checks workflow](../../.github/workflows/checks.yml)

## Known gaps

Two medium findings affect accounts that share a browser. A previously open tab can list and reopen the former author's local unpublished drafts after another person signs in. Welcome reads or checklist actions in a stale tab can also credit the replacement member, or save a former lead's edits if both people are leads. The expected-recipient check for notification acknowledgement is already in place. The security review also tracks the 90-day expiry of suggestion notices and pagination of long suggestion histories. [Findings and proposed corrections](../reviews/epic-5-security-review.md)

Blocked or exhausted browser storage can limit draft conflict recovery or retention of navigation context across reloads. A bookmarked guide heading can reclaim focus after the reader moves, and an older More-sheet history entry can stall navigation. Other small review notes cover profile wording, step alignment and spacing above a retry message. [NA-42 review](../reviews/na-42-review.md) · [NA-43 review](../reviews/na-43-review.md) · [NA-44 review](../reviews/na-44-review.md)

The separate open product questions cover the wording of a missing chapter (Q63), production domain setup before Epic 12 (Q60), and who at HQ is responsible for member data (Q19). [Product-owner questions](../handoff/questions.md#open)

## Needs you

Try the preview, watch the recordings and review the two shared-browser findings when deciding whether to accept the epic. [Security review](../reviews/epic-5-security-review.md)

## To accept or send back

To accept Epic 5, merge PR #11 with a merge commit. GitHub then comments on that pull request with a link to the acceptance branch. Follow the link, create the board pull request, and merge it once its checks pass. That brings the Done statuses onto main.

To return an individual story, comment `send back NA-<number>: <reason>` on PR #11. GitHub will return that story and keep the others in their existing columns. [Acceptance from GitHub](../tracker/README.md#acceptance-from-github)
