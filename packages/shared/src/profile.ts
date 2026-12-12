import { timeZoneSchema } from './dates';
import { roles } from './permissions';
import { z } from './zod';

/**
 * How long each part of a profile may be, and how many skills of each kind it lists. A skill is a
 * short phrase that a lead can match a task to (Epic 3), so a list and not a paragraph.
 */
export const profileLimits = { name: 60, line: 140, work: 80, skill: 40, skills: 20 } as const;

/** A list of skills, read as a person types it: separated by commas, each once whatever its capitals. */
export function skillsFrom(typed: string): string[] {
  const said = typed.split(',').map((skill) => skill.trim().replace(/\s+/g, ' '));
  return said.filter(
    (skill, at) =>
      skill !== '' && said.findIndex((other) => other.toLowerCase() === skill.toLowerCase()) === at,
  );
}

const words = (most: number) => z.string().trim().max(most);
const skillsSchema = z
  .array(z.string().trim().min(1).max(profileLimits.skill))
  .max(profileLimits.skills)
  .refine((skills) => skillsFrom(skills.join(',')).length === skills.length);

/**
 * What a member says of themselves in one chapter, as they save it. Only the name is needed; spaces
 * alone are no name. Their email is shown to the other members only if `showEmail` says so. The
 * time zone is null until they choose one, and is kept by the platform's own name for it.
 * `showWorking` is whether the others see them among who is working now (story 7.3). A save that
 * does not say it leaves the choice as it was: a page loaded before the choice existed must not
 * undo it.
 */
export const profileSchema = z.object({
  name: words(profileLimits.name).min(1),
  line: words(profileLimits.line),
  work: words(profileLimits.work),
  skills: skillsSchema,
  wants: skillsSchema,
  timeZone: timeZoneSchema.nullable(),
  showEmail: z.boolean(),
  showWorking: z.boolean().optional(),
});
export type Profile = z.infer<typeof profileSchema>;

/**
 * Where a membership stands. A paused member cannot open the chapter until a lead resumes them. A
 * removed member cannot open it either, and is kept by their name alone, for what they did there.
 */
export const memberStatuses = ['active', 'paused', 'removed'] as const;

/**
 * A member as the other members of their chapter see them. `photo` names the photo, which is asked
 * for at an address of its own, and is null where there is none; `email` is there only when its
 * owner chose to show it.
 */
export const personSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(roles),
  /** Where their membership stands, told to leads alone (answer A22). */
  status: z.enum(memberStatuses).optional(),
  photo: z.string().nullable(),
  line: z.string(),
  work: z.string(),
  skills: z.array(z.string()),
  wants: z.array(z.string()),
  email: z.string().optional(),
});
export type Person = z.infer<typeof personSchema>;

/**
 * A member's own profile, as they read it themselves: everything they said, their role, their own
 * email whatever they chose, their time zone, null until they have chosen one, and whether the
 * others see them among who is working now. An empty name is somebody who has not said it yet:
 * their first sign-in.
 */
export const ownProfileSchema = personSchema.extend({
  email: z.string(),
  timeZone: z.string().nullable(),
  showEmail: z.boolean(),
  showWorking: z.boolean(),
  onPartnershipsTeam: z.boolean().default(false),
  registrationReference: z.string().optional(),
});
export type OwnProfile = z.infer<typeof ownProfileSchema>;

/**
 * A photo as the app keeps it: a JPEG, square, made small in the browser before it is sent. The
 * server takes nothing larger than `mostBytes` and nothing that is not a JPEG by its first bytes.
 * A file larger than `mostChosen` is not even read in the browser.
 */
export const photoLimits = { side: 256, mostBytes: 100_000, mostChosen: 10_000_000 } as const;
