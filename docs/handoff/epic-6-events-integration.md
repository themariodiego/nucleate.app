# Epic 6 event integration

The second formal crew correction is `eddcd37`, following the review of `ec4a1d7`. Concurrent budget edits can be compared and reconciled after reload. The original owner retains field errors and keyboard focus on return. Confirmation labels wrap within the budget column. Verification passed 566 browser cases, 1,203 unit and Worker tests and 220 isolation cases. The compressed shell is 177.7 KB and the crew screen is 5.4 KB.

The first formal crew correction is `365ee69`, based on the review of `de192ff`. Migration `0035_release_inactive_event_roles` reopens future roles for active members to claim when a holder is paused or removed. Roles on events that have started keep their holder. All SQL and snapshots through `0034` are unchanged. Owners can keep an unsaved budget draft when switching rows, and the verified owner returns to the same keyboard target. The corrected build passed 558 browser cases, 1,199 unit and Worker tests and 220 isolation cases.

## Initial integrated build

The NA-49 builder verified `7749cc4` against `0bb0b13`, which includes the accepted proposal, review, publication and registration flows. Migration `0034_event_crew` adds roles, budget lines and checklist links after the accepted `0033_direct_draft_receipt`. The 34 earlier SQL files and their snapshots match the review base byte for byte. The lead’s approval transaction stores the estimate on the event. A directly created event retains its own currency and an empty approved amount.

A populated upgrade preserved the proposal, published event and feed rows for a KWD 95.007 approval, and a direct JPY publication kept its empty estimate. A member also published an approved event and compared actual spending against its DKK 200.37 estimate through the normal crew screen. The full factory passed 550 browser cases, 1,196 unit and Worker tests and 220 chapter isolation cases. The compressed production shell measured 177.3 KB and the crew route 4.5 KB.

## Earlier staging rehearsal

`chore/epic-6-crew-integration` joins the NA-49 crew builder handoff at `1e82710` with proposal and registration staging at `284a1f4`. The verified candidate is `2304d18`. The three screens use the common chapter-member guard and browser helper from `aada2b8`. Story review and acceptance remain on their respective branches.

## Product and data

From the normal Events page, a member can start a proposal, reopen their proposals, open a scheduled event, sign up and open its crew. The event’s actual owner can see the roster and manage roles, checklist tasks and the budget. A registered member can claim an open crew role. The roster and budget stay owner-only after that member registers.

The first 32 chapter SQL files and journal entries, from `0000` through `0031`, match proposal and registration staging. Drizzle regenerated `0032_event_crew` from the installed `0031` snapshot. It adds `event_roles`, `event_tasks` and `event_budget_lines` plus `events.budget_currency` and `events.approved_budget_minor`.

SQLite 3.54.1 replayed the actual migrations against a populated `0031` database. All 31 prior tables retained their earlier columns and all eight seeded rows retained their values, including the proposal estimate and currency, comment, signup device zone and read reminder. The legacy event gained DKK currency and a null approval. The foreign-key check found no violations. The Worker upgrade tests also reopen chapters installed at `0026` and `0031` through the real migration entry point.

NA-47’s approval transaction should populate the event’s fixed currency and approved estimate in minor units. When integrating that branch, keep its published migration and snapshot, then regenerate any remaining crew-only changes from the resulting schema. The approval transaction alone may record the approved amount.

The standalone `:5249` database is preserved locally under `look/NA-49-standalone/state`. Its 93 files match the saved SHA-256 manifest. The integrated demo uses a separate fresh directory seeded with Alpha and Beta. Checks used synthetic accounts.

## Verification

The first normal-entry test also matched a member’s name in the navigation sheet. The corrected locator verifies the holder in the crew role list. All 92 desktop and phone cases subsequently passed on `a2c27da`. The combined shell on that revision measured 180.3 KB against a 180 KB limit.

The crew runtime schema now loads through `@nucleate/shared/crew`. Scheduled-event requests reuse the central HTTP client from their lazy route, and the proposal currency refusal is decoded within the proposal form. All product copy remains in `apps/web/src/text.ts`.

After merging the reviewed proposal receipt and focus changes, `check:budgets` at `17d1b35` inspected the demo link while the preview was still settling on the sign-in form. The logo was visible and the test subsequently filled the email field. Commit `2304d18` waits for that field before running the existing link, email, refusal and demo-door assertions.

On `2304d18`, `pnpm typecheck` passed. All 15 focused crew API, permissions, money and Worker upgrade tests passed. The nine desktop and phone browser specs passed 104/104 in 11.0 minutes on one worker and the same app at `localhost:5249`. They cover all three private screens during account replacement, verified-owner draft and keyboard restoration, late or refused writes and the normal proposal, registration and crew entry points. The preview and production checks passed, including content security policy and the demo door.

The production shell was 184,227 bytes compressed, 93 bytes below the 180 KB limit. The crew route measured 4.4 KB, proposals 4.1 KB, scheduled events 3.3 KB and the returning-member guard 1.0 KB. Each route has a 60 KB limit. The local server was stopped after testing.

The private local archive `look/NA-49-integration.zip` holds the focused results, migration snapshots, before-and-after rows and a screenshot of the combined flow. The full integration factory, independent QA and public evidence remain separate stages.
