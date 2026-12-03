# Epic 6 · Design review

**Initial verdict · return NA-47.** An independent reviewer used the integrated app at `b0df92f` on a 390 × 844 phone and a 1440 × 900 desktop. The review covered all six Events stories, the chapter Board, Home, XP and notifications. It included keyboard, touch, loading, empty, success and recovery states. The reviewer inspected 95 screenshots at each size.

| Priority | Finding |
| --- | --- |
| Must fix · NA-47 | Publishing a draft with only Location missing or Capacity set to 100001 produces the same generic checklist. Focus stays on Publish and the invalid field has no associated explanation. Identify each invalid field, explain the correction and focus the first. This is required by WCAG 2.2 criterion 3.3.1. The existing end-before-start message demonstrates the intended behavior. See `phone-draft-only-location-missing.png`, `desktop-draft-capacity-over-limit.png` and `phone-draft-end-before-start.png`. |
| Should fix · NA-48 | On past events the owner’s reservation list still says “Who’s coming” and “Nobody has signed up yet.” Past-tense signup wording would distinguish reservations from recorded attendance. See `phone-past-owner-roster.png`. |
| Nit · NA-45 | The lead sees four proposal and draft links before the first event date. Giving the dates earlier visual priority would make the schedule easier to scan. See `phone-discovery-filled.png`. |

Screenshots are under `test-results/design/epic-6/` in the independent design checkout. No other must-fix design finding was reported.
