import { expect, test } from 'vitest';
import { storyOf } from './stories.mjs';

test('reads a story’s number, title and criteria as the product owner wrote them', () => {
  const story = storyOf('NA-17');

  expect(story).toMatchObject({
    key: 'NA-17',
    number: '1.5',
    title: 'Watch the evidence and accept from my phone',
  });
  expect(story.criteria).toHaveLength(5);
  expect(story.criteria[2]).toBe(
    "The board page in the repository shows every story's status and evidence links, and changes with each move.",
  );
});

test('knows no story for a work item that is an epic, or is not there', () => {
  expect(() => storyOf('NA-1')).toThrow('No story');
  expect(() => storyOf('NA-999')).toThrow('No story');
});
