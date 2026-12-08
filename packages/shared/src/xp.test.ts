import { expect, it } from 'vitest';
import {
  fastReviewHours,
  fastReviewXp,
  feedSchema,
  isFastReview,
  rankedXpKinds,
  xpKinds,
} from './xp';

const submitted = new Date('2026-12-01T09:00:00Z');
const hoursLater = (hours: number) => new Date(submitted.getTime() + hours * 60 * 60 * 1000);

it('counts a review as fast within 48 hours of the submission it answers, and not a moment later', () => {
  expect([fastReviewXp, fastReviewHours]).toEqual([5, 48]);
  expect(isFastReview(submitted, submitted)).toBe(true);
  expect(isFastReview(submitted, hoursLater(47.99))).toBe(true);
  expect(isFastReview(submitted, hoursLater(48))).toBe(true);
  expect(isFastReview(submitted, new Date(hoursLater(48).getTime() + 1))).toBe(false);
  expect(isFastReview(submitted, hoursLater(72))).toBe(false);
});

it('ranks the kinds of award by name, so that focus time and any kind added later stay off Rank', () => {
  expect(rankedXpKinds).toEqual([
    ...['task-approved', 'fast-review', 'onboarding', 'event-crew'],
    'correction',
  ]);
  expect(rankedXpKinds).not.toContain('focus');
  for (const kind of rankedXpKinds) expect(xpKinds).toContain(kind);
});

it('knows the kinds of award, and reads the feed by its schema', () => {
  expect(xpKinds).toEqual([
    ...['task-approved', 'fast-review', 'onboarding', 'event-crew'],
    ...['focus', 'correction'],
  ]);
  const feed = {
    xp: 30,
    next: null,
    mine: [
      {
        id: 'x2',
        kind: 'fast-review',
        task: { id: 't1', title: 'Book a room' },
        xp: 5,
        at: '2026-12-01T09:00:00.000Z',
      },
    ],
    items: [
      {
        id: 'x1',
        kind: 'task',
        by: { id: 'm1', name: 'Nora Example', photo: null },
        task: { id: 't1', title: 'Book a room' },
        xp: 25,
        at: '2026-12-01T09:00:00.000Z',
      },
    ],
  };
  expect(feedSchema.parse(feed)).toEqual(feed);
  expect(feedSchema.safeParse({ ...feed, xp: 2.5 }).success).toBe(false);
  expect(
    feedSchema.safeParse({ ...feed, mine: [{ ...feed.mine[0], kind: 'cheer' }] }).success,
  ).toBe(false);
  expect(
    feedSchema.safeParse({ ...feed, items: [{ ...feed.items[0], at: 'today' }] }).success,
  ).toBe(false);
});
