# Chapter home currency · answer A50

**Verdict — approved, second review.** At `1e0f5c0` on `chore/chapter-home-currency` (base `5fec866`), a fresh code reviewer approved with no must-fix and found both must-fix of the first review closed, by code and by tests that fail without the fix. The correction changes no layout (`apps/web/src/settings/change.ts` and its test alone, under `apps/web/src/`), so the design look of the first review stands and was not repeated.

**Checks at `1e0f5c0`.** GitHub's Checks on the draft pull request [#17](https://github.com/themariodiego/nucleate.app/pull/17), the whole-suite run of record: success, 1,157 browser tests passed, none failed ([run](https://github.com/themariodiego/nucleate.app/actions/runs/47748249115/job/146394895526)). On the build machine at the same commit: `pnpm typecheck` and `pnpm lint` exit 0, `pnpm test` 1,347 unit and Worker tests pass, `pnpm check` exits 0 (isolation 230, shell 176.8 KB of 180), and `e2e/chapter-home-currency.spec.ts` passes 3 of 3 on the pinned browser.

| Criterion | Tests | Second code review |
| --- | --- | --- |
| C1 · A chapter starts in the currency of its home country | `e2e/chapter-home-currency.spec.ts:23` and `:59`; `apps/worker/src/operator/operator.test.ts:295` and `:360`; `apps/worker/src/chapter/chapter-store.test.ts:139`; `packages/shared/src/chapter.test.ts:77`; the four tests of `packages/shared/src/home-currency.test.ts` | ok |
| C2 · Two distinct leads for every positive estimate until a lead sets an amount, one for a zero estimate | `e2e/chapter-home-currency.spec.ts:88`; the unchanged AC1 and AC3 of `e2e/na-47.spec.ts`; `budgetLimitMinor: null` at the start in the two Worker tests | ok |
| C3 · A52 as built | The unchanged `apps/worker/src/api/proposals.test.ts:156` and `e2e/planning-recovery.spec.ts:411`; `apps/web/src/settings/change.test.ts:79`, with a case added at `:89`; `e2e/chapter-home-currency.spec.ts:83` | ok |
| C4 · A chapter that exists keeps its currency, and a lead can still change it | `apps/worker/src/chapter/chapter-store.test.ts:157`; the unchanged `e2e/planning-recovery.spec.ts:367` and `:411`; `e2e/chapter-home-currency.spec.ts:121` for the chapter's own unlisted currency chosen again | ok. No test saves another currency in a chapter with an unlisted one (should-fix 2 below). |

**The two must-fix of the first review, closed.**

1. `apps/web/src/settings/change.ts:66` drops what a control holds exactly as the chapter keeps it, before the schema reads the rest. `apps/web/src/settings/change.test.ts:96` fails without it on any platform, because its code `ZZG` is listed nowhere. For every setting of the form, no real change goes unsent and none is sent that the lead did not make: the early filter is the same comparison as the final one, and the one value that equals what is kept and must still be said, a limit beside a new currency, is put back at `:87`. Two behaviours differ from before, both consistent with the store: a kept time zone the browser does not name, chosen again, no longer blocks a save, and a size typed again as kept, in a chapter whose sizes are out of order, is no longer refused for the order.
2. `e2e/chapter-home-currency.spec.ts:115` saves a limit in the Zimbabwe chapter, and `:121` chooses EUR, then ZWG again, saves and reads it after a reload; a member's estimate is shown as `ZWG 125.50`. `apps/worker/src/operator/operator.test.ts:319` adds the PATCH with `expectedBudgetCurrency: 'ZWG'`, a proposal in ZWG and a refusal in DKK.

The first review's should-fix 1 (leaving an unlisted home currency is one-way) is left as built on purpose and asked as **Q99** in `docs/handoff/questions.md`. Should-fix 2 (the table's source) and 3 (one form of a currency) and the three nits were taken: `node scripts/home-currencies.mjs <supplemental directory of cldr-core>` reads a release again and says what differs.

## Should-fix after the second review

None blocks.

