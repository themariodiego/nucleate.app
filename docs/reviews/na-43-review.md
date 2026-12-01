# NA-43 — Follow my onboarding checklist

**Verdict — Approved for QA.** Fresh code and design reviewers approved all three criteria after the first correction. The independent verification passed on `714694f`.

| Criterion | Coverage at first review |
| --- | --- |
| Home shows the five steps | AC1 shows the five actions on a phone. |
| Steps update automatically | AC2 exercises real reader and claim actions. AC3 checks the transition from pending team request to membership. |
| Completion gives XP once and a feed entry | AC3 checks the final award and repeated action. It needs to verify no award or feed entry at four steps or after an abandoned callback, then verify both after connecting. |

## Must fix

- Return the authorization callback independently of checklist writes. Record the connection at a confirmed token exchange or authenticated connector initialization, and distinguish unused grants from verified connections when recognizing existing members. A member can currently abandon the callback and still get 30 XP. See `apps/worker/src/connector/consent.ts`, line 172.
- Extend AC3 to establish zero onboarding XP and no completion line at four steps and after an abandoned callback. Complete the connection, verify one award and one line, and confirm the counts after a repeated connection.
- At both 390 × 844 and 1440 × 900, a valid 60-character chapter name makes the chooser buttons 536 px wide. Keep full names visible inside the controls, with wrapping and usable touch targets. Screenshot in `test-results/design/NA-43/long-chapter-choice.phone.png`.
- When a live update completes the focused checklist control, keyboard focus falls to the document body. Restore focus to the completed step or checklist heading whenever this update removed the focused element. Respect deliberate focus elsewhere. Screenshot in `test-results/design/NA-43/completed-while-focused.phone.png`.

## Follow-ups

The reviewers suggested a member-specific update for first claims, populated upgrade coverage for historical progress, a profile link whose wording reflects completion, a keyboard-accessible connector address and focus on the consent heading when chapter selection ends. The broad review checks are due after design and code approval.

## Review of the first correction

The reviewers checked the change from `07b914d` to `714694f`. Code and design approved. Home shows all five automatic steps. The browser test checks zero onboarding XP and no completion line after four steps and after an unused consent grant. A completed connection earns one 30 XP award and one feed line, including after a repeat connection.

Design checked the Home checklist and connector consent at 390 × 844 and 1440 × 900. A valid 60-character chapter name fits its chooser at both widths. The completed step takes focus when it replaces the active control and preserves an intentional move elsewhere. Approval, sign-in, unusable requests, loading, error and empty states were inspected.

The code reviewer suggested centering the connector address in the fast test as well as during the recording. The design reviewer suggested “Add a line about yourself” for the optional profile action above a finished profile step and aligning the expanded Claude step’s status circle with its title. None blocked review.

Independent checks on `714694f` passed typecheck, lint and formatting, all 1,090 unit and Worker tests, and all 306 browser cases. Five disjoint browser shards matched the full desktop and phone inventory exactly once with no skips, retries or failures. The backlog covered 30 of 30 Must Haves. Migrations, 179 isolation checks and both builds passed. The compressed shell was 171.6 KB against the 180 KB limit.
