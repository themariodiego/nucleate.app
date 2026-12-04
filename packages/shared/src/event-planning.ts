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
  lastDecision: z.string().nullable().optional(),
});
export const decisionSchema = z.discriminatedUnion('action', [
  z.strictObject({ ...identity, base: version, action: z.literal('approve') }),
  z.strictObject({
    ...identity,
    base: version,
    action: z.literal('question'),
    commentId: z.uuid().optional(),
    message: z.string().trim().min(1).max(2000),
  }),
  z.strictObject({
    ...identity,
    base: version,
    action: z.literal('decline'),
    message: z.string().trim().min(1).max(2000),
  }),
]);
export type Decision = z.infer<typeof decisionSchema>;
export const createDraftSchema = z.strictObject({ ...identity, id: z.uuid(), title });
export type CreateDraft = z.infer<typeof createDraftSchema>;
// Persisted instants have millisecond precision. The API and tab receipts compare that same representation.
const instant = z.iso.datetime().transform((value) => new Date(value).toISOString());
const dates = z.object({ startsAt: instant, endsAt: instant });
const draftFields = {
  title,
  description: z.string().trim().max(2000),
  location: z.string().trim().max(500),
  audience: z.string().trim().max(500),
  ...dates.shape,
  capacity: z.int().min(0).max(100000),
};
const draftEdit = { ...identity, ...draftFields, base: version };
export const editDraftSchema = z
  .discriminatedUnion('publish', [
    z.strictObject({ ...draftEdit, publish: z.literal(false) }),
    z.strictObject({
      ...draftEdit,
      publish: z.literal(true),
      description: draftFields.description.min(1),
      location: draftFields.location.min(1),
      audience: draftFields.audience.min(1),
      capacity: draftFields.capacity.min(1),
    }),
  ])
  .refine((d) => Date.parse(d.endsAt) > Date.parse(d.startsAt), {
    path: ['endsAt'],
    when: ({ value }) => dates.safeParse(value).success,
  });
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

/** One tab's editor and the exact request whose answer it may still need to reconcile. */
const unsavedFields = z.record(z.string(), z.string());
const planningWriteSchema = z.union([decisionSchema, createDraftSchema, editDraftSchema]);
export type PlanningWrite = z.infer<typeof planningWriteSchema>;
export const planningWorkSchema = z.object({
  submissionId: z.uuid(),
  text: z.string(),
  fields: unsavedFields,
  base: z.int(),
  pending: z
    .object({
      submissionId: z.uuid(),
      body: planningWriteSchema,
      fields: unsavedFields,
    })
    .optional(),
});
export type PlanningWork = z.infer<typeof planningWorkSchema>;

export type PlanningList = z.infer<typeof planningListSchema>;
export type ProposalReview = z.infer<typeof reviewSchema>;
