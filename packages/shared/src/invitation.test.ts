import { expect, it } from 'vitest';
import { inviteSchema, mostInvitedAtOnce } from './invitation';

const person = (at: number) => ({ email: `person${at}@nucleate.test`, role: 'member' });
const people = (count: number) => Array.from({ length: count }, (_, at) => person(at));
const takes = (asked: unknown) => inviteSchema.safeParse(asked).success;

it('reads each address without its capitals and outer spaces, with one of the three roles', () => {
  const asked = { people: [{ email: ' Nora@Nucleate.test ', role: 'lead' }, person(1)] };
  expect(inviteSchema.parse(asked).people).toEqual([
    { email: 'nora@nucleate.test', role: 'lead' },
    person(1),
  ]);
  expect(takes({ people: people(mostInvitedAtOnce) })).toBe(true);
});

it('takes nothing but a list of one to fifty addresses, each once, each with a role', () => {
  const twice = [person(1), { ...person(1), email: 'PERSON1@nucleate.test ' }];
  for (const asked of [
    { people: [] },
    { people: people(mostInvitedAtOnce + 1) },
    { people: twice },
    { people: [{ ...person(1), email: 'nobody' }] },
    { people: [{ ...person(1), email: `${'a'.repeat(250)}@nucleate.test` }] },
    { people: [{ ...person(1), role: 'owner' }] },
    { people: [{ email: person(1).email }] },
    { people: 'nora@nucleate.test' },
    undefined,
  ]) {
    expect(takes(asked), JSON.stringify(asked)).toBe(false);
  }
});
