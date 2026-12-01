import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  changeGuideDraft,
  clearGuideDraft,
  fieldVersions,
  guideSnapshot,
  savedCreations,
} from './guide-drafts';

const scope = 'guide:alpha:member';
const key = scope + ':new:desk';
const original = {
  id: crypto.randomUUID(),
  base: null,
  submissionId: crypto.randomUUID(),
  content: {
    title: 'Desk',
    category: 'Events',
    purpose: 'Welcome members.',
    body: 'Bring badges.',
  },
};

beforeEach(() => {
  const data: Record<string, string> = {};
  vi.stubGlobal(
    'localStorage',
    Object.defineProperties(data, {
      getItem: { value: (k: string) => data[k] ?? null },
      setItem: {
        value: (k: string, v: string) => {
          data[k] = v;
        },
      },
      removeItem: {
        value: (k: string) => {
          Reflect.deleteProperty(data, k);
        },
      },
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

it('keeps independently written field revisions and clears only a generation actually published', () => {
  const seen = guideSnapshot(key, original);
  const title = changeGuideDraft(key, seen, 'title', {
    ...original,
    content: { ...original.content, title: 'Welcome desk' },
  });
  const body = changeGuideDraft(key, seen, 'body', {
    ...original,
    content: { ...original.content, body: 'Sort the badges.' },
  });
  clearGuideDraft(key, title);
  expect(guideSnapshot(key)?.draft).toMatchObject({
    id: original.id,
    base: null,
    content: { title: 'Welcome desk', body: 'Sort the badges.' },
  });
  expect(savedCreations(scope)).toMatchObject([{ id: original.id, title: 'Welcome desk' }]);
  clearGuideDraft(key, body);
  expect(savedCreations(scope)).toEqual([]);
});

it('preserves same-field choices across a concurrent resolution and a late writer after clear', () => {
  const start = guideSnapshot(key, original);
  const left = changeGuideDraft(key, start, 'body', {
    ...original,
    content: { ...original.content, body: 'Left.' },
  });
  const both = changeGuideDraft(key, start, 'body', {
    ...original,
    content: { ...original.content, body: 'Right.' },
  });
  expect(fieldVersions(both, 'body').sort()).toEqual(['Left.', 'Right.']);
  changeGuideDraft(key, left, 'body', {
    ...original,
    content: { ...original.content, body: 'New left.' },
  });
  const choice = changeGuideDraft(key, both, 'body', {
    ...original,
    content: { ...original.content, body: 'Right.' },
  });
  expect(fieldVersions(choice, 'body').sort()).toEqual(['New left.', 'Right.']);
  clearGuideDraft(key, choice);
  const late = changeGuideDraft(key, choice, 'title', {
    ...choice.draft,
    content: { ...choice.draft.content, title: 'Late title' },
  });
  expect(late.draft.id).toBe(original.id);
  expect(savedCreations(scope)).toMatchObject([{ id: original.id, title: 'Late title' }]);
});
