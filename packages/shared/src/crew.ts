import { z } from './zod';

const label = z.string().trim().min(1).max(120);
const currency = z.string().regex(/^[A-Z]{3}$/);
export const budgetMaximum = 999_999_999_999;
const minor = z.int().min(0).max(budgetMaximum);
const line = z.object({ id: z.uuid(), name: label, planned: minor, spent: minor });
const draft = { id: z.uuid(), submissionId: z.uuid(), name: z.string().max(120) };
export const roleDraftSchema = z.object(draft);
export const budgetDraftSchema = z.object({
  ...draft,
  planned: z.string().max(24),
  spent: z.string().max(24),
  base: line.optional(),
});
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
const formatter = (currency: string) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency, currencyDisplay: 'code' });
const places = (currency: string) =>
  formatter(currency).resolvedOptions().maximumFractionDigits ?? 0;
export function amountInMinor(typed: string, currency: string) {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(typed.trim());
  const digits = places(currency);
  const fraction = match?.[2] ?? '';
  if (!match?.[1] || fraction.length > digits) return undefined;
  const amount = Number(match[1] + fraction.padEnd(digits, '0'));
  return Number.isSafeInteger(amount) && amount <= budgetMaximum ? amount : undefined;
}
export const showAmount = (minor: number, currency: string) =>
  formatter(currency).format(minor / 10 ** places(currency));
export const decimalAmount = (minor: number, currency: string) =>
  (minor / 10 ** places(currency)).toFixed(places(currency));
