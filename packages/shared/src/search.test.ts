import { describe, expect, it } from 'vitest';
import { searchKey } from './people';
import {
  searchLimits,
  searchMatchRank,
  searchQuerySchema,
  searchResultsSchema,
  searchTermsOf,
} from './search';

describe('searchQuerySchema', () => {
  it('defaults omitted query to empty string and accepts queries up to maxQuery', () => {
    expect(searchQuerySchema.parse({})).toEqual({ q: '' });
    expect(searchQuerySchema.parse({ q: '  solstice  ' })).toEqual({ q: '  solstice  ' });
    const exact = 'a'.repeat(searchLimits.maxQuery);
    expect(searchQuerySchema.parse({ q: exact })).toEqual({ q: exact });
  });

  it('rejects queries longer than maxQuery', () => {
    const tooLong = 'a'.repeat(searchLimits.maxQuery + 1);
    expect(searchQuerySchema.safeParse({ q: tooLong }).success).toBe(false);
  });
});

describe('searchTermsOf and searchMatchRank', () => {
  it('folds case, diacritics, Nordic letters and extra whitespace', () => {
    expect(searchTermsOf('  Søren   Åse  ')).toEqual(['soren', 'ase']);
    expect(searchTermsOf('   ')).toEqual([]);
  });

  it('ranks primary prefix ahead of primary substring, multi-term primary, and secondary fields', () => {
    const query = searchKey('winter meetup');
    const terms = searchTermsOf(query);

    expect(searchMatchRank(query, terms, 'Winter meetup planning', [])).toBe(0);
    expect(searchMatchRank(query, terms, 'Book a room for the winter meetup', [])).toBe(1);
    expect(searchMatchRank(query, terms, 'Meetup notes for the winter', [])).toBe(2);
    expect(
      searchMatchRank(query, terms, 'Venue checklist', ['Prepares the winter meetup room']),
    ).toBe(3);
    expect(searchMatchRank(query, terms, 'Spring mixer', ['Only mentions winter'])).toBeNull();
  });

  it('matches accented names and skills with plain ASCII queries', () => {
    const query = searchKey('soren');
    const terms = searchTermsOf(query);
    expect(searchMatchRank(query, terms, 'Søren Example', ['Event hosting'])).toBe(0);
  });
});

describe('searchResultsSchema', () => {
  it('accepts valid grouped results and enforces perGroup cap', () => {
    const valid = {
      memberId: 'm1',
      timeZone: 'Europe/Copenhagen',
      tasks: [
        {
          id: 't1',
          title: 'Welcome post',
          state: 'open',
          size: 'small',
          team: 'Events',
          due: '2026-12-20',
          holder: null,
        },
      ],
      playbooks: [
        {
          id: 'p1',
          title: 'Welcome guide',
          category: 'Getting started',
          purpose: 'Orient new members.',
        },
      ],
      events: [
        {
          id: 'e1',
          title: 'Winter welcome evening',
          kind: 'event',
          startsAt: '2026-12-18T18:00:00.000Z',
          endsAt: '2026-12-18T19:30:00.000Z',
          roughDate: null,
          location: 'Commons Hall',
          proposalStatus: null,
        },
      ],
      people: [
        {
          id: 'u1',
          name: 'Nora Example',
          role: 'member',
          photo: null,
          line: 'Event volunteer',
          skills: ['Events'],
          teams: ['Events'],
        },
      ],
      more: { tasks: false, playbooks: false, events: false, people: false },
    };
    expect(searchResultsSchema.parse(valid)).toEqual(valid);

    const overflow = Array.from({ length: searchLimits.perGroup + 1 }, (_, index) => ({
      id: `p-${index}`,
      title: `Guide ${index}`,
      category: 'Events',
      purpose: 'Purpose.',
    }));
    expect(searchResultsSchema.safeParse({ ...valid, playbooks: overflow }).success).toBe(false);
  });
});
