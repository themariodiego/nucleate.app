import { expect, it } from 'vitest';
import { isTimeZone, timeZoneLabel, timeZones } from './dates';
import { profileLimits, profileSchema, skillsFrom } from './profile';

const profile = {
  name: 'Gudrun Example',
  line: '',
  work: '',
  skills: [],
  wants: [],
  timeZone: 'Europe/Copenhagen',
  showEmail: false,
};
const takes = (asked: unknown) => profileSchema.safeParse(asked).success;
const many = (count: number) => Array.from({ length: count }, (_, at) => `Skill ${at}`);

it('reads a list of skills as it is typed: by commas, each once whatever its capitals', () => {
  expect(skillsFrom(' Events, writing ,, events,Public  speaking, ')).toEqual([
    'Events',
    'writing',
    'Public speaking',
  ]);
  expect(skillsFrom('   ')).toEqual([]);
});

it('needs a name and nothing else, and trims what is said', () => {
  expect(profileSchema.parse({ ...profile, name: '  Gudrun  ', line: ' Hi. ' })).toMatchObject({
    name: 'Gudrun',
    line: 'Hi.',
  });
  expect(takes({ ...profile, skills: many(profileLimits.skills) })).toBe(true);
});

it('keeps no time zone until one is chosen, and a chosen one by the platform’s own name', () => {
  expect(profileSchema.parse({ ...profile, timeZone: null }).timeZone).toBeNull();
  expect(profileSchema.parse({ ...profile, timeZone: 'europe/copenhagen' }).timeZone).toBe(
    'Europe/Copenhagen',
  );
  expect(takes({ ...profile, timeZone: `Europe/${'x'.repeat(60)}` })).toBe(false);
});

it('takes the choice to be shown among who is working now, and leaves it unsaid where a save does not say it', () => {
  expect(profileSchema.parse({ ...profile, showWorking: false }).showWorking).toBe(false);
  expect(profileSchema.parse(profile)).not.toHaveProperty('showWorking');
  expect(takes({ ...profile, showWorking: 'no' })).toBe(false);
});

it('refuses no name, a name of spaces, anything too long, a skill twice and an unknown zone', () => {
  for (const asked of [
    { ...profile, name: '' },
    { ...profile, name: '   ' },
    { ...profile, name: 'a'.repeat(profileLimits.name + 1) },
    { ...profile, line: 'a'.repeat(profileLimits.line + 1) },
    { ...profile, work: 'a'.repeat(profileLimits.work + 1) },
    { ...profile, skills: many(profileLimits.skills + 1) },
    { ...profile, wants: ['a'.repeat(profileLimits.skill + 1)] },
    { ...profile, skills: ['Events', 'EVENTS'] },
    { ...profile, skills: ['Events, writing'] },
    { ...profile, wants: [' '] },
    { ...profile, timeZone: 'Mars/Olympus_Mons' },
    { ...profile, showEmail: 'yes' },
    { name: 'Gudrun Example' },
  ]) {
    expect(takes(asked), JSON.stringify(asked)).toBe(false);
  }
});

it('offers the platform’s time zones, with the device’s among them where the list leaves it out', () => {
  const zones = timeZones('Europe/Copenhagen');
  expect(zones).toContain('Asia/Tokyo');
  expect(zones.filter((zone) => zone === 'Europe/Copenhagen')).toHaveLength(1);
  expect(timeZones('UTC')).toContain('UTC');
  expect(isTimeZone('UTC')).toBe(true);
  expect(isTimeZone('Nowhere/At_All')).toBe(false);
  expect(timeZoneLabel('America/New_York', new Date('2026-01-15T12:00:00Z'))).toBe(
    'New York (GMT-5)',
  );
  expect(timeZoneLabel('Asia/Kolkata')).toBe('Kolkata (GMT+5:30)');
});
