import { idInChapterSchema } from './teams';
import { timeZoneSchema } from './dates';
import { z } from './zod';

const summary = z.object({
  id: z.string(),
  title: z.string(),
  startsAt: z.iso.datetime(),
  attended: z.number().int().nonnegative().optional(),
});

export const scheduledEventSchema = summary.extend({
  endsAt: z.iso.datetime(),
  publishedAt: z.iso.datetime(),
  description: z.string(),
  location: z.string(),
  audience: z.string(),
  placesLeft: z.number().int().nonnegative(),
});
export type ScheduledEvent = z.infer<typeof scheduledEventSchema>;
export const eventsSchema = z.object({
  viewerId: idInChapterSchema,
  upcoming: z.array(summary),
  past: z.array(summary),
});
export type Events = z.infer<typeof eventsSchema>;

export const signupChangeSchema = z.object({
  expectedMember: idInChapterSchema,
  joined: z.boolean(),
  deviceZone: timeZoneSchema.optional(),
});
export const eventDetailSchema = scheduledEventSchema.extend({
  viewerId: idInChapterSchema,
  signupOpen: z.boolean(),
  signup: z.enum(['confirmed', 'waiting']).nullable(),
  attendees: z.array(z.object({ id: idInChapterSchema, name: z.string() })).optional(),
  importedAttendance: z.number().int().nonnegative().optional(),
  importedSignups: z.number().int().nonnegative().optional(),
});
export type EventDetail = z.infer<typeof eventDetailSchema>;
