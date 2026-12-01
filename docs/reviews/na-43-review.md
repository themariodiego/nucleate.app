# NA-43 — Follow my onboarding checklist

**Verdict — Send back, first review.** Independent review on `a6406ab...54c5a5a` found that consent alone earns credit for connecting Claude. The chooser also overflows for a valid chapter name, and a live checklist update can lose keyboard focus.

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
