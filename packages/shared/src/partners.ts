import { emailSchema } from './chapter';
import { shownMemberSchema } from './tasks';
import { idInChapterSchema, oneLine } from './teams';
import { z } from './zod';

/** The six pipeline stages for a chapter's partners and sponsors (story 10.4; R24). */
export const partnerStages = [
  'lead',
  'contacted',
  'in_conversation',
  'proposal',
  'committed',
  'lost',
] as const;
export type PartnerStage = (typeof partnerStages)[number];

/** Maximum lengths and bounds for partner organisations, contacts and spreadsheet imports. */
export const partnerLimits = {
  name: 100,
  ask: 400,
  contactName: 80,
  contactRole: 80,
  contactEmail: 254,
  contactSource: 160,
  contactsPerCreate: 20,
  importRows: 200,
  importBytes: 500_000,
  retentionMonths: 24,
} as const;

/** Rejects spreadsheet formula-injection prefixes (=, +, -, @, tab, CR) before trimming. */
export const hasFormulaPrefix = (value: string) =>
  /^[=+\-@\t\r]/.test(value) || /^[=+\-@\t\r]/.test(value.trimStart());

const plain = (words: string) => words.trim().replace(/\s+/g, ' ');
const safeString = () => z.string().refine((value) => !hasFormulaPrefix(value));
const safeOneLine = (most: number) => safeString().pipe(oneLine(most));
const safeOptionalLine = (most: number) => safeString().transform(plain).pipe(z.string().max(most));
const safeMultiLine = (most: number) =>
  safeString()
    .transform((words) => words.replace(/\r\n?/g, '\n').trim())
    .pipe(z.string().max(most));

/** Optional business email: empty string or a valid lowercase email address. */
export const optionalBusinessEmailSchema = safeString()
  .trim()
  .transform((value) => value.toLowerCase())
  .pipe(z.union([z.literal(''), emailSchema()]));

/**
 * Normalised key for comparing partner organisation names within a chapter so case and extra
 * spaces do not create duplicate organisations.
 */
export const partnerNameKey = (name: string) =>
  plain(name).normalize('NFC').toLocaleLowerCase('en');

/**
 * Whether a partner contact has had no recorded activity for 24 months or more and should be
 * flagged for deletion review (`docs/SECURITY_PRIVACY.md`, section 4).
 */
export function isContactStale(
  lastContactedAt: string | null,
  createdAtIso: string,
  today: string,
): boolean {
  const reference = lastContactedAt ?? createdAtIso.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match) return false;
  const year = Number(match[1]) - 2;
  const month = Number(match[2]);
  const day = Number(match[3]);
  // Clamp 29 Feb on a leap year to 28 Feb two years earlier.
  const cutoffDate = new Date(Date.UTC(year, month - 1, Math.min(day, month === 2 ? 28 : day)));
  const cutoff = cutoffDate.toISOString().slice(0, 10);
  return reference <= cutoff;
}

/** A single business contact attached to a partner organisation; source provenance is required. */
export const newPartnerContactSchema = z.strictObject({
  name: safeOneLine(partnerLimits.contactName),
  role: safeOptionalLine(partnerLimits.contactRole).default(''),
  email: optionalBusinessEmailSchema.default(''),
  source: safeOneLine(partnerLimits.contactSource),
  lastContactedAt: z.iso.date().nullable().optional(),
});
export type NewPartnerContact = z.infer<typeof newPartnerContactSchema>;

/** What a partnerships member or lead sends to add a new partner organisation. */
export const newPartnerSchema = z.strictObject({
  requestId: z.uuid(),
  name: safeOneLine(partnerLimits.name),
  ask: safeMultiLine(partnerLimits.ask).pipe(z.string().min(1)),
  ownerId: idInChapterSchema,
  stage: z.enum(partnerStages).default('lead'),
  contacts: z.array(newPartnerContactSchema).max(partnerLimits.contactsPerCreate).default([]),
});
export type NewPartner = z.infer<typeof newPartnerSchema>;

