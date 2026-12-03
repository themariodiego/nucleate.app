# Epic 6 · Private event data when a tab returns

**Approved at `aada2b8`.** An independent reviewer inspected the shared member check, its test helper and the proposal and crew assertions that distinguish a failed save from a lost acknowledgement. The first review requested one test correction and one stronger assertion. Both were verified on the updated code. Each story also has its own independent review and QA stage.

| What the reviewer checked | Result |
| --- | --- |
| Private data on return to a tab | The guard hides private content and accepts only a current response for the expected chapter member. Superseded reads, a changed member and unmounting invalidate stale results. |
| Retry after a temporary read failure | A 503 keeps the private content covered. Pending write outcomes can return after a successful check of the same owner. Identity or access loss discards them. |
| Refused save and lost acknowledgement | The first helper always forwarded the write before returning a simulated failure. Its explicit pre-commit refusal now reaches the Worker zero times. The separate lost-acknowledgement case commits the write before the reply fails. |
| Private data while the other account is active | The helper now checks the original page both immediately after switching accounts and before it receives focus again. |

The proposal regression checks the actual submission ID. A refused write returns 404 before retry and 200 after it. The crew budget regression checks zero saved lines before retry, then one saved line and the expected total. All three event branches adopted the same helper. This shared-code verdict comes from source and test inspection. The story reports record execution on their own revisions.
