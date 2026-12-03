import { budgetMaximum, parseBudget } from './money';
export { budgetMaximum, decimalAmount, displayBudget as showAmount } from './money';
import { z } from './zod';

const label = z.string().trim().min(1).max(120);
const currency = z.string().regex(/^[A-Z]{3}$/);
const minor = z.int().min(0).max(budgetMaximum);
const line = z.object({ id: z.uuid(), name: label, planned: minor, spent: minor });
const draft = { id: z.uuid(), submissionId: z.uuid(), name: z.string().max(120) };
export const roleDraftSchema = z.object(draft);
export const budgetDraftSchema = z.object({
  ...draft,
  planned: z.string().max(24),
  spent: z.string().max(24),
  base: line.optional(),
  submittedCreate: line.optional(),
  invalid: z.enum(['planned', 'spent']).optional(),
  selection: z.enum(['local', 'saved']).optional(),
});
export type BudgetDraft = z.infer<typeof budgetDraftSchema>;
const member = { expectedMember: z.string().min(1).max(128) };
export const crewChange = z.discriminatedUnion('kind', [
  z.strictObject({ ...member, kind: z.literal('role'), id: z.uuid(), name: label }),
  z.strictObject({ ...member, kind: z.literal('claim'), id: z.uuid() }),
  z.strictObject({ ...member, kind: z.literal('checklist') }),
  z.strictObject({
    ...member,
    kind: z.literal('line'),
    ...line.shape,
    currency,
    before: line.optional(),
  }),
]);
export type CrewChange = z.infer<typeof crewChange>;
export const crewSchema = z.object({
  memberId: z.string(),
  title: z.string(),
  roles: z.array(z.object({ id: z.string(), name: z.string(), holder: z.string().nullable() })),
  tasks: z.array(z.object({ id: z.string(), title: z.string() })),
  budget: z.object({ currency, approved: minor.nullable(), lines: z.array(line) }).nullable(),
});
export type Crew = z.infer<typeof crewSchema>;
export function amountInMinor(typed: string, currency: string) {
  const amount = parseBudget(typed, currency);
  return typeof amount === 'number' ? amount : undefined;
}
