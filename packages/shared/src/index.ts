import { z } from 'zod';

/** The roles a person can hold in a chapter. */
export const roles = ['lead', 'coordinator', 'member'] as const;

/** Each chapter with the people in its store, as the demo roster route answers. */
export const rosterSchema = z.array(
  z.object({
    slug: z.string(),
    name: z.string(),
    members: z.array(z.object({ name: z.string(), role: z.enum(roles) })),
  }),
);
export type Roster = z.infer<typeof rosterSchema>;