1. `apps/web/src/settings/change.ts:71` with `apps/web/src/settings/settings-form.tsx:179` and `:240` — a narrow case of the silent save remains. In a chapter at home in Zimbabwe, the lead saves EUR and chooses ZWG again while that save is under way. The form keeps the choice, the menu no longer offers ZWG, and Save then sends nothing and says nothing until another currency is picked. Drop a held currency the menu cannot offer when the kept one changes, or say words at the menu. It goes away with option A of Q99, which leaves this case out of what it says is built.
2. `apps/worker/src/operator/operator.test.ts:319` — no test saves another currency in a chapter whose home currency is unlisted; what Q99 says is built rests on one schema line. After the proposal, PATCH `{ currency: 'EUR', expectedBudgetCurrency: 'ZWG' }` and expect 200 with a null limit, then 400 for `{ currency: 'ZWG' }`.
3. `e2e/chapter-home-currency.spec.ts:101` — the test's premise is a comment. When the suite's Chromium lists ZWG, the test passes with or without the fix. Assert in the page that `Intl.supportedValuesOf('currency')` does not hold ZWG.
4. `e2e/chapter-home-currency.spec.ts:116`, `:128` with `:131`, and `:67` with `:69` — close-ups that name the field that is filled, two things that do not stand together, or two that may not fit one close-up. This change has no QA films, so nothing fails on it today.

Nits: `packages/shared/src/event-planning.ts:76` and `packages/shared/src/settings.ts:104` still read a currency as any string, beside "the one form" in `packages/shared/src/money.ts:8`; `scripts/lib/home-currencies.mjs:39` reads "came, has not gone" from whether the dates are present, not from the dates; `docs/ENGINEERING.md:75` says "`DK` or `SE`" where "such as" is meant; size, about 1,000 changed lines in 46 files, roughly half of them tests, where the one form of a currency and the CLDR script could each have been a change of their own.

## First review

**Verdict — send back.** At `5745fe0` on `chore/chapter-home-currency` (base `5fec866`), the fresh code reviewer found two must-fix. The design look, kept to Settings and the proposal form in a chapter started in Sweden, one started in Zimbabwe and Alpha, approved with no must-fix. The checks were not run by the orchestrator, because a must-fix stands.

This change is not a board story. Its criteria are the sentences of the product owner's answer A50 (was Q84), with A52 and A27 beside it, in `docs/handoff/questions.md`.

| Criterion | Tests | Code review |
| --- | --- | --- |
| C1 · A chapter starts in the currency of its home country, not in DKK whatever the chapter | `e2e/chapter-home-currency.spec.ts:23` and `:58`; `apps/worker/src/operator/operator.test.ts:295` and `:319`; `apps/worker/src/chapter/chapter-store.test.ts:139`; the four tests of `packages/shared/src/home-currency.test.ts` | ok |
| C2 · Until a lead sets an amount, every positive estimate needs two distinct leads, and a zero estimate one | `e2e/chapter-home-currency.spec.ts:87`; `budgetLimitMinor: null` at the start in the two Worker tests; the unchanged `e2e/na-47.spec.ts` AC1 and AC3, which now run in chapters that start with a settings row | ok |
| C3 · A52 as built: no conversion, a proposal keeps its amount and currency, a change of currency clears the limit | The unchanged `apps/worker/src/api/proposals.test.ts:156`, `apps/web/src/settings/change.test.ts:79`, `e2e/planning-recovery.spec.ts:146` and `:411`; `e2e/chapter-home-currency.spec.ts:82` adds the amount and currency kept | ok |
| C4 · A chapter that exists keeps its currency, and a lead can still change it | `apps/worker/src/chapter/chapter-store.test.ts:157` | weak. The second half has no test in a chapter whose home currency the platform does not list, the one case this change made new, and the settings form fails there (must-fix 1). |

## Must-fix

