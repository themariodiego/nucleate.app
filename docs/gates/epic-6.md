# Epic 6 · Events

**The independent whole-epic gate passed. All six stories are In Acceptance.** Code, design, security and technical reviewers completed their checks. The product owner can try the preview and decide whether to accept the Events pull request. [Pull request #13](https://github.com/themariodiego/nucleate.app/pull/13) · [Reviewed integration](https://github.com/themariodiego/nucleate.app/tree/b935be42e90cb1811f61bf5fe7662d05c0a4fcd2) · [Whole-epic verification](https://github.com/themariodiego/nucleate.app/actions/runs/47664867627)

Members can find chapter events, propose one, reserve a place or join a waiting list. Leads can review proposals and ask for a second approval before a chapter spends money. Event crews can plan tasks and budgets, check in attendees and publish lessons in the chapter feed.

## Try the preview

Open the demo with the preview code and choose a demo member. [Preview](https://demo.nucleate.app/demo)

1. In Alpha, choose **Alma Example**. Open **Events → Winter welcome evening** to sign up and download the calendar file. Open **Your proposals → Open lab afternoon** to read Asta’s question. Under **Poster exchange → Event crew**, inspect or edit the budget. Open it in two tabs and switch accounts in one, then return to the other.
2. As **Anton Example**, submit a zero-budget meetup. Switch to **Asta Example**, open **Review proposals** and approve it. Return as Anton, open **Event drafts**, set the date, location and capacity and publish. The NA-47 films also show a proposal one minor currency unit above the chapter limit.
3. In Beta, choose **Bjarke Sample**. On the day the demo was reset, open **Volunteer open house → Event crew** and check in Birk. As **Bodil Sample**, open **Meet the outreach team**, record turnout and lessons, and publish. Switch back to Bjarke to see the feed entry and crew award.

## Stories and recordings

| Story | Criteria | Factory rounds and returns | Evidence |
| --- | ---: | --- | --- |
| NA-45 · See events | 3/3 | 6 original rounds, then 2 after the first gate and 2 + 1 + 2 for the publication correction. Three story-review and two whole-epic returns. | [Events and calendar](https://nucleate-app-evidence.pages.dev/na-45/) |
| NA-46 · Propose an event | 2/2 | 5 + 1 + 1 + 3 original rounds, then one product round after the gate. Three story reviews and one gate return. | [Proposal and lead response](https://nucleate-app-evidence.pages.dev/na-46/) |
| NA-47 · Approve or decline a proposal | 3/3 | 7 + 5 + 4 rounds, then 1 + 1 after the gate. Three story reviews and one gate return. | [Approval and publication](https://nucleate-app-evidence.pages.dev/na-47/) |
| NA-48 · Sign up for an event | 3/3 | 7 + 2 + 1 + 2 rounds. Three story review returns. | [Waiting list and roster](https://nucleate-app-evidence.pages.dev/na-48/) |
| NA-49 · Run the event as a crew | 3/3 | 6 standalone rounds, then 2 + 1 + 1 integrated. Two review returns. | [Crew, tasks and budgets](https://nucleate-app-evidence.pages.dev/na-49/) |
| NA-50 · Check people in and wrap up | 3/3 | 33 build handoffs. The last four corrections took 1, 1, 3 and 1 factory rounds. The board records 26 story-review returns, one QA return and five previous whole-epic returns. | [Check-in, lessons and XP](https://nucleate-app-evidence.pages.dev/na-50/) |

## Whole-epic checks

- **Full regression.** All 14 jobs passed on `b935be42`. Typecheck and lint passed, along with 1,256 unit and Worker tests in 92 files. The eight downloaded browser receipts matched their published hashes and the independently listed 720 desktop and 420 phone cases, each passing once. All 221 isolation tests passed, the empty-database migrations matched the schema and the backlog covered all 30 Must Haves. [Full run](https://github.com/themariodiego/nucleate.app/actions/runs/47664867627) · [Inventory and production checks](https://github.com/themariodiego/nucleate.app/actions/runs/47664867627/job/146136009735)
- **Accessibility and design.** At each width, 197 first-attempt journeys in 33 specifications produced 464 completed WCAG 2.2 A/AA scans across 397 named states. All 928 scans had a matching case and label at the other width. There were zero violations, incomplete scans, skipped or flaky cases. Independent design reviewed 299 screenshots and approved all six journeys, with one follow-up on the first invalid wrap-up field. [Phone scans](https://github.com/themariodiego/nucleate.app/actions/runs/47664867627/job/146131512751) · [Desktop scans](https://github.com/themariodiego/nucleate.app/actions/runs/47664867627/job/146131512785) · [Design review](../reviews/epic-6-design-review.md)
- **Reads and interaction.** Thirty warm reads per route gave p95 round-trip times of 24.0 ms for Events, 35.4 ms for event detail, 33.5 ms for crew and 39.9 ms for proposals. Editing a budget line showed feedback in 37.4 ms. The production shell and largest route used 180,324 and 9,926 gzip bytes. The preview used 182,986 and 9,045 bytes. The shell and route limits are 184,320 and 61,440 bytes. [Measurements](https://github.com/themariodiego/nucleate.app/actions/runs/47664867627/job/146131512742)
- **Published films.** All 17 public MP4s matched their approved originals by byte count and SHA-256 and decoded end to end. Each played, sought to its midpoint and resumed in a 390-pixel browser. The films range from 13.24 to 37.52 seconds. [Film verification](https://github.com/themariodiego/nucleate.app/actions/runs/47664867627/job/146131512726) · [Gallery](https://nucleate-app-evidence.pages.dev/)
- **Cold mobile performance.** Independent Lighthouse runs used 390 × 844, Fast 4G and 4× CPU slowdown. Five signed-in loads per route gave median largest contentful paint of 1.202 s for Events, 1.095 s for event detail and 1.874 s for crew. The ranges were 1.096–1.264, 0.971–1.185 and 1.746–1.916 s. Three unsigned loads per public route gave medians of 1.059 s for sign-in, 1.567 s for the demo door and 1.781 s for Components. All 24 valid loads met the 2 s LCP and 0.05 CLS budgets, with zero layout shift. One additional detail navigation yielded an invalid Lighthouse report after the local Worker returned HTTP 200. The reviewer kept the failure and the four valid observations already taken. An identically configured replacement verified the heading, seeded content and successful document and API responses and measured 1.185 s. The separate hosted browser timing also passed on the three unsigned routes. [Hosted measurement](https://github.com/themariodiego/nucleate.app/actions/runs/47664867627/job/146131512742) · [Budgets](../ENGINEERING.md#4-performance-budgets)
- **Security.** Independent static review found zero high, two medium and three low issues. The owner-approved private event records remained protected. The two medium findings concern cached identity in the shared shell and session-cookie updates during a delayed live connection. [Ranked security review](../reviews/epic-6-security-review.md)
- **Preview.** The deploy job confirmed that the demo code revealed exactly ten demo people and signed an Alpha lead in and out. Outside checks confirmed the health response and the code field for a visitor. All 16 preview smoke cases passed. The regular GitHub Checks and Preview run again on the pull request containing this report. [Signed preview verification](https://github.com/themariodiego/nucleate.app/actions/runs/47664852958/job/146130383406) · [Pull request checks](https://github.com/themariodiego/nucleate.app/pull/13/checks)

<details>
<summary>Cold mobile LCP observations in milliseconds</summary>

| Route | Valid cold observations (ms) | Median (ms) |
| --- | --- | ---: |
| events | 1202.2, 1095.7, 1258.6, 1263.8, 1195.1 | 1202.2 |
| detail | 1095.2, 1185.1, 1051.6, 1118.9, 970.8 | 1095.2 |
| crew | 1874.3, 1746.4, 1878.0, 1916.2, 1819.7 | 1874.3 |
| signIn | 1304.6, 1040.6, 1058.5 | 1058.5 |
| demo | 1530.2, 1602.1, 1566.6 | 1566.6 |
| components | 1892.4, 1590.3, 1780.8 | 1780.8 |

All 24 layout-shift scores were zero. The full measurement bundle has SHA-256 `8d739639cde3116816bb0254a7415fa182a7399a6cae30e3760d31710c05dc9c`.

</details>

## Product decisions

- **NA-45** displays event times in the member’s saved zone, falling back to the device zone. Calendar exports use UTC instants that receiving calendars can display locally.
- **NA-46, NA-48 and NA-49** share the signed-in chapter member check approved in Q81–Q83. Returning tabs cover private proposals, event rosters and crew budgets. The standardized two-tab tests include returning authors, replacement accounts, failed writes and lost replies. [Shared review](../reviews/epic-6-tab-member-review.md)
- **NA-47** keeps the proposal’s currency and estimate. Q84–Q86 leave new chapters in DKK and require two distinct leads on every positive estimate until a threshold is set. A lead can review their own proposal. Its owner and active chapter leads can edit or publish an approved draft. A positive estimate in a former currency needs two approvals. [Working defaults](../handoff/questions.md)
- **NA-48** offers a cancelled place to the earliest eligible member on the waiting list. Previous-day reminders use 09:00 in the member’s saved zone or the zone recorded at signup. Q92 retains the signup zone in an active member’s historical record and removes it when membership ends. [Working default](../handoff/questions.md)
- **NA-49** compares actual spending to the approved estimate saved with the draft. Direct or older events without an estimate say so. A budget owner can reconcile concurrent changes to individual lines.
- **NA-50** allows the owner and crew to tick or untick confirmed attendees on the event day until the event ends. The owner’s headcount can include walk-ins. Roles close at the end. Publishing fixes the report and credits 15 XP once per person who held a role. Q87 and Q88 leave later changes to attendance, published reports or crew awards with the owner. [Working defaults](../handoff/questions.md)
- **Q90** preserves the original member’s unsent work and selected text while an editable notification destination is covered. A verified original member can resume. A replacement account receives recovery, and an expired notice offers an inbox link. [Owner decision](../handoff/questions.md)
- **Q89 and Q91** keep a non-secret registration reference available to match an unfinished registration, and retain member-scoped budget and wrap-up drafts on the same device after explicit sign-out. [Working defaults](../handoff/questions.md)

## Follow-ups and manual checks

- **Two medium security findings remain.** On a slow or offline return, the Home greeting and open More sheet can retain the previous member’s identity while a replacement account is checked. A delayed response from the shared live connection may also clear the newer member’s sign-in. The first behavior predates Events, and Events adds subscribers to the existing live transport. The reviewed event drafts, rosters, budgets and notification editors remained covered. [Security findings](../reviews/epic-6-security-review.md)
- **Three low findings remain.** A demoted lead may retain an already-open proposal until it rechecks. A signed-out live connection may receive a payload-free signal about proposal activity. An unchanged signup retry can prompt a redundant reminder scan and tab refresh. [Security findings](../reviews/epic-6-security-review.md)
- **Keyboard follow-up.** When several wrap-up fields are invalid, the first visible error can be the attendance count while focus moves to a lesson field. An earlier review also recorded that the crew’s event-task link opens the full chapter board and that past events can retain setup-checklist wording. [Design findings](../reviews/epic-6-design-review.md)

A standard calendar file passed validation in two independent parsers. Import a downloaded file into the native Google Calendar, Outlook and Apple Calendar apps to check their individual import experiences. For a direct draft renamed before title history existed, the earliest recoverable title is the one recorded at upgrade. [Calendar review](../reviews/na-45-review.md) · [Draft review](../reviews/na-47-review.md)

## Story verification

NA-47’s approval correction passed independent review and QA. Its three published recordings cover approval, a second approval above the threshold and publication of the accepted proposal. [NA-47 review](../reviews/na-47-review.md) · [NA-47 QA](https://github.com/themariodiego/nucleate.app/actions/runs/47346317859)

NA-50’s final code, design and privacy review passed on `052749e6`. The independent browser run passed all 1,140 cases. Visual QA judged the three original films from `09763fe6` at native size and 390 pixels, including the saved check-in, attendance and lessons, and the feed entry and single 15 XP award. A phone test in the first supplemental run timed out opening a task before reaching its editor. That group passed 87 of 88 cases. The same test then passed six local repetitions and the entire 88-case phone group on the unchanged revision. All 524 cases across the four supplemental groups passed on the independent run. The original timeout’s cause remains undetermined. [NA-50 review](../reviews/na-50-review.md) · [Original recording](https://github.com/themariodiego/nucleate.app/actions/runs/47661620636) · [Supplemental checks](https://github.com/themariodiego/nucleate.app/actions/runs/47662761286)

## Earlier gate results

At `efbe968e` the gate returned NA-45 and NA-50. Publications opened from Home needed to cover their contents, and person and publication reads from notifications needed to preserve a later account's session. Independent design approved 75 states at each width. The integrated browser suite passed 1,069 of 1,070 cases, all 668 accessibility scans passed, and all 17 public films matched their originals. Subsequent NA-45 QA verified the publication and calendar corrections through three films and 201 supplemental cases. [Gate report](https://github.com/themariodiego/nucleate.app/blob/ed9e27eb10535935fcdf3df45a8fac8cf90f31f8/docs/gates/epic-6.md) · [NA-45 QA](https://github.com/themariodiego/nucleate.app/actions/runs/47637992928)

At `8048ab5` the gate returned NA-46 for a proposal read that could affect a replacement session, and NA-50 for a native-tab test that timed out. The independent run passed 1,066 of 1,070 browser cases. The separate PR Checks passed all 1,070. All 668 accessibility scans and all 17 film comparisons passed. Previous gate reports also record the native Home and inbox destinations, roster privacy and crew page performance. [Gate history](https://github.com/themariodiego/nucleate.app/blob/106435c28e3c81847326f307e90b591836f58de1/docs/gates/epic-6.md)

## Accept or return

To accept Epic 6, choose **Create a merge commit** on the pull request. GitHub posts a link for the board update. Open it, choose **Create pull request** and merge that board update after its check passes. To return a story, comment `send back NA-<number>: <reason>` on the epic pull request. [Acceptance from GitHub](../tracker/README.md#acceptance-from-github)