/** What a partnerships member or lead sends to update a partner's stage, owner, name or ask. */
export const partnerChangeSchema = z
  .strictObject({
    name: safeOneLine(partnerLimits.name).optional(),
    ask: safeMultiLine(partnerLimits.ask).pipe(z.string().min(1)).optional(),
    ownerId: idInChapterSchema.nullable().optional(),
    stage: z.enum(partnerStages).optional(),
  })
  .refine((value) => Object.keys(value).length > 0);
export type PartnerChange = z.infer<typeof partnerChangeSchema>;

/** What a partnerships member or lead sends to add one contact to an existing organisation. */
export const addPartnerContactSchema = newPartnerContactSchema.extend({
  requestId: z.uuid(),
});
export type AddPartnerContact = z.infer<typeof addPartnerContactSchema>;

/** One validated row submitted as part of a spreadsheet import after preview confirmation. */
export const importPartnerRowSchema = z.strictObject({
  organisation: safeOneLine(partnerLimits.name),
  ask: safeMultiLine(partnerLimits.ask).default(''),
  stage: z.enum(partnerStages).default('lead'),
  ownerId: idInChapterSchema.nullable().optional(),
  contactName: safeOptionalLine(partnerLimits.contactName).default(''),
  contactRole: safeOptionalLine(partnerLimits.contactRole).default(''),
  contactEmail: optionalBusinessEmailSchema.default(''),
  contactSource: safeOptionalLine(partnerLimits.contactSource).default(''),
  lastContactedAt: z.iso.date().nullable().optional(),
});
export type ImportPartnerRow = z.infer<typeof importPartnerRowSchema>;

/** Confirmed spreadsheet import payload; defaultSource guarantees provenance for every contact. */
export const importPartnersSchema = z.strictObject({
  requestId: z.uuid(),
  defaultSource: safeOneLine(partnerLimits.contactSource),
  rows: z.array(importPartnerRowSchema).min(1).max(partnerLimits.importRows),
});
export type ImportPartners = z.infer<typeof importPartnersSchema>;

/** A stored business contact as shown on a partner's detail page. */
export const partnerContactSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  role: z.string(),
  email: z.string(),
  source: z.string(),
  lastContactedAt: z.iso.date().nullable(),
  flaggedForDeletion: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type PartnerContact = z.infer<typeof partnerContactSchema>;

/** Summary of a partner organisation in the chapter's pipeline list. */
export const partnerSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  stage: z.enum(partnerStages),
  ask: z.string(),
  owner: shownMemberSchema.nullable(),
  contactCount: z.number().int().min(0),
  staleContactCount: z.number().int().min(0),
  updatedAt: z.iso.datetime(),
});
export type PartnerSummary = z.infer<typeof partnerSummarySchema>;

/** What `GET /api/c/:chapter/partners` answers to an authorised lead or partnerships member. */
export const partnersListSchema = z.object({
  memberId: z.string().min(1),
  timeZone: z.string().min(1),
  today: z.iso.date(),
  partners: z.array(partnerSummarySchema),
  owners: z.array(shownMemberSchema),
});
export type PartnersList = z.infer<typeof partnersListSchema>;

/** Full partner organisation with its business contacts and eligible chapter owners. */
export const partnerDetailSchema = z.object({
  memberId: z.string().min(1),
  timeZone: z.string().min(1),
  today: z.iso.date(),
  partner: z.object({
    id: z.string().min(1),
    name: z.string(),
    stage: z.enum(partnerStages),
    ask: z.string(),
    owner: shownMemberSchema.nullable(),
    contacts: z.array(partnerContactSchema),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
  owners: z.array(shownMemberSchema),
});
export type PartnerDetail = z.infer<typeof partnerDetailSchema>;

/** Answer after confirming a spreadsheet import. */
export const importPartnersResultSchema = z.object({
  memberId: z.string().min(1),
  organisationsAdded: z.number().int().min(0),
  organisationsUpdated: z.number().int().min(0),
  contactsAdded: z.number().int().min(0),
  partners: z.array(partnerSummarySchema),
});
export type ImportPartnersResult = z.infer<typeof importPartnersResultSchema>;

/** Why a partner write was refused (409). */
export const partnerRefusals = ['duplicate', 'noOwner'] as const;
export type PartnerRefusal = (typeof partnerRefusals)[number];
export const partnerRefusedSchema = z.object({ refused: z.enum(partnerRefusals) });