1. `apps/web/src/settings/change.ts:59`, with `packages/shared/src/settings.ts:56` and `apps/web/src/settings/settings-form.tsx:240` — the menu offers the chapter's own unlisted currency, but `changeFrom` reads everything the form holds by `settingsChangeSchema`, which refuses it. In a chapter at home in Zimbabwe: the lead chooses EUR, chooses ZWG again, types a limit or changes any other setting, and presses Save. The parse fails on `currency`, nothing is sent, the keyboard goes to the currency menu and no words are shown. Every later save fails the same way until the page is loaded again. Read from the code, not run. Right: a held setting that equals what is kept is no change before anything is validated, or the form's reading accepts the kept currency as the menu does; with a case in `apps/web/src/settings/change.test.ts` for a kept currency no platform lists, chosen again with a limit typed.
2. `e2e/chapter-home-currency.spec.ts:97` — the test for an unlisted home currency reads a menu and two labels and saves nothing, so it passes with the defect above. Right: in that chapter the lead sets a limit and saves it, chooses another currency and the chapter's own again and saves, and a member submits an estimate in ZWG that is shown as `ZWG 125.50`. Beside it, `apps/worker/src/operator/operator.test.ts:295` reads the settings of the Zimbabwe chapter only: add a PATCH of `budgetLimitMinor` with `expectedBudgetCurrency: 'ZWG'` and a proposal posted in ZWG.

## Should-fix

1. Leaving an unlisted home currency is one-way, and nothing says so (both reviewers). After "Settings saved." with another currency, ZWG is gone from the menu, a reload does not bring it back, and the server answers 400 to a request for it, while the retired ZWL stays on offer. In this browser it touches four home countries: CW and SX (XCG), SL (SLE), ZW (ZWG). `packages/shared/src/settings.test.ts:45` pins it as wanted and `docs/ARCHITECTURE.md` states it, but A27 and A50 say the currency is a lead's to change, and Q96 to Q98 do not ask it. Right: a chapter can always return to the currency it started in, or the limit is a question in `docs/handoff/questions.md` with what was built meanwhile. Screenshots: `test-results/design/chapter-home-currency/zw-settings-currency-saved-usd.desktop.png`, `zw-settings-menu-after-usd-saved.desktop.png`.
2. `packages/shared/src/home-currency.ts:11` — the 249 pairs are typed in by hand, and nothing in the repository or the commit message lets the reading from CLDR release 49 be repeated: no address, no date, no command. The tests pin 18 pairs and the shape of the rest. The reviewer read every pair against what it knows and found none wrong, and could not compare with CLDR itself. Wanted: the file and release read, the date, and the rule applied as a command or a short script.
3. `packages/shared/src/settings.ts:75` — a currency is said three ways in the shared package: any string here, three capitals in `packages/shared/src/proposals.ts:20`, and the platform's list at `settings.ts:56`. Read the kept currency by the one three-capitals schema.

## Nits

- `scripts/create-chapter.mjs:44` — the command puts the country in capitals before the route checks its form, so `--country ß` is sent as `SS` and starts a chapter in South Sudan's currency, which `newChapterSchema` refuses on purpose. Send what was typed, trimmed.
- `apps/worker/src/operator/operator.ts:109` — two letters that are no country are refused after the whole schema, so a wrong lead is named before a wrong country, against "the first that is wrong" in `packages/shared/src/chapter.ts:85`.
- `e2e/chapter-home-currency.spec.ts:64` — the step names only the currency menu for its close-up; the empty limit, half of what the step says, is asserted and not named.
- Settings, limit field after a save — an amount saved as 2500.50 comes back in the field as "2500.5" while the history says "SEK 2,500.50". Not part of this change; it serves every chapter.
- Size: 629 changed lines in 38 files, just over the limit of about 600; about 330 are tests.

## What holds

No new route. `POST /api/operator/chapters` is still behind `servedIn('local')`, the operator's token and no `Origin`, makes the chapter's id itself, takes the currency from the table and never from the request, and is still in the isolation suite. `start` stays among the methods a member's door does not hand over and still refuses a store that holds anything. In the accepted test files that changed, every removed line is a fixture or a call that gained `country` or the start's two settings: no assertion removed, weakened or skipped. No migration and no new dependency. The web app does not import the table.

On screen, at 390 by 844 and 1440 by 900: ZWG stands chosen in the closed menu and in the open one, in A to Z order; the labels read "Second approval above (SEK)" and "Budget estimate (ZWG)" on one line; errors name the currency; the Settings card is the same height as its skeleton; the proposal form draws no label until the currency is known, so DKK never flashes; Alpha shows DKK as before.
