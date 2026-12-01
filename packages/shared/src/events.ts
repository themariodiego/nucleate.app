import { z } from './zod';

const summary = z.object({
  id: z.string(),
  title: z.string(),
  startsAt: z.iso.datetime(),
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
export const eventsSchema = z.object({ upcoming: z.array(summary), past: z.array(summary) });
export type Events = z.infer<typeof eventsSchema>;
