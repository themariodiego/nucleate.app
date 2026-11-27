import { submitSchema, taskLimits } from '@nucleate/shared';
import { expect, it } from 'vitest';
import { linksIn, wrongIn } from './handing-in';

const link = 'https://example.com/post';
/** What the form says of what was typed: the shared schema's refusals, each under its field. */
const said = (note: string, links: string) => {
  const read = submitSchema.safeParse({ note, links: linksIn(links) });
  return read.success ? {} : wrongIn(read.error.issues);
};

it('reads the links field as one address a line, with the spaces and the empty lines let go', () => {
  expect(linksIn(`  ${link} \n\n https://example.com/photos\n`)).toEqual([
    link,
    'https://example.com/photos',
  ]);
  expect(linksIn('')).toEqual([]);
});

it('says one sentence for each cause, under the field it is about', () => {
  expect(said('', link)).toEqual({ note: 'Say what you did.' });
  expect(said('Done.', '')).toEqual({ links: 'Add at least one https link as proof.' });
  expect(said('Done.', Array.from({ length: 6 }, (_, at) => `${link}/${at}`).join('\n'))).toEqual({
    links: 'Add at most five links.',
  });
  expect(said('Done.', `${link}\n${link}`)).toEqual({ links: 'Each link once.' });
  for (const bad of ['http://example.com/post', 'example.com/post', 'https://localhost/x']) {
    expect(said('Done.', `${link}\n${bad}`), bad).toEqual({
      links: 'Every link must be a web address that starts with https://.',
    });
  }
  expect(said('Done.', `https://example.com/${'a'.repeat(taskLimits.link)}`)).toEqual({
    links: `A link has at most ${taskLimits.link} letters.`,
  });
  // Both fields at once, each its own sentence.
  expect(said('', '')).toEqual({
    note: 'Say what you did.',
    links: 'Add at least one https link as proof.',
  });
});
