import { describe, expect, it } from 'vitest';
import { sectionsOf } from './playbooks';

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
