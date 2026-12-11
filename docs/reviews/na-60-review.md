# Review 1 — NA-60 (Story 9.1: Keep my record)

- **Branch:** `story/na-60` (base `2c705c2`, reviewed head `778da0c`)
- **Date:** 2026-12-11
- **Verdict:** send back (code reviewer: send back; design reviewer: send back)

## Criteria → tests
- AC1: ok — `AC1: Growth shows my record: tasks I finished with dates, events I crewed, roles I held and playbooks I wrote @phone` (`e2e/na-60.spec.ts:167`)
- AC2: ok — `AC2: I can rewrite any line in my own words and hide a line @phone` (`e2e/na-60.spec.ts:209`)
- AC3: ok — `AC3: I can export my record as a PDF and as CV bullet points @phone` (`e2e/na-60.spec.ts:274`)
- AC4: ok — `AC4: Only I can see my record, unless I share it with a lead @phone` (`e2e/na-60.spec.ts:354`)

## Screens looked at
`/alpha/growth` (member filled, lead filled, all-four-sections filled, inline edit, inline edit validation error, hidden lines collapsed & expanded, all-hidden empty + Undo toast, no-entries empty, loading skeleton, load error, keyboard focus, CV bullet points sheet short & long, lead Shared with you card) at 390×844, 1440×900, and 320×568; `/alpha/growth/shared/<id>` (filled, empty, loading skeleton, load error, 404 refused, keyboard focus) at 390×844 and 1440×900.

## Must-fix
1. `apps/web/src/growth/growth-screen.tsx:209` — `mutate` calls `loaded.guard.deny(error)` on any `requiresAccessCheck(error)` (which includes 404) while `useMemberRows` uses `collection = true`, so a 404 from `PUT /record/entry` or `PUT /record/shares/:id` (e.g., a just-demoted lead or a stale entry key) triggers `denyRecipient` directly without checking `api.me` and locks the member out of the chapter shell. Use `ticket.report(error)` for object-scoped 403/404 write refusals (keep `guard.deny` for 401/412), show `words.notSaved`, and refresh the record.
2. `apps/web/src/growth/growth-screen.tsx:193` — Data-changing actions (`saveEntry`, `resetEntry`, `hideEntry`, `showEntry`, `toggleShare`) wait for the server round-trip instead of showing at once and rolling back with a message on failure (NF7); `Hide` (`apps/web/src/growth/record-entry-row.tsx:160`) and `Show` (`apps/web/src/growth/growth-screen.tsx:70`) show no loading or immediate state change at all, and clicking `Reset to original` (`apps/web/src/growth/record-entry-row.tsx:83, 126`) puts the loading spinner on `Save` instead of `Reset to original`. Apply optimistic updates for record edits, hide/show and share toggles with rollback + error toast on failure, and track reset loading separately from save.
3. `apps/web/src/growth/shared-record-screen.tsx:56` — `read` returns `memberId: expected` instead of `data.memberId` from the server payload, bypassing `tab-member`'s response identity check (`accept`), and line 83 only branches on `refused === 'failed'`, leaving any other `state.kind === 'refused'` (`not-allowed`, `unusable`) stuck on the loading skeleton forever. Return `{ memberId: data.memberId, data }` and handle any remaining `state.kind === 'refused'` with `<NotLoaded>`.
4. `/alpha/growth`, hiding a visible line and showing a hidden line (keyboard), 1440×900 and 390×844 — Pressing `Hide` on a `RecordEntryRow` or `Show` on a `HiddenRow` drops keyboard focus to `document.body`: both buttons pass native `disabled={busy}` instead of `loading` (dropping focus as soon as the request starts) and remove the row with no focus handoff. Per `docs/DESIGN.md` section 4 ("Button" and "Where the keyboard goes when its control leaves"), the pressed button should keep focus with a spinner while pending, and once the row leaves focus should move predictably to the same control on the next row (or previous row, section/card heading, or `Hidden lines` toggle), never to `document.body` (`test-results/design/na-60/growth-all-hidden-toast.desktop.png`, `test-results/design/na-60/growth-hidden-open.desktop.png`).
5. `/alpha/growth`, Sharing card (`LeadShareRow`), 320×568 — `flex-1 min-w-0` on the avatar/name column lets it shrink to ~50 px beside `Stop sharing` before `flex-wrap` triggers, slicing the lead's name mid-word across three lines ("Asta / Exa / mple") and squeezing "Can see your record." to one word per line. Give the person block enough minimum width to read comfortably (or stack the button underneath on narrow phones) so names never break mid-word beside the action button (`test-results/design/na-60/growth-filled.narrow320.png`).

