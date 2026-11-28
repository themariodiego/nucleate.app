# Review of NA-35, story 3.8: start from a template

## First pass (28 November 2026)

Range `57bbbbe..98532a7` on `story/na-35` (code head `e573210`, then documents and the spec's close-ups). A fresh code reviewer read from git; a fresh design reviewer looked at 320 by 568, 390 by 844, 1024 and 1280 by 800, at 200% and in forced colours, as a lead and a member, with axe clean on every state; the orchestrator ran the five checks alone on `ee0d25a`: typecheck pass, lint pass, 1031 tests, the browser suite 247 of 252 in 14.1 minutes with every failure outside the story (story 1.4's two tests, which read GitHub, where the account's billing stops the runs; three of the demo inbox's on the cold app after a container restart, 7 of 7 alone), `pnpm check` pass with isolation 160 of 160 and the shell at 163.0 KB of 180.

**Verdict: approved by both reviewers, no must-fix. Returned for one short pass** on the should-fix items, as for stories 3.2, 3.4 and 3.5: three proving toasts are never named for a close-up, which QA has returned films for.

Criteria: both proven by their tests (`e2e/na-35.spec.ts:46, 233`), red without the code: a template saved from a task's page and from the new form, the form filled from one and the task published as any task (A32's rule untouched), a second title refused, a delete through the sheet, a member refused on screen and by the server; Gamma fresh and Alpha after a reset offer the three starting templates, each with why, done and a size. Rule 1 holds: both routes reach the store through the door; `can(actor, 'publish-tasks')` is asked before any row, so a member's write is 403 before a lookup and the list hands them nothing; both routes in the isolation suite with Beta's record and a body; migration `0014` adds one table; demo words alone. `publish-tasks` reused is sound: those who see the menu are those who may publish (A34). Earlier tests adjusted (counts), none weakened. The product owner's answer A42 keeps templates as built for now (Q77).

### Short pass (taken now)

Code:

- `e2e/na-35.spec.ts:84, 156, 171`: the proving words of three steps are toasts ("Saved as a template.", "This template exists already.", "Template deleted.") and none is named for a close-up; on a phone they cannot be read (QA has returned films for this).
- `apps/web/src/tasks/activity.tsx:424`, `tasks/templates.tsx:178`: both callers map `deleteAsk.delete` to `confirm`; name the catalogue key `confirm` so `AskSheet` takes the words whole.
- `templates.tsx:127-136`: a 403 on delete is "That did not work. Try again." where a 403 on save shows the page for the role; one way for both.
- `task-form.tsx:103-106`: any failure of `newTemplateSchema` is told as a missing title.

Design:
- The Template group on the form is drawn exactly as the task's fields with no line between it and Title, so it reads as the first property of the task rather than a tool that fills the form; a line under the group (as `ControlGroup` parts groups on the task page) or its own small heading.
- The form's skeleton draws the pills for "Save as template" and "Cancel" at the card's left while the real quiet buttons' words are centred (pre-existing placement, kept by this story); put the shape where the words will be.
- "Delete this template" sits indented under the hint with a blank line above it on a phone; the task page's group heading "Template" is a noun where the other groups say what will happen ("Keep as a template"); the shared ask sheet is not on the components page.

### Nits

Inline `...{ }` spreads to please Prettier; title uniqueness is case-sensitive (documented); `templateSchema` repeats six fields by hand; no browser step saves a template from a draft or suggestion form, though the button stands there.

### Carried to the gate

Axe's "incomplete" on a phone sheet's button labels (the shared `Sheet` under the bar, the same note on the comment's delete sheet and the leave sheet); quiet buttons in forced colours rely on the browser's own border, unverified by eye. A chapter from before migration `0014` gets no templates (right while none exists outside the local app; revisit before the first real chapter, Epic 12); the welcome playbook's text names the example tasks and not the templates (the product owner's words).

### Size

About 650 lines of product code against the aim of 400. Separable before the feature: the `AskSheet` extraction (about 115 lines), the skeleton pill, the `idIn` move; the three starting templates as a commit after the routes. Not split now; noted for the epic report.

## Second pass (28 November 2026)

Range `299574e..2d1be39` on `story/na-35`, the short pass. The same code reviewer read the diff from git; the same design reviewer looked again at 320, 390 and 1280 with axe clean; the orchestrator ran the five checks alone on `c7d56af`: typecheck pass, lint pass, 1031 tests, the browser suite 252 of 254 in 11.4 minutes with the two failures story 1.4's reads of GitHub, which cannot start runs while the account's billing stops them, `pnpm check` pass with isolation 160 of 160 and the shell at 163.1 KB of 180.

**Verdict: approved, In Review → In QA.** No must-fix from either reviewer.

What held: the three toasts are named for a close-up under a paused clock; `deleteAsk.confirm` serves both sheets and neither caller maps; a lead's 403 on delete shows the page for the role (red before, forced through the browser); "Save as template" reads the title alone, the comment's reason true; the Template group parted by a line; the skeleton's pills where the words are; "Delete this template" a dense secondary; "Keep as a template" on the task page; the ask sheet on the components page (red before). Nothing under the Worker or `shared` changed; no earlier spec changed.

### Carried

- Gate: the first pass's list (a chapter from before migration `0014` gets no templates, revisit before the first real chapter; the welcome playbook names the example tasks and not the templates; axe's "incomplete" on a phone sheet's labels under the bar; quiet buttons in forced colours unverified by eye); Q77 is answered as built for now (A42).
- Gate: after the 403 page takes the form's place (a save's or a delete's) the keyboard is on body, not the screen.

## Third pass (28 November 2026)

Range `1c10fd5..4487195`: `e2e/na-35.spec.ts` alone, after QA returned criterion 2 for a film that showed a closed menu where the three starting templates should be seen (a native menu cannot be filmed open). Each template is now chosen in turn in both chapters with a close-up on the filled title and the chapter named; the clock is installed once per test. No product code, so no reviewer was asked again; the orchestrator confirmed the diff's one file, typecheck, lint and the spec (4 of 4). **In Review → In QA.**
