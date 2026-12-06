import { roles } from './permissions';
import { memberStatuses, personSchema, type Person } from './profile';
import { z } from './zod';

/**
 * A chapter's people as its members see them, by name: everybody who has joined, said their name
 * and can open the chapter, and, for a lead, who is paused as well (answer A22). Somebody who was
 * removed is not among them.
 */
export const peopleSchema = z.object({ people: z.array(personSchema) });
export type People = z.infer<typeof peopleSchema>;

/** The lead's private management list; it never contributes contact details to the directory. */
export const awaitingNameSchema = z.object({
  memberId: z.string(),
  members: z.array(z.object({ id: z.string(), reference: z.string().min(1) })),
});
export const removeAwaitingNameSchema = z.strictObject({
  status: z.literal('removed'),
  awaitingName: z.literal(true),
  reference: z.string().min(1),
  expectedMember: z.string().min(1),
});

/** What a lead changes of a member: their role, or where their membership stands. One at a time. */
export const memberChangeSchema = z.union([
  z.strictObject({ role: z.enum(roles) }),
  z.strictObject({ status: z.enum(memberStatuses) }),
]);
export type MemberChange = z.infer<typeof memberChangeSchema>;

type Standing = Pick<Person, 'id' | 'role' | 'status'>;
const leading = ({ role, status }: Pick<Standing, 'role' | 'status'>) =>
  role === 'lead' && status === 'active';

/**
 * Whether a change to one member would leave the chapter without a lead who can open it: they are
 * its only active lead, and would no longer be one. The store refuses such a change, and a screen
 * asks the same to offer none.
 */
export function leavesNoLead(
  everybody: Standing[],
  member: Standing,
  change: MemberChange,
): boolean {
  const after = { ...member, ...change };
  const others = everybody.filter((one) => one.id !== member.id && leading(one));
  return leading(member) && !leading(after) && others.length === 0;
}

/** Why a lead's change was refused: it would leave the chapter without a lead who can open it. */
export const memberChangeRefusedSchema = z.object({ refused: z.literal('lastLead') });

/**
 * Words as a search compares them: in small letters, without accents, with ø, æ and the other
 * letters that are not a letter and its mark written as their nearest plain letters, and with
 * one space between words. "  SØREN " and "soren" are the same, and so are "Åse" and "ase".
 */
export function searchKey(words: string): string {
  const plain: Record<string, string> = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', đ: 'd' };
  return words
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[øæœßłđ]/g, (letter) => plain[letter] ?? letter)
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Whether a person is found by what was typed: every word of it stands in their name or in one of
 * their skills. Nothing typed finds everybody.
 */
export function isFoundBy(
  typed: string,
  { name, skills }: Pick<Person, 'name' | 'skills'>,
): boolean {
  const said = [name, ...skills].map(searchKey);
  return searchKey(typed)
    .split(' ')
    .every((word) => said.some((part) => part.includes(word)));
}
