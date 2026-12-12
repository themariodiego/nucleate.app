import { emailSchema } from './chapter';
import { budgetMaximum, currencyCodeSchema } from './money';
export { decimalAmount, displayBudget, parseBudget } from './money';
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

/** How a committed partner supports the chapter: money, in kind, or both (story 10.5; R24). */
export const partnerSupportKinds = ['money', 'in_kind', 'both'] as const;
export type PartnerSupportKind = (typeof partnerSupportKinds)[number];

/** How many days before a committed partner's renewal date its owner is reminded (story 10.5). */
export const partnerRenewalReminderDays = 60;

/** Maximum lengths and bounds for partner organisations, contacts, promises and logs. */
export const partnerLimits = {
  name: 100,
  ask: 400,
  tier: 60,
  supportInKind: 400,
  promises: 1000,
  nextStep: 200,
  contactLogSummary: 500,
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

/** Whole calendar days from `fromDate` to `toDate` (`YYYY-MM-DD`), or null if either is malformed. */
export function daysUntilDate(fromDate: string, toDate: string): number | null {
  const from = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromDate);
  const to = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toDate);
  if (!from || !to) return null;
  const fromMs = Date.UTC(Number(from[1]), Number(from[2]) - 1, Number(from[3]), 12);
  const toMs = Date.UTC(Number(to[1]), Number(to[2]) - 1, Number(to[3]), 12);
  return Math.round((toMs - fromMs) / 86_400_000);
}

/** Whether a partner's next step date is overdue on the chapter's calendar (excludes Lost partners). */
export function isNextStepOverdue(
  stage: PartnerStage,
  nextStepDate: string | null,
  today: string,
): boolean {
  return stage !== 'lost' && nextStepDate !== null && nextStepDate < today;
}

/** Whether a committed partner's renewal date is due within the 60-day reminder window (`0..60` days). */
export function isRenewalReminderDue(
  stage: PartnerStage,
  renewalDate: string | null,
  today: string,
): boolean {
  if (stage !== 'committed' || renewalDate === null) return false;
  const days = daysUntilDate(today, renewalDate);
  return days !== null && days >= 0 && days <= partnerRenewalReminderDays;
}

/** Orders partner summaries with overdue next steps first (oldest overdue first), then most recently updated. */
export function sortPartnerSummaries<
  T extends Pick<PartnerSummary, 'id' | 'name' | 'nextStepOverdue' | 'nextStepDate' | 'updatedAt'>,
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.nextStepOverdue !== b.nextStepOverdue) return a.nextStepOverdue ? -1 : 1;
    if (a.nextStepOverdue && b.nextStepOverdue) {
      const dateCmp = (a.nextStepDate ?? '').localeCompare(b.nextStepDate ?? '');
      if (dateCmp !== 0) return dateCmp;
      return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
    }
    const updatedCmp = b.updatedAt.localeCompare(a.updatedAt);
    if (updatedCmp !== 0) return updatedCmp;
    return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  });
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

const validNextStepPair = (
  nextStep: string | undefined,
  nextStepDate: string | null | undefined,
) => {
  const hasStep = nextStep !== undefined && nextStep.length > 0;
  const hasDate = nextStepDate !== undefined && nextStepDate !== null;
  return hasStep === hasDate;
};

/** What a partnerships member or lead sends to add a new partner organisation. */
export const newPartnerSchema = z
  .strictObject({
    requestId: z.uuid(),
    name: safeOneLine(partnerLimits.name),
    ask: safeMultiLine(partnerLimits.ask).pipe(z.string().min(1)),
    ownerId: idInChapterSchema,
    stage: z.enum(partnerStages).default('lead'),
    nextStep: safeOptionalLine(partnerLimits.nextStep).default(''),
    nextStepDate: z.iso.date().nullable().optional().default(null),
    contacts: z.array(newPartnerContactSchema).max(partnerLimits.contactsPerCreate).default([]),
  })
  .refine((value) => validNextStepPair(value.nextStep, value.nextStepDate));
export type NewPartner = z.infer<typeof newPartnerSchema>;

