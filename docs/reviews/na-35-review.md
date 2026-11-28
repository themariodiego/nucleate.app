# Review of NA-35, story 3.8: start from a template

## First pass (28 November 2026)

Range `57bbbbe..98532a7` on `story/na-35` (code head `e573210`, then documents and the spec's close-ups). A fresh code reviewer read from git; a fresh design reviewer looked at 320 by 568, 390 by 844, 1024 and 1280 by 800, at 200% and in forced colours, as a lead and a member (its findings below); the orchestrator ran the five checks alone on `ee0d25a`: typecheck pass, lint pass, 1031 tests, the browser suite 247 of 252 in 14.1 minutes with every failure outside the story (story 1.4's two tests, which read GitHub, where the account's billing stops the runs; three of the demo inbox's on the cold app after a container restart, 7 of 7 alone), `pnpm check` pass with isolation 160 of 160 and the shell at 163.0 KB of 180.

Criteria: both proven by their tests (`e2e/na-35.spec.ts:46, 233`), red without the code: a template saved from a task's page and from the new form, the form filled from one and the task published as any task (A32's rule untouched), a second title refused, a delete through the sheet, a member refused on screen and by the server; Gamma fresh and Alpha after a reset offer the three starting templates, each with why, done and a size. Rule 1 holds: both routes reach the store through the door; `can(actor, 'publish-tasks')` is asked before any row, so a member's write is 403 before a lookup and the list hands them nothing; both routes in the isolation suite with Beta's record and a body; migration `0014` adds one table; demo words alone. `publish-tasks` reused is sound: those who see the menu are those who may publish (A34). Earlier tests adjusted (counts), none weakened. The product owner's answer A42 keeps templates as built for now (Q77).

### Code should-fix

- `e2e/na-35.spec.ts:84, 156, 171`: the proving words of three steps are toasts ("Saved as a template.", "This template exists already.", "Template deleted.") and none is named for a close-up; on a phone they cannot be read (QA has returned films for this).
- `apps/web/src/tasks/activity.tsx:424`, `tasks/templates.tsx:178`: both callers map `deleteAsk.delete` to `confirm`; name the catalogue key `confirm` so `AskSheet` takes the words whole.
- `templates.tsx:127-136`: a 403 on delete is "That did not work. Try again." where a 403 on save shows the page for the role; one way for both.
- `task-form.tsx:103-106`: any failure of `newTemplateSchema` is told as a missing title.

### Nits

Inline `...{ }` spreads to please Prettier; title uniqueness is case-sensitive (documented); `templateSchema` repeats six fields by hand; no browser step saves a template from a draft or suggestion form, though the button stands there.

### Carried to the gate

A chapter from before migration `0014` gets no templates (right while none exists outside the local app; revisit before the first real chapter, Epic 12); the welcome playbook's text names the example tasks and not the templates (the product owner's words).

### Size

About 650 lines of product code against the aim of 400. Separable before the feature: the `AskSheet` extraction (about 115 lines), the skeleton pill, the `idIn` move; the three starting templates as a commit after the routes. Not split now; noted for the epic report.
