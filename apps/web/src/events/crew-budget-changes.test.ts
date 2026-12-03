import { expect, it } from 'vitest';
import { compareBudgetLine } from './crew-budget-changes';

const base = { id: 'room', name: 'Room', planned: 12007, spent: 1200 };
const local = {
  id: base.id,
  base,
  name: 'Room',
  planned: '12.025',
  spent: '1.200',
  submissionId: 'receipt',
};
it('keeps remote-only fields and explicitly rebases local changes onto a saved value in minor units', () => {
  const saved = { ...base, name: 'Studio', spent: 7503, planned: 12015 };
  const comparison = compareBudgetLine(local, [{ ...base, id: 'badges' }, saved], 'KWD');
  expect(comparison?.keepEdits).toEqual({ name: 'Studio', planned: '12.025', spent: '7.503' });
  expect(comparison?.saved).toEqual({ name: 'Studio', planned: '12.015', spent: '7.503' });
  expect(comparison?.line).toEqual(saved);
});
it('equivalent decimals and incidental spaces cannot overwrite another tab’s saved changes', () => {
  const saved = { ...base, name: 'Studio', spent: 725 };
  const comparison = compareBudgetLine({ ...local, name: ' Room ', spent: '1.2' }, [saved], 'KWD');
  expect(comparison?.keepEdits).toEqual({ name: 'Studio', planned: '12.025', spent: '0.725' });
});
it('only the draft’s own persisted baseline and matching saved line participate', () => {
  expect(compareBudgetLine(local, [base], 'KWD')).toBeUndefined();
  expect(compareBudgetLine(local, [{ ...base, id: 'badges' }], 'KWD')).toBeUndefined();
  expect(compareBudgetLine({ ...local, id: 'other' }, [base], 'KWD')).toBeUndefined();
});

it('shows the values for a field even if both writers arrived at the same amount', () => {
  const saved = { ...base, planned: 12025 };
  expect(compareBudgetLine(local, [saved], 'KWD')?.changes).toEqual([
    { key: 'planned', saved: '12.025', edited: '12.025', touched: true },
  ]);
});