/** What a partnerships member or lead sends to update a partner's stage, owner, next step or commitment. */
export const partnerChangeSchema = z
  .strictObject({
    name: safeOneLine(partnerLimits.name).optional(),
    ask: safeMultiLine(partnerLimits.ask).pipe(z.string().min(1)).optional(),
    ownerId: idInChapterSchema.nullable().optional(),
    stage: z.enum(partnerStages).optional(),
    nextStep: safeOptionalLine(partnerLimits.nextStep).optional(),
    nextStepDate: z.iso.date().nullable().optional(),
    tier: safeOptionalLine(partnerLimits.tier).optional(),
    supportKind: z.enum(partnerSupportKinds).nullable().optional(),
    supportAmountMinor: z.number().int().min(1).max(budgetMaximum).nullable().optional(),
    supportCurrency: currencyCodeSchema.nullable().optional(),
    supportInKind: safeMultiLine(partnerLimits.supportInKind).optional(),
    promises: safeMultiLine(partnerLimits.promises).optional(),
    renewalDate: z.iso.date().nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0)
  .refine((value) => {
    if (value.nextStep === undefined && value.nextStepDate === undefined) return true;
    if (value.nextStep === undefined || value.nextStepDate === undefined) return false;
    return validNextStepPair(value.nextStep, value.nextStepDate);
  })
  .refine((value) => {
    const hasSupportFields =
      value.supportAmountMinor !== undefined ||
      value.supportCurrency !== undefined ||
      value.supportInKind !== undefined;
    if (value.supportKind === undefined) return !hasSupportFields;
    if (value.supportKind === null) {
      return (
        (value.supportAmountMinor === undefined || value.supportAmountMinor === null) &&
        (value.supportCurrency === undefined || value.supportCurrency === null) &&
        (value.supportInKind === undefined || value.supportInKind === '')
      );
    }
    if (value.supportKind === 'money') {
      return (
        typeof value.supportAmountMinor === 'number' &&
        (value.supportInKind === undefined || value.supportInKind === '')
      );
    }
    if (value.supportKind === 'in_kind') {
      return (
        (value.supportAmountMinor === undefined || value.supportAmountMinor === null) &&
        (value.supportCurrency === undefined || value.supportCurrency === null) &&
        typeof value.supportInKind === 'string' &&
        value.supportInKind.length > 0
      );
    }
    return (
      typeof value.supportAmountMinor === 'number' &&
      typeof value.supportInKind === 'string' &&
      value.supportInKind.length > 0
    );
  });
export type PartnerChange = z.infer<typeof partnerChangeSchema>;

/** What a partnerships member or lead sends to add one contact to an existing organisation. */
export const addPartnerContactSchema = newPartnerContactSchema.extend({
  requestId: z.uuid(),
});
export type AddPartnerContact = z.infer<typeof addPartnerContactSchema>;

/** What a partnerships member or lead sends to log a contact interaction with its date (AC4). */
export const addPartnerContactLogSchema = z.strictObject({
  requestId: z.uuid(),
  contactDate: z.iso.date(),
  summary: safeMultiLine(partnerLimits.contactLogSummary).pipe(z.string().min(1)),
});
export type AddPartnerContactLog = z.infer<typeof addPartnerContactLogSchema>;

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

/** A logged contact interaction on a partner organisation, ordered newest date first (story 10.5). */
export const partnerContactLogSchema = z.object({
  id: z.string().min(1),
  contactDate: z.iso.date(),
  summary: z.string(),
  loggedBy: shownMemberSchema.nullable(),
  createdAt: z.iso.datetime(),
});
export type PartnerContactLog = z.infer<typeof partnerContactLogSchema>;

/** Summary of a partner organisation in the chapter's pipeline list. */
export const partnerSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  stage: z.enum(partnerStages),
  ask: z.string(),
  tier: z.string(),
  owner: shownMemberSchema.nullable(),
  nextStep: z.string(),
  nextStepDate: z.iso.date().nullable(),
  nextStepOverdue: z.boolean(),
  renewalDate: z.iso.date().nullable(),
  renewalSoon: z.boolean(),
  contactCount: z.number().int().min(0),
  staleContactCount: z.number().int().min(0),
  updatedAt: z.iso.datetime(),
});
export type PartnerSummary = z.infer<typeof partnerSummarySchema>;

/** What `GET /api/c/:chapter/partners` answers to an authorised lead or partnerships member. */
export const partnersListSchema = z.object({
  memberId: z.string().min(1),
  timeZone: z.string().min(1),
  currency: currencyCodeSchema,
  today: z.iso.date(),
  partners: z.array(partnerSummarySchema),
  owners: z.array(shownMemberSchema),
});
export type PartnersList = z.infer<typeof partnersListSchema>;

/** Full partner organisation with commitment, next step, contacts, contact log and eligible owners. */
export const partnerDetailSchema = z.object({
  memberId: z.string().min(1),
  timeZone: z.string().min(1),
  currency: currencyCodeSchema,
  today: z.iso.date(),
  partner: z.object({
    id: z.string().min(1),
    name: z.string(),
    stage: z.enum(partnerStages),
    ask: z.string(),
    owner: shownMemberSchema.nullable(),
    tier: z.string(),
    supportKind: z.enum(partnerSupportKinds).nullable(),
    supportAmountMinor: z.number().int().min(1).nullable(),
    supportCurrency: currencyCodeSchema.nullable(),
    supportInKind: z.string(),
    promises: z.string(),
    renewalDate: z.iso.date().nullable(),
    renewalSoon: z.boolean(),
    nextStep: z.string(),
    nextStepDate: z.iso.date().nullable(),
    nextStepOverdue: z.boolean(),
    contacts: z.array(partnerContactSchema),
    contactLogs: z.array(partnerContactLogSchema),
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
export const partnerRefusals = ['duplicate', 'noOwner', 'notCommitted'] as const;
export type PartnerRefusal = (typeof partnerRefusals)[number];
export const partnerRefusedSchema = z.object({ refused: z.enum(partnerRefusals) });
