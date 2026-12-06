import { amountInMinor, decimalAmount, type BudgetDraft, type Crew } from '@nucleate/shared/crew';

type Line = NonNullable<Crew['budget']>['lines'][number];
const fields = ['name', 'planned', 'spent'] as const;

export function editValues(line: Line, currency: string) {
  return {
    name: line.name,
    planned: decimalAmount(line.planned, currency),
    spent: decimalAmount(line.spent, currency),
  };
}

/** Rebase only the fields changed against this exact line’s original minor-unit values. */
export function compareBudgetLine(draft: BudgetDraft | undefined, lines: Line[], currency: string) {
  if (!draft) return;
  const line = lines.find((row) => row.id === draft.id);
  if (!line) return;
  // The stable creation ID proves the add. Only edits since the submitted payload belong
  // to this tab. Older stored drafts without that payload still permit an explicit choice.
  const created = !draft.base;
  const base = draft.base ?? draft.submittedCreate ?? line;
  if (base.id !== line.id || (!created && fields.every((key) => line[key] === base[key]))) return;
  const saved = editValues(line, currency);
  const keepEdits = { ...saved };
  let hasLocalEdits = false;
  const changes = fields.flatMap((key) => {
    const edited = key === 'name' ? draft.name.trim() : amountInMinor(draft[key], currency);
    const touched = edited !== base[key];
    if (touched) {
      keepEdits[key] = draft[key];
      if (edited !== line[key]) hasLocalEdits = true;
    }
    return touched || line[key] !== base[key]
      ? [{ key, saved: saved[key], edited: draft[key], touched }]
      : [];
  });
  return {
    line,
    saved,
    keepEdits,
    changes,
    created,
    hasLocalEdits,
  };
}
