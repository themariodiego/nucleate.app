import { expect, it } from 'vitest';
import {
  isOpportunityOpen,
  isSafeOpportunityLink,
  newOpportunitySchema,
  opportunityKinds,
  opportunityLimits,
  opportunityLinkSchema,
  opportunitySaveSchema,
} from './opportunities';

const valid = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Summer Biotech Intern',
  kind: 'internship' as const,
  link: 'https://example.com/internship',
  closingDate: '2027-06-30',
};

it('accepts valid opportunities across all four kinds and trims outer whitespace', () => {
  for (const kind of opportunityKinds) {
    const parsed = newOpportunitySchema.parse({
      ...valid,
      kind,
      title: '  Nordic   Fellowship  ',
      link: '  http://example.com/apply?role=1  ',
    });
    expect(parsed.kind).toBe(kind);
    expect(parsed.title).toBe('Nordic Fellowship');
    expect(parsed.link).toBe('http://example.com/apply?role=1');
  }
});

it('rejects unsafe URL schemes and malformed links at the edge and before rendering', () => {
  const unsafe = [
    '',
    '   ',
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'ftp://example.com/file',
    '/relative/path',
    'example.com/no-scheme',
    `https://example.com/${'a'.repeat(opportunityLimits.link)}`,
  ];
  for (const link of unsafe) {
    expect(opportunityLinkSchema.safeParse(link).success, link).toBe(false);
    expect(newOpportunitySchema.safeParse({ ...valid, link }).success, link).toBe(false);
  }
  expect(isSafeOpportunityLink('https://example.com/job')).toBe(true);
  expect(isSafeOpportunityLink('http://example.com/job')).toBe(true);
  expect(isSafeOpportunityLink('javascript:alert(1)')).toBe(false);
  expect(isSafeOpportunityLink('data:text/html,hi')).toBe(false);
  expect(isSafeOpportunityLink('not-a-url')).toBe(false);
});

it('rejects empty titles, overlong titles, invalid kinds, invalid dates and extra keys', () => {
  expect(newOpportunitySchema.safeParse({ ...valid, title: '   ' }).success).toBe(false);
  expect(
    newOpportunitySchema.safeParse({ ...valid, title: 'a'.repeat(opportunityLimits.title + 1) })
      .success,
  ).toBe(false);
  expect(newOpportunitySchema.safeParse({ ...valid, kind: 'fellowship' }).success).toBe(false);
  expect(newOpportunitySchema.safeParse({ ...valid, closingDate: '2027-02-30' }).success).toBe(
    false,
  );
  expect(newOpportunitySchema.safeParse({ ...valid, closingDate: '30/06/2027' }).success).toBe(
    false,
  );
  expect(newOpportunitySchema.safeParse({ ...valid, extra: true }).success).toBe(false);
  expect(opportunitySaveSchema.safeParse({ saved: true }).success).toBe(true);
  expect(opportunitySaveSchema.safeParse({ saved: 'yes' }).success).toBe(false);
});

it('keeps an opportunity open through its closing date and closes it strictly after', () => {
  expect(isOpportunityOpen('2027-06-30', '2027-06-29')).toBe(true);
  expect(isOpportunityOpen('2027-06-30', '2027-06-30')).toBe(true);
  expect(isOpportunityOpen('2027-06-30', '2027-07-01')).toBe(false);
});
