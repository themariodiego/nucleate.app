# Epic 6 · Events

**Gate returned NA-50 on 5 December 2026.** All six stories entered this check on `dceebb1`. NA-50 returned to In Progress. Five stories remain In Acceptance. The Events pull request is open as a draft. [Pull request #13](https://github.com/themariodiego/nucleate.app/pull/13) · [Frozen whole-epic run](https://github.com/themariodiego/nucleate.app/actions/runs/47475543274)

## Required corrections

1. **Verify an editable task reached through the notification inbox.** Home retains the notice and recipient when it opens a task. The inbox dropped them after its redirect. The original member must be able to resume an unsent hand-in after verification, and the replacement member must see account recovery. [Security review](../reviews/epic-6-security-review.md)
2. **Make the changed-account browser test reliable during a native new-tab open.** Seven of eight browser shards passed. The eighth passed 68 cases and failed one when Playwright observed a response before the new navigation frame was available. It ended before asserting the recipient or read receipt. The final inventory and `pnpm check` job did not run. [Failed test and trace](https://github.com/themariodiego/nucleate.app/actions/runs/47475543274/job/145535616678)
3. **Meet the crew screen’s two-second mobile paint budget.** The signed-in crew’s largest contentful paint ranged from 1.974 to 2.309 seconds across five cold Lighthouse loads, with a median of 2.130 seconds. Four loads exceeded the budget. Waiting for chapter verification, then the screen’s code, then the authorized crew data delayed the checklist. Loading public screen code earlier can preserve the private data check. [Performance requirements](../ENGINEERING.md#4-performance-budgets)

## Checks completed on the returned revision

| Check | Result |
| --- | --- |
| Types, lint, unit and Worker tests | Typecheck and lint passed. All 1,237 tests in 92 files passed. [Whole-epic run](https://github.com/themariodiego/nucleate.app/actions/runs/47475543274) |
| Design and accessibility | The designer approved the six journeys and recorded three should-fix items. At each width, 32 journeys produced 95 axe observations with zero violations and zero incomplete checks. [Design review](../reviews/epic-6-design-review.md) · [Phone](https://github.com/themariodiego/nucleate.app/actions/runs/47475543274/job/145535616593) · [Desktop](https://github.com/themariodiego/nucleate.app/actions/runs/47475543274/job/145535616655) |
| Security | Six medium and two low findings, including the Q90 return. The reviewer found no high issue. [Ranked findings](../reviews/epic-6-security-review.md) |
| Private-page performance | A seeded, compiled local app served through HTTP/2 was measured at 390×844 under 4× CPU slowdown and Fast 4G. Five cold browser profiles per signed-in route gave median LCP of 1.324 s for the event list, 1.338 s for event detail and 2.130 s for crew. All 15 layout-shift scores were zero. |
| Public-page performance | Three cold Lighthouse runs per unsigned preview page gave median LCP of 1.076 s for sign-in, 1.625 s for the demo door and 1.652 s for Components. All nine layout-shift scores were zero. The separate hosted browser timing passed on the same three routes. [Hosted measurements](https://github.com/themariodiego/nucleate.app/actions/runs/47475543274/job/145535616578) |
| Reads, interactions and bundles | Thirty warm reads per endpoint gave local round-trip p95 values of 23.50 ms for Events, 21.97 ms for event detail, 24.11 ms for crew and 21.42 ms for proposals. Editing a budget line produced visible feedback in 44.8 ms. Production and preview shells used 180,699 and 183,393 compressed bytes against the 184,320-byte cap. The largest routes used 9,800 and 8,865 bytes against 61,440. Worker-only field telemetry was unavailable. [Measurements](https://github.com/themariodiego/nucleate.app/actions/runs/47475543274/job/145535616578) |
| Preview | The deployment’s own check opened the demo door with its code. Independent public checks confirmed a healthy endpoint and refusal of unsigned requests for people and notifications. [Deployment](https://github.com/themariodiego/nucleate.app/actions/runs/47475539523/job/145533981480) |
| Evidence | All 17 public MP4s matched their originals by size and SHA-256, decoded completely and played and sought in a 390-pixel browser. NA-47 and NA-50 contributed three freshly published QA recordings each. [Public playback run](https://github.com/themariodiego/nucleate.app/actions/runs/47475543274/job/145535616591) · [Gallery](https://nucleate-app-evidence.pages.dev/) |

Q91 records the nonblocking owner decision about retaining unsaved private drafts after an explicit sign-out. [Owner questions](../handoff/questions.md)
