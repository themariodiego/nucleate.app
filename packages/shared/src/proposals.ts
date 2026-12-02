import { z } from './zod';

export const startingCurrency = 'DKK';
export const proposalStatuses = ['proposed', 'question', 'approved', 'declined'] as const;
export const proposalLimits = {
  title: 160,
  goal: 2000,
  audience: 500,
  needs: 2000,
  budgetMinor: 999_999_999_999,
} as const;
const currency = z.string().regex(/^[A-Z]{3}$/);
const field = (limit: number) => z.string().trim().min(1).max(limit);
const fields = {
  title: field(proposalLimits.title),
  goal: field(proposalLimits.goal),
  audience: field(proposalLimits.audience),
  needs: field(proposalLimits.needs),
  roughDate: z.iso.date(),
  budgetMinor: z.int().min(0).max(proposalLimits.budgetMinor),
  currency,
};
export const newProposalSchema = z.strictObject({
  id: z.uuid(),
  expectedMember: z.string().min(1).max(128),
  ...fields,
});
export type NewProposal = z.infer<typeof newProposalSchema>;
const summary = z.object({ id: z.string(), title: z.string(), status: z.enum(proposalStatuses) });
export const proposalListSchema = z.object({
  memberId: z.string().min(1),
  currency,
  proposals: z.array(summary),
});
export const proposalSchema = summary.extend({
  memberId: z.string().min(1),
  ...fields,
  comments: z.array(
    z.object({ id: z.string(), author: z.string(), at: z.iso.datetime(), body: z.string() }),
  ),
});
export type Proposal = z.infer<typeof proposalSchema>;
export const proposalDraftSchema = z.object({
  submissionId: z.uuid(),
  title: z.string(),
  goal: z.string(),
  audience: z.string(),
  needs: z.string(),
  roughDate: z.string(),
  budget: z.string(),
  currency,
});

function money(code: string) {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: code,
    currencyDisplay: 'code',
  });
}

export const budgetFractionDigits = (currency: string) =>
  money(currency).resolvedOptions().maximumFractionDigits ?? 0;

/** Convert the typed decimal exactly, using the currency's own number of fraction digits. */
export function parseBudget(typed: string, currency: string): number | 'precision' | 'maximum' {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(typed.trim());
  if (!match) return 'precision';
  const digits = budgetFractionDigits(currency);
  const fraction = match[2] ?? '';
  if (fraction.length > digits) return 'precision';
  const minor = Number((match[1] ?? '') + fraction.padEnd(digits, '0'));
  return minor <= proposalLimits.budgetMinor ? minor : 'maximum';
}

/** The validated estimate in minor units, for callers that only need the amount. */
export function minorAmount(typed: string, currency: string): number | undefined {
  const result = parseBudget(typed, currency);
  return typeof result === 'number' ? result : undefined;
}

/** Show an estimate in the currency in which its proposer submitted it. */
export function displayBudget(minor: number, currency: string): string {
  const formatter = money(currency);
  return formatter.format(minor / 10 ** (formatter.resolvedOptions().maximumFractionDigits ?? 0));
}
