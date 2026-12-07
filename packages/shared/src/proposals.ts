import { budgetMaximum } from './money';
export { budgetFractionDigits, currencies, displayBudget, parseBudget } from './money';
import { z } from './zod';

/**
 * Danish kroner, the currency of a chapter that never said its home country: every chapter started
 * before a chapter said one (answer A50) and the demo's two started in it (answer A27), and keep
 * it until a lead chooses another. A chapter started since starts in its home country's
 * (`homeCurrencyOf`), which its store writes to its settings as it starts.
 */
export const currencyWithoutHome = 'DKK';
export const proposalStatuses = ['proposed', 'question', 'second', 'approved', 'declined'] as const;
export const proposalLimits = {
  title: 160,
  goal: 2000,
  audience: 500,
  needs: 2000,
  budgetMinor: budgetMaximum,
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
  eventId: z.string().optional(),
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
