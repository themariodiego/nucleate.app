import { shownMemberSchema } from './tasks';
import { oneLine } from './teams';
import { z } from './zod';

/** The four kinds of opportunity a chapter shares (story 9.4; R21). */
export const opportunityKinds = ['job', 'internship', 'grant', 'course'] as const;
export type OpportunityKind = (typeof opportunityKinds)[number];

/** Maximum lengths for an opportunity's title and link. */
export const opportunityLimits = { title: 100, link: 2048 } as const;

/** A link to an opportunity: only http:// or https:// web addresses with a domain hostname. */
export const opportunityLinkSchema = z
  .string()
  .trim()
  .pipe(z.url({ protocol: /^https?$/, hostname: z.regexes.domain }).max(opportunityLimits.link));

/** Whether a stored URL uses http: or https: and is safe to render as an anchor href. */
export function isSafeOpportunityLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/** Whether an opportunity is still listed on the chapter's calendar day (open through closingDate). */
export const isOpportunityOpen = (closingDate: string, today: string): boolean =>
  closingDate >= today;

/** What a member sends to post an opportunity: client-generated id makes retries idempotent. */
export const newOpportunitySchema = z.strictObject({
  id: z.uuid(),
  title: oneLine(opportunityLimits.title),
  kind: z.enum(opportunityKinds),
  link: opportunityLinkSchema,
  closingDate: z.iso.date(),
});
export type NewOpportunity = z.infer<typeof newOpportunitySchema>;

/** What a member sends to save or unsave an opportunity for themselves. */
export const opportunitySaveSchema = z.strictObject({
  saved: z.boolean(),
});
export type OpportunitySave = z.infer<typeof opportunitySaveSchema>;

/** One open opportunity as a member reads it, with their own private saved flag. */
export const opportunitySchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  kind: z.enum(opportunityKinds),
  link: opportunityLinkSchema,
  closingDate: z.iso.date(),
  postedBy: shownMemberSchema,
  createdAt: z.iso.datetime(),
  saved: z.boolean(),
});
export type Opportunity = z.infer<typeof opportunitySchema>;

/** What the Opportunities page tells a member: chapter time zone, today's date, and open posts. */
export const opportunitiesSchema = z.object({
  memberId: z.string().min(1),
  timeZone: z.string().min(1),
  today: z.iso.date(),
  opportunities: z.array(opportunitySchema),
});
export type Opportunities = z.infer<typeof opportunitiesSchema>;

/** Why a post was refused (409): its closing date has already passed, or its id carried other words. */
export const opportunityRefusedSchema = z.object({
  refused: z.enum(['past', 'changed']),
});
export type OpportunityRefusal = z.infer<typeof opportunityRefusedSchema>['refused'];

/** Draft kept in the browser while a member composes a new opportunity, surviving reloads. */
export const opportunityDraftSchema = z.object({
  submissionId: z.string(),
  title: z.string(),
  kind: z.enum(opportunityKinds),
  link: z.string(),
  closingDate: z.string(),
});
export type OpportunityDraft = z.infer<typeof opportunityDraftSchema>;
