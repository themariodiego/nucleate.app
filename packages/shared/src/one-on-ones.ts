import { shownMemberSchema, taskLimits, taskSizes, taskStates } from './tasks';
import { idInChapterSchema, oneLine } from './teams';
import { z } from './zod';

/** Limits on what a 1:1 holds: agenda, shared notes and action item text (which matches task title). */
export const oneOnOneLimits = {
  agenda: 2000,
  notes: 6000,
  actionItem: taskLimits.title,
  agendaPreview: 120,
} as const;

const agendaText = z.string().trim().max(oneOnOneLimits.agenda);
const notesText = z.string().trim().max(oneOnOneLimits.notes);

/** What planning a new 1:1 sends: client-made UUID for idempotency, partner, calendar day and agenda. */
export const newOneOnOneSchema = z.strictObject({
  id: z.uuid(),
  partnerId: idInChapterSchema,
  date: z.iso.date(),
  agenda: agendaText.default(''),
});
export type NewOneOnOne = z.infer<typeof newOneOnOneSchema>;

/** What editing a 1:1 sends: any subset of date, agenda and shared notes (at least one field). */
export const oneOnOneChangeSchema = z
  .strictObject({
    date: z.iso.date().optional(),
    agenda: agendaText.optional(),
    notes: notesText.optional(),
  })
  .refine(
    (change) =>
      change.date !== undefined || change.agenda !== undefined || change.notes !== undefined,
    { message: 'At least one field must be changed.' },
  );
export type OneOnOneChange = z.infer<typeof oneOnOneChangeSchema>;

/** What adding an action item sends: client-made UUID and one-line text (max 80 chars). */
export const newOneOnOneActionItemSchema = z.strictObject({
  id: z.uuid(),
  text: oneLine(oneOnOneLimits.actionItem),
});
export type NewOneOnOneActionItem = z.infer<typeof newOneOnOneActionItemSchema>;

/**
 * What turning an action item into a chapter task sends: a requestId for idempotency on retry,
 * task title, why it matters, what done looks like, size, optional due date, and optional assignee.
 */
export const actionItemToTaskSchema = z.strictObject({
  requestId: z.uuid(),
  title: oneLine(taskLimits.title),
  why: z.string().trim().max(taskLimits.text),
  done: z.string().trim().max(taskLimits.text),
  size: z.enum(taskSizes),
  due: z.iso.date().nullable(),
  assigneeId: idInChapterSchema.nullable(),
});
export type ActionItemToTask = z.infer<typeof actionItemToTaskSchema>;

const linkedTaskSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    state: z.enum(taskStates),
  })
  .nullable();

/** One action item inside a 1:1, with its linked task once turned into one. */
export const oneOnOneActionItemSchema = z.object({
  id: z.string(),
  text: z.string(),
  createdAt: z.iso.datetime(),
  task: linkedTaskSchema,
});
export type OneOnOneActionItem = z.infer<typeof oneOnOneActionItemSchema>;

/** One 1:1 in the participant's own list. */
export const oneOnOneSummarySchema = z.object({
  id: z.string(),
  date: z.iso.date(),
  lead: shownMemberSchema,
  member: shownMemberSchema,
  agendaPreview: z.string(),
  actionItemCount: z.number().int().nonnegative(),
  updatedAt: z.iso.datetime(),
});
export type OneOnOneSummary = z.infer<typeof oneOnOneSummarySchema>;

/** What `GET /api/c/:chapter/one-on-ones` answers: only the caller's own 1:1s and valid partners. */
export const oneOnOneListSchema = z.object({
  memberId: z.string(),
  timeZone: z.string(),
  oneOnOnes: z.array(oneOnOneSummarySchema),
  partners: z.array(shownMemberSchema),
});
export type OneOnOneList = z.infer<typeof oneOnOneListSchema>;

/** One 1:1 in full, told only to its two participants (`lead` and `member`). */
export const oneOnOneSchema = z.object({
  id: z.string(),
  date: z.iso.date(),
  lead: shownMemberSchema,
  member: shownMemberSchema,
  agenda: z.string(),
  notes: z.string(),
  actionItems: z.array(oneOnOneActionItemSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type OneOnOne = z.infer<typeof oneOnOneSchema>;

/** What `GET/PATCH /api/c/:chapter/one-on-ones/:id` and its action-item writes answer. */
export const oneOnOneDetailSchema = z.object({
  memberId: z.string(),
  timeZone: z.string(),
  oneOnOne: oneOnOneSchema,
});
export type OneOnOneDetail = z.infer<typeof oneOnOneDetailSchema>;

/** Why a 1:1 mutation was refused (409). */
export const oneOnOneRefusals = [
  'noPartner',
  'notLead',
  'samePerson',
  'changed',
  'alreadyTask',
  'neededToPublish',
  'holdLimit',
  'noAssignee',
] as const;
export type OneOnOneRefusal = (typeof oneOnOneRefusals)[number];

/** Body of a 409 refusal from a 1:1 mutation, naming why it was refused. */
export const oneOnOneRefusedSchema = z.object({
  refused: z.enum(oneOnOneRefusals),
});
export type OneOnOneRefused = z.infer<typeof oneOnOneRefusedSchema>;

/** Shortens a multiline agenda to one quiet line for the list preview. */
export function agendaPreviewOf(agenda: string): string {
  const first = agenda.trim().replace(/\s+/g, ' ');
  if (first.length <= oneOnOneLimits.agendaPreview) return first;
  return `${first.slice(0, oneOnOneLimits.agendaPreview - 1).trimEnd()}…`;
}
