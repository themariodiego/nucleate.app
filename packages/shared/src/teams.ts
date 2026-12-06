import { personSchema } from './profile';
import { z } from './zod';

/** How long a team's name and the line on what it is for may be. */
export const teamLimits = { name: 40, purpose: 140 } as const;

/** Words as a team keeps them: one line, the outer spaces gone and every run of spaces one space. */
const plain = (words: string) => words.trim().replace(/\s+/g, ' ');
/** One line of at least a letter and at most `most`, read as `plain` words: a name, a title. */
export const oneLine = (most: number) =>
  z.string().transform(plain).pipe(z.string().min(1).max(most));

/** What starting a team sends: its name and one line on what it is for. Spaces alone are neither. */
export const newTeamSchema = z.object({
  name: oneLine(teamLimits.name),
  purpose: oneLine(teamLimits.purpose),
});
export type NewTeam = z.infer<typeof newTeamSchema>;

/**
 * The form in which two names of teams of one chapter are compared, so that a chapter has one team
 * of each name, whatever its capitals and spaces: "Outreach" and " outreach " are one.
 */
export const teamNameKey = (name: string) => plain(name).normalize('NFC').toLocaleLowerCase('en');

/** A team or a member of the chapter, named by their id there, in a request's body or its address. */
export const idInChapterSchema = z.string().min(1).max(64);
const memberId = idInChapterSchema;

/** Who a lead adds to a team: members of the chapter, by id, each once, fifty at most. */
export const addToTeamSchema = z.object({
  members: z
    .array(memberId)
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length),
});

/** Whom a lead names a team's team coordinator: one of its members. */
export const coordinatorSchema = z.object({ member: memberId });

/** A lead's or the team coordinator's answer to a member who asked to join. */
export const joinAnswerSchema = z.object({ accept: z.boolean() });

/** A member as a team shows them: their name and their photo's name, and nothing else of them. */
export const teamPersonSchema = personSchema.pick({ id: true, name: true, photo: true });
export type TeamPerson = z.infer<typeof teamPersonSchema>;

/**
 * A team, as a member of its chapter sees it. `coordinator` and `members` name people of the
 * answer's `people`, the members by name. `request` is where the member who reads it stands: they
 * asked to join, they were declined and may ask again, or neither. `asking` is who asked to join,
 * oldest first, and is there only for a member who may answer them.
 */
export const teamSchema = z.object({
  id: z.string(),
  name: z.string(),
  purpose: z.string(),
  coordinator: z.string().nullable(),
  members: z.array(z.string()),
  request: z.enum(['asked', 'declined']).nullable(),
  asking: z.array(z.string()).optional(),
});
export type Team = z.infer<typeof teamSchema>;

/**
 * A chapter's teams by name, and the people they name. For a member who may add people to a team
 * the people are everybody in the chapter who has said their name, the people to choose from.
 */
export const teamsSchema = z.object({
  mayManage: z.boolean().default(false),
  people: z.array(teamPersonSchema),
  teams: z.array(teamSchema),
});
export type Teams = z.infer<typeof teamsSchema>;

/**
 * Why a change to a team was not made: there is no such team; another team of the chapter has
 * that name; who was named is no member of the chapter, or not of the team; or the request was
 * answered already, by somebody else or a moment ago.
 */
export const teamRefusals = ['noTeam', 'taken', 'notMember', 'notOnTeam', 'answered'] as const;
export type TeamRefusal = (typeof teamRefusals)[number];

/** How a change to a team answers when it was not made, but for a team that is not there: 404. */
export const teamRefusedSchema = z.object({
  refused: z.enum(teamRefusals).exclude(['noTeam']),
});
export interface TeamRefused {
  refused: TeamRefusal;
}
