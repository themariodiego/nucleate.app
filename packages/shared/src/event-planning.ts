import { proposalSchema } from './proposals';
import { idInChapterSchema } from './teams';
import { z } from './zod';

const version = z.int().nonnegative();
const title = z.string().trim().min(1).max(160);
const identity = { expectedMember: idInChapterSchema };
export const planningListSchema = z.object({
  memberId: idInChapterSchema,
  items: z.array(z.object({ id: idInChapterSchema, title })),
});
export const reviewSchema = proposalSchema.extend({
  version,
  firstLeadId: idInChapterSchema.nullable(),
  proposer: z.string(),
  doubleApproval: z.boolean(),
});
export const decisionSchema = z.discriminatedUnion('action', [
  z.strictObject({ ...identity, base: version, action: z.literal('approve') }),
  z.strictObject({
    ...identity,
    base: version,
    action: z.enum(['question', 'decline']),
    message: z.string().trim().min(1).max(2000),
  }),
]);
export type Decision = z.infer<typeof decisionSchema>;
export const createDraftSchema = z.strictObject({ ...identity, id: z.uuid(), title });
export type CreateDraft = z.infer<typeof createDraftSchema>;
const draftFields = {
  title,
  description: z.string().trim().max(2000),
  location: z.string().trim().max(500),
  audience: z.string().trim().max(500),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  capacity: z.int().min(0).max(100000),
};
export const editDraftSchema = z
  .strictObject({ ...identity, ...draftFields, base: version, publish: z.boolean() })
  .refine((d) => Date.parse(d.endsAt) > Date.parse(d.startsAt))
  .refine((d) => !d.publish || Boolean(d.location && d.audience && d.description && d.capacity));
export type EditDraft = z.infer<typeof editDraftSchema>;
export const draftSchema = z.object({
  ...draftFields,
  memberId: idInChapterSchema,
  id: idInChapterSchema,
  ownerId: idInChapterSchema,
  owner: z.string(),
  version,
  publishedAt: z.iso.datetime().nullable(),
  approvedBudgetMinor: z.int().nullable(),
  budgetCurrency: z.string(),
});
export type EventDraft = z.infer<typeof draftSchema>;
