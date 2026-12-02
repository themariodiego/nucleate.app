import { displayBudget, editDraftSchema, type EditDraft, type EventDraft } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useState, type RefObject } from 'react';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Field, TextArea } from '../ui/field';
import { titleLink } from '../ui/title-link';

const words = text.planning;
type Changes = { base: number; values: Record<string, string> };
export function DraftEditor({
  draft,
  pending,
  edits,
  write,
}: {
  draft: EventDraft;
  pending: boolean;
  edits: RefObject<Changes>;
  write: (change: EditDraft) => void;
}) {
  const { chapter } = useMe();
  const [changes, setChanges] = useState(() => edits.current);
  const [invalid, setInvalid] = useState(false);
  const fields = changes.values;
  const control = (
    field: 'title' | 'description' | 'location' | 'audience' | 'startsAt' | 'endsAt' | 'capacity',
  ) => ({
    value:
      fields[field] ??
      String(draft[field]).slice(0, field === 'startsAt' || field === 'endsAt' ? 16 : undefined),
    onChange: (e: { target: { value: string } }) => {
      const next = {
        base: changes.base < 0 ? draft.version : changes.base,
        values: { ...fields, [field]: e.target.value },
      };
      edits.current = next;
      setChanges(next);
      setInvalid(false);
    },
  });
  const save = (publish: boolean) => {
    const instant = (field: 'startsAt' | 'endsAt') => {
      const value = fields[field];
      if (value === undefined) return draft[field];
      const ms = Date.parse(value + 'Z');
      return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
    };
    const read = editDraftSchema.safeParse({
      expectedMember: draft.memberId,
      base: changes.base < 0 ? draft.version : changes.base,
      publish,
      title: control('title').value,
      description: control('description').value,
      location: control('location').value,
      audience: control('audience').value,
      startsAt: instant('startsAt'),
      endsAt: instant('endsAt'),
      capacity: Number(control('capacity').value),
    });
    if (!read.success) {
      setInvalid(true);
      return;
    }
    write(read.data);
  };
  return (
    <>
      <p className="w-fit text-body-sm">{words.owner(draft.owner || words.unnamed)}</p>
      {draft.approvedBudgetMinor !== null && (
        <dl>
          <dt className="text-body-sm text-ink-soft">{words.approvedBudget}</dt>
          <dd>{displayBudget(draft.approvedBudgetMinor, draft.budgetCurrency)}</dd>
        </dl>
      )}
      {draft.publishedAt ? (
        <Link
          className={titleLink}
          to="/$chapter/events/$id"
          params={{ chapter: chapter.slug, id: draft.id }}
          state={{ pressed: 'ifUnclaimed' }}
        >
          {words.publishedLink}
        </Link>
      ) : (
        <>
          <p className="text-body-sm text-ink-soft">{words.private}</p>
          <form
            className="grid gap-16"
            onSubmit={(e) => {
              e.preventDefault();
              save(false);
            }}
          >
            <Field label={text.proposals.title} required maxLength={160} {...control('title')} />
            <TextArea label={words.description} maxLength={2000} {...control('description')} />
            <Field label={words.location} maxLength={500} {...control('location')} />
            <Field label={text.proposals.audience} maxLength={500} {...control('audience')} />
            <Field label={words.starts} type="datetime-local" required {...control('startsAt')} />
            <Field label={words.ends} type="datetime-local" required {...control('endsAt')} />
            <Field
              label={words.capacity}
              type="number"
              min={0}
              max={100000}
              step={1}
              required
              {...control('capacity')}
            />
            {invalid && (
              <p role="alert" className="text-body-sm text-red-ink">
                {words.invalid}
              </p>
            )}
            <div className="flex flex-wrap gap-12">
              <Button type="submit" variant="secondary" disabled={pending}>
                {words.save}
              </Button>
              <Button type="button" disabled={pending} onClick={() => save(true)}>
                {words.publish}
              </Button>
            </div>
          </form>
        </>
      )}
    </>
  );
}
