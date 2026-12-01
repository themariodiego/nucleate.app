import { describe, expect, it } from 'vitest';
import { reviewDueAt, sectionsOf, safeGuideLink } from './playbooks';

describe('playbook sections', () => {
  it('keeps unheaded guides, introductory paragraphs and repeated headings in order', () => {
    expect(sectionsOf('A guide from before headings.')).toEqual([
      { heading: null, body: 'A guide from before headings.' },
    ]);
    expect(
      sectionsOf('First.\r\n\r\n## Set up\r\nOne.\r\n\r\nTwo.\r\n## Set up\r\nThree.'),
    ).toEqual([
      { heading: null, body: 'First.' },
      { heading: 'Set up', body: 'One.\n\nTwo.' },
      { heading: 'Set up', body: 'Three.' },
    ]);
  });
});

it('schedules review six calendar months later, clamping month ends in UTC', () => {
  expect(reviewDueAt(new Date('2027-08-31T12:15:00Z'))).toBe('2028-02-29T12:15:00.000Z');
  expect(reviewDueAt(new Date('2026-08-31T12:15:00Z'))).toBe('2027-02-28T12:15:00.000Z');
});

it('links only to absolute HTTP or HTTPS addresses', () => {
  expect(safeGuideLink('https://example.com/map')).toBe('https://example.com/map');
  for (const address of ['other', '//example.com', 'data:text/plain,Hello', 'javascript:void(0)']) {
    expect(safeGuideLink(address)).toBeNull();
  }
});
