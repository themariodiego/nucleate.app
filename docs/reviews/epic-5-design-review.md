# Epic 5 design review

**Approved.** The independent reviewer inspected the integrated experience at 390 × 844 and 1440 × 900. One-character playbook title links measured 44 × 44 pixels in both the library and task detail. The review found no must-fix issues.

## Screens and states

The review covered Board and its linked task, the member and lead More menus, the playbook library and reader, authoring and preview, draft conflicts, version comparison and restore, member suggestions and owner notifications, the Home checklist and completion feed, the connector chapter chooser and consent, and the lead progress report and checklist editor. It included keyboard navigation, Back and Forward, loading, empty, error, retry and restricted states. The reviewer inspected 176 screenshots of the combined product.

## Should fix

- **Home, both sizes.** “Fill in your profile” appears directly above a completed “Complete your profile” step. Name the optional profile detail the button opens so members can tell what remains. Local screenshot `test-results/design/epic-5/phone-home-checklist.png`.
- **Bookmarked guide, both sizes.** A member can tab from the loading reader to Notifications on the phone or Home on desktop. When the guide arrives, the bookmarked heading takes focus back. Keep the member’s navigation choice when they have already moved focus. Local screenshots `test-results/design/epic-5/phone-bookmark-before-response.png` and `test-results/design/epic-5/phone-bookmark-after-response.png`.

## Nit

- **Home, failed custom-step save.** The retry message touches the focus ring around “Mark complete.” Add a small vertical gap. Local screenshot `test-results/design/epic-5/phone-custom-error.png`.
