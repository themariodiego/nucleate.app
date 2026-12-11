import { expect, it } from 'vitest';
import {
  actionItemToTaskSchema,
  agendaPreviewOf,
  newOneOnOneActionItemSchema,
  newOneOnOneSchema,
  oneOnOneChangeSchema,
  oneOnOneLimits,
} from './one-on-ones';

const id = '11111111-1111-4111-8111-111111111111';

it('validates planning a 1:1 and trims agenda', () => {
  const parsed = newOneOnOneSchema.parse({
    id,
    partnerId: 'member-nora',
    date: '2027-02-18',
    agenda: '  Review mentoring goals  ',
  });
  expect(parsed.agenda).toBe('Review mentoring goals');
  expect(
    newOneOnOneSchema.safeParse({ id, partnerId: 'member-nora', date: '2027-02-30' }).success,
  ).toBe(false);
  expect(
    newOneOnOneSchema.safeParse({ id: 'not-a-uuid', partnerId: 'member-nora', date: '2027-02-18' })
      .success,
  ).toBe(false);
  expect(
    newOneOnOneSchema.safeParse({
      id,
      partnerId: 'member-nora',
      date: '2027-02-18',
      agenda: 'a'.repeat(oneOnOneLimits.agenda + 1),
    }).success,
  ).toBe(false);
});

it('requires at least one field when editing a 1:1 and enforces limits', () => {
  expect(oneOnOneChangeSchema.safeParse({}).success).toBe(false);
  expect(oneOnOneChangeSchema.parse({ agenda: '  Updated agenda  ' })).toEqual({
    agenda: 'Updated agenda',
  });
  expect(oneOnOneChangeSchema.parse({ notes: '' })).toEqual({ notes: '' });
  expect(
    oneOnOneChangeSchema.safeParse({ notes: 'x'.repeat(oneOnOneLimits.notes + 1) }).success,
  ).toBe(false);
});

it('validates action items as a single line within task title length', () => {
  expect(newOneOnOneActionItemSchema.parse({ id, text: '  Send invites  ' }).text).toBe(
    'Send invites',
  );
  expect(newOneOnOneActionItemSchema.safeParse({ id, text: '   ' }).success).toBe(false);
  expect(newOneOnOneActionItemSchema.parse({ id, text: 'Line 1\nLine 2' }).text).toBe(
    'Line 1 Line 2',
  );
  expect(
    newOneOnOneActionItemSchema.safeParse({
      id,
      text: 'x'.repeat(oneOnOneLimits.actionItem + 1),
    }).success,
  ).toBe(false);
});

it('validates turning an action item into a task', () => {
  const parsed = actionItemToTaskSchema.parse({
    requestId: id,
    title: '  Draft invite  ',
    why: '  Speakers need notice.  ',
    done: '  Sent to three speakers.  ',
    size: 'medium',
    due: '2027-03-01',
    assigneeId: 'member-nora',
  });
  expect(parsed).toMatchObject({
    title: 'Draft invite',
    why: 'Speakers need notice.',
    done: 'Sent to three speakers.',
    assigneeId: 'member-nora',
  });
  expect(
    actionItemToTaskSchema.safeParse({
      requestId: id,
      title: '',
      why: '',
      done: '',
      size: 'small',
      due: null,
      assigneeId: null,
    }).success,
  ).toBe(false);
});

it('builds a single-line preview of an agenda', () => {
  expect(agendaPreviewOf('  First line\nSecond line  ')).toBe('First line Second line');
  const long = 'word '.repeat(40);
  const preview = agendaPreviewOf(long);
  expect(preview.length).toBeLessThanOrEqual(oneOnOneLimits.agendaPreview);
  expect(preview.endsWith('…')).toBe(true);
});

it('rejects unknown fields on request schemas', () => {
  expect(
    newOneOnOneSchema.safeParse({
      id,
      partnerId: 'member-nora',
      date: '2027-02-18',
      extra: true,
    }).success,
  ).toBe(false);
  expect(oneOnOneChangeSchema.safeParse({ notes: 'ok', extra: true }).success).toBe(false);
  expect(newOneOnOneActionItemSchema.safeParse({ id, text: 'Do thing', extra: true }).success).toBe(
    false,
  );
  expect(
    actionItemToTaskSchema.safeParse({
      requestId: id,
      title: 'Draft invite',
      why: 'Why',
      done: 'Done',
      size: 'small',
      due: null,
      assigneeId: null,
      extra: true,
    }).success,
  ).toBe(false);
});