## Should-fix
- `e2e/na-60.spec.ts:415` — Step 5 of AC4 (`Nora still cannot see Carl’s record`) only swaps cookies and asserts an API 404 without navigating the browser page or calling `closeUp`, so the evidence video still shows Carl’s shared record from Step 4 under Nora’s refusal caption. Navigate to `/${gamma.slug}/growth/shared/${ids.carl}` and assert `closeUp(title(page, 'You cannot see this record'))`.
- `e2e/na-60.spec.ts:339` — Step 4 of AC3 (`He can also download the CV bullet points as a text file`) has no `closeUp` and closes the sheet immediately without stopping the clock on the `CV bullet points downloaded.` toast. Stop the clock, assert `closeUp(page.getByText('CV bullet points downloaded.', { exact: true }))`, then resume and close.
- `e2e/na-60.spec.ts:192` — Step 4 of AC1 (`Roles held shows his chapter role and team coordinator role`) only passes `chapterRole` to `closeUp`, leaving `teamRole` outside the named close-up bounds. Pass both `closeUp(chapterRole)` and `closeUp(teamRole)` so both roles are framed together.
- `apps/web/src/growth/cv-bullets-sheet.tsx:78` — `GrowthScreen` passes `keepsSheets` to `VerifiedPanel` (`apps/web/src/growth/growth-screen.tsx:295`), which restores focus onto `[data-sheet-start]` on reopen, but no control in `CvBulletsSheet` sets `data-sheet-start` and closing does not guarantee focus returns to the `CV bullet points` button after a cover/reopen. Also at 390×844 and 320×568 with a longer record (~14 lines), the bullet region has no bounded vertical scroll and focusing `Copy bullets` at the bottom scrolls the sheet's title and opening sections off the top edge (`test-results/design/na-60/growth-cv-sheet-long.phone.png`). Keep the sheet header and action buttons visible while scrolling only the bullet preview region, mark the safe starting control (`Close`) with `data-sheet-start`, and restore focus to the trigger button on close.
- `/alpha/growth`, keyboard focus on `Hide` in `RecordEntryRow`, 390×844 — `-mr-16` pulls `Hide` 16 px into the 20 px phone card padding, leaving only 4 px to the card edge so the focus ring sits flush against the card border (`test-results/design/na-60/growth-focus-hide.phone.png`). Reduce the negative right margin on phones (`-mr-8 sm:-mr-16`).
- `/alpha/growth`, `Hidden lines (N)` toggle and wrapped `Reset to original` quiet buttons, 1440×900 and 390×844 — Because quiet `Button` has `px-24`, these left-aligned controls appear indented 24 px inward from the hairline divider, headings, and dates above them (`test-results/design/na-60/growth-filled.desktop.png`, `test-results/design/na-60/growth-edit-form.desktop.png`).
- `e2e/na-60.spec.ts:439` — Add browser tests for private tab-return protection (`returnToMemberTab`) and optimistic write failure + rollback.
- `apps/web/src/growth/growth-screen.tsx:1` and `apps/worker/src/chapter/record.ts:1` — Both exceed the ~300-line module guideline (`docs/ENGINEERING.md`, section 2); extract sharing/shared-with-you cards into `apps/web/src/growth/record-sharing.tsx` and split entry collection from mutations/sharing in `apps/worker/src/chapter/`.

## Nits
- `apps/worker/src/chapter/record.ts:60` — Filter `approvals` with `inArray(taskEvents.taskId, done.map((task) => task.id))` instead of querying all chapter approvals.
- `apps/worker/src/api/record.ts:86` — Avoid `bytes.buffer as ArrayBuffer` assertion; pass `new Uint8Array(bytes)` (or `bytes.slice().buffer`).
- `packages/shared/src/record-pdf.ts:147` — Wrap the chapter subtitle line with `wrapText` so a long chapter name cannot clip past the right margin.
- `apps/web/src/growth/record-entry-row.tsx:101` — Guard `Escape` close with `&& !saving`.
- `apps/worker/src/api/record.test.ts:358` — Remove the unused `clock` import and placeholder assertion.
- `/alpha/growth`, `Download PDF` and `CV bullet points` action row at 390×844 — Full-width when stacked below `sm`.
- `/alpha/growth/shared/<id>`, load error state — Include an `<h1>` heading landmark on the failed-load card.

