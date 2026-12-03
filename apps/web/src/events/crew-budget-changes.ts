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
  const base = draft?.base;
  if (!draft || base?.id !== draft.id) return;
  const line = lines.find((row) => row.id === draft.id);
  if (!line || fields.every((key) => line[key] === base[key])) return;
  const saved = editValues(line, currency);
  const keepEdits = { ...saved };
  const changes = fields.flatMap((key) => {
    const edited = key === 'name' ? draft.name.trim() : amountInMinor(draft[key], currency);
    const touched = edited !== base[key];
    if (touched) keepEdits[key] = draft[key];
    return touched || line[key] !== base[key]
      ? [{ key, saved: saved[key], edited: draft[key], touched }]
      : [];
  });
  return { line, saved, keepEdits, changes };
}
