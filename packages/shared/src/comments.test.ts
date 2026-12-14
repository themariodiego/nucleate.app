import { expect, it } from 'vitest';
import { activitySchema, commentSchema, mentionsIn, piecesOf, whyNotAComment } from './comments';

const nora = 'member-demo-alpha.member1';
const greta = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

it('reads the members a comment mentions from its body, by id, each once, in the order written (story 3.6)', () => {
  expect(
    mentionsIn(
      `Thanks @[${greta}], can you book the hall? @[${nora}] knows the place. @[${greta}]`,
    ),
  ).toEqual([greta, nora]);
  // Plain words with an @ or brackets in them mention nobody: an id has no space and no bracket.
  expect(mentionsIn('Mail me at name@example.org, see [the list] and @[the hall]')).toEqual([]);
  expect(mentionsIn('@[] and @[[x]] mention nobody')).toEqual([]);
  expect(mentionsIn('')).toEqual([]);
});

it('cuts a body into words and mentions, as a page draws them, and nothing is read as markup', () => {
  expect(piecesOf(`Thanks @[${greta}] for <b>this</b> @[${nora}]`)).toEqual([
    { words: 'Thanks ' },
    { mention: greta },
    { words: ' for <b>this</b> ' },
    { mention: nora },
  ]);
  expect(piecesOf('No mention here.')).toEqual([{ words: 'No mention here.' }]);
  expect(piecesOf(`@[${nora}]`)).toEqual([{ mention: nora }]);
  expect(piecesOf('')).toEqual([]);
});

it('takes a comment of plain words, trimmed, a few lines at most, and nothing empty', () => {
  expect(commentSchema.parse({ body: '  Looks good.  ' })).toEqual({ body: 'Looks good.' });
  for (const body of ['', '   ', 'a'.repeat(601), 7, null]) {
    expect(commentSchema.safeParse({ body }).success, JSON.stringify(body)).toBe(false);
  }
  expect(commentSchema.safeParse({ body: 'a'.repeat(600) }).success).toBe(true);
  // Browser clients can never forge server-only attribution fields.
  expect(commentSchema.safeParse({ body: 'Looks good.', viaClaude: true }).success).toBe(false);
});

it('says why a body is no comment: nothing in it, or too long once each mention is an id, and nothing where it is one', () => {
  expect(whyNotAComment('')).toBe('empty');
  expect(whyNotAComment('   ')).toBe('empty');
  expect(whyNotAComment('Looks good.')).toBeUndefined();
  expect(whyNotAComment(`${'a'.repeat(599)} `)).toBeUndefined();
  // Typed as 590 letters with a name, sent as more once the name is the member's id.
  expect(whyNotAComment(`${'a'.repeat(590)} @[${greta}]`)).toBe('tooLong');
  // The two halves agree with the one rule.
  for (const body of ['', '  ', 'a'.repeat(601), 'a'.repeat(600), 'x']) {
    expect(whyNotAComment(body) === undefined, body.length.toString()).toBe(
      commentSchema.safeParse({ body }).success,
    );
  }
});

it('tells an activity as comments and events, each with who and when', () => {
  const by = { id: nora, name: 'Nora Example', photo: null };
  const at = '2026-12-01T09:00:00.000Z';
  const read = activitySchema.safeParse({
    activity: [
      { kind: 'sent-back', id: 'e1', by, at, detail: 'Add the photos.' },
      {
        kind: 'comment',
        id: 'c1',
        by,
        at,
        body: `Hi @[${greta}]`,
        mentions: [{ id: greta, name: 'Greta Example' }],
        editedAt: null,
      },
      { kind: 'comment', id: 'c2', by, at, body: 'Changed.', mentions: [], editedAt: at },
    ],
  });
  expect(read.success).toBe(true);
  // A kind no event has, and a comment without its mentions, are not an activity.
  expect(
    activitySchema.safeParse({ activity: [{ kind: 'liked', id: 'e', by, at, detail: '' }] })
      .success,
  ).toBe(false);
  expect(
    activitySchema.safeParse({
      activity: [{ kind: 'comment', id: 'c', by, at, body: 'x', editedAt: null }],
    }).success,
  ).toBe(false);
});