---

# Review 2 — NA-60 (Story 9.1: Keep my record)

- **Branch:** `story/na-60` (base `2c705c2`, reviewed head `7d3685d`)
- **Date:** 2026-12-11
- **Verdict:** approve (code reviewer: approve; design reviewer: approve)

## Criteria → tests
- AC1: ok — `AC1: Growth shows my record: tasks I finished with dates, events I crewed, roles I held and playbooks I wrote @phone` (`e2e/na-60.spec.ts:168`)
- AC2: ok — `AC2: I can rewrite any line in my own words and hide a line @phone` (`e2e/na-60.spec.ts:210`)
- AC3: ok — `AC3: I can export my record as a PDF and as CV bullet points @phone` (`e2e/na-60.spec.ts:275`)
- AC4: ok — `AC4: Only I can see my record, unless I share it with a lead @phone` (`e2e/na-60.spec.ts:361`)

## Checks on reviewed head (`7d3685d`)
- GitHub Actions `Checks` run `48774487897` (PR #30): Lint pass, Types pass, Unit and worker tests pass, Database pass, Backlog check and budgets pass; Browser tests in progress (checked before merge).
- Local builder verification on `f46d0ed`: `pnpm typecheck` pass, `pnpm lint` pass, `pnpm test` 1,471/1,471 pass, `pnpm check` pass (255/255 isolation, shell 179.7/180 KB), `e2e/na-60.spec.ts` 10/10 pass.

## Must-fix
- None.

## Should-fix (for a later story)
- `e2e/na-60.spec.ts:197` — Scroll `rolesList` or both `chapterRole` and `teamRole` into view before `closeUp`.
- `apps/web/src/growth/use-growth-record.ts:105-112` — Call `loaded.refresh()` when an out-of-order earlier mutation resolves after a later one.
- `/alpha/growth`, loading, 390×844 and 320×568 — Make the two export button skeletons full-width below `sm` to match the stacked buttons (`test-results/design/na-60-r2/growth-loading.phone.png`).
- `/alpha/growth`, filled (long dates / `Edited`), 320×568 — Align wrapped `Edit`/`Hide` buttons consistently with the left edge below `sm` (`test-results/design/na-60-r2/growth-full-4sections.narrow.png`).
- `/alpha/growth/shared/<id>`, filled — Pass `activeOptions={{ exact: true }}` to `Back to Growth` so TanStack Router does not set `aria-current="page"` (`test-results/design/na-60-r2/shared-record-filled.desktop.png`).

## Nits
- `packages/shared/src/record.ts:122` and `packages/shared/src/record-pdf.ts:148` — Avoid prepending `Nucleate ` when `record.chapterName` already includes it.
- `apps/worker/src/chapter/record.ts:87` — Treat `change.text === target.original` as reset (`null`) instead of marking `Edited`.
- `apps/web/src/growth/use-growth-record.ts:184-186` — Restore focus to the rolled-back row or heading if hiding the only visible entry fails and rolls back.
- `/alpha/growth`, Shared with you card — Add trailing full stop to `Shared on 11 Dec 2026.` to match neighbouring sentences.

---

# Review 3 — NA-60 (Story 9.1: Keep my record)

- **Branch:** `story/na-60` (delta `cfcffd7...e222056`)
- **Date:** 2026-12-11
- **Verdict:** approve (code reviewer: approve, 0 must-fix, 0 should-fix; design reviewer: approve, 0 must-fix, 0 should-fix, 0 nits)

## Nits
- `apps/web/src/growth/cv-bullets-sheet.tsx:39` — Reset `notice` whenever `open !== prevOpen` so a late clipboard promise cannot leave a stale notice on next open.
- `apps/web/src/growth/cv-bullets-sheet.tsx:107` — Keep the `role="status"` live region mounted alongside `role="alert"`.
