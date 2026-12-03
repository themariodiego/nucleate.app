import {
  dateIn,
  timeZoneOrDevice,
  timeOfDay,
  momentOf,
  displayBudget,
  editDraftSchema,
  type EditDraft,
  type EventDraft,
  type PlanningWork,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Field, TextArea } from '../ui/field';
import { DraftComparison } from './draft-comparison';
import { titleLink } from '../ui/title-link';

const words = text.planning;
export function DraftEditor({
  draft,
  pending,
  work,
  editing,
  resolve,
  result,
  write,
}: {
  draft: EventDraft;
  pending: string | undefined;
  work: PlanningWork;
  editing: (field: string, value: string, version: number) => void;
  resolve: (keepEdits: boolean) => void;
  result: RefObject<HTMLParagraphElement | null>;
  write: (change: EditDraft) => void;
}) {
  const { chapter, member } = useMe();
  const zone = timeZoneOrDevice(member.timeZone);
  const local = (instant: Date) => dateIn(instant, zone) + 'T' + timeOfDay(instant, zone);
  const [invalid, setInvalid] = useState<'end' | 'form'>();
  const end = useRef<HTMLInputElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const resolved = useRef(false);
  const fields = work.fields;
  const conflict = work.base >= 0 && work.base !== draft.version && !work.pending;
  const names = {
    title: text.proposals.title,
    description: words.description,
    location: words.location,
    audience: text.proposals.audience,
    startsAt: words.starts(zone),
    endsAt: words.ends(zone),
    capacity: words.capacity,
  };
  type FieldName = keyof typeof names;
  const saved = (field: FieldName) =>
    field === 'startsAt' || field === 'endsAt'
      ? local(new Date(draft[field]))
      : String(draft[field]);
  const control = (field: FieldName) => ({
    readOnly:
      pending === 'publish' ||
      (work.pending && 'publish' in work.pending.body && work.pending.body.publish),
    value: fields[field] ?? saved(field),
    onChange: (e: { target: { value: string } }) => {
      editing(field, e.target.value, draft.version);
      if (invalid !== 'end' || field === 'endsAt' || field === 'startsAt') setInvalid(undefined);
    },
  });
  const save = (publish: boolean) => {
    if (conflict || pending) return;
    const instant = (field: 'startsAt' | 'endsAt') => {
      const value = fields[field];
      if (value === undefined) return draft[field];
      if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return '';
      const instant = momentOf(
        value.slice(0, 10),
        Number(value.slice(11, 13)),
        zone,
        Number(value.slice(14)),
      );
      return local(instant) === value ? instant.toISOString() : '';
    };
    const read = editDraftSchema.safeParse({
      expectedMember: draft.memberId,
      base: work.base < 0 ? draft.version : work.base,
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
      const endOrder = read.error.issues.some(
        (issue) => issue.code === 'custom' && issue.path[0] === 'endsAt',
      );
      setInvalid(endOrder ? 'end' : 'form');
      if (endOrder) end.current?.focus();
      return;
    }
    write(read.data);
  };
  useLayoutEffect(() => {
    if (conflict || !resolved.current) return;
    resolved.current = false;
    saveButton.current?.focus({ preventScroll: true });
    saveButton.current?.scrollIntoView({ block: 'center' });
  }, [conflict]);
  const choose = (keepEdits: boolean) => {
    resolved.current = true;
    resolve(keepEdits);
  };
  const comparison = conflict && (
    <DraftComparison
      published={Boolean(draft.publishedAt)}
      changes={(Object.keys(names) as FieldName[]).flatMap((key) =>
        fields[key] === undefined
          ? []
          : [{ label: names[key], saved: saved(key), edited: fields[key] }],
      )}
      result={result}
      choose={choose}
    />
  );
  return (
    <>
      <p className="w-fit max-w-full text-body-sm wrap-anywhere">
        {words.owner(draft.owner || words.unnamed)}
      </p>
      {draft.approvedBudgetMinor !== null && (
        <dl>
          <dt className="text-body-sm text-ink-soft">{words.approvedBudget}</dt>
          <dd>{displayBudget(draft.approvedBudgetMinor, draft.budgetCurrency)}</dd>
        </dl>
      )}
      {draft.publishedAt ? (
        <>
          {comparison}
          <Link
            className={titleLink}
            to="/$chapter/events/$id"
            params={{ chapter: chapter.slug, id: draft.id }}
            state={{ pressed: 'ifUnclaimed' }}
          >
            {words.publishedLink}
          </Link>
        </>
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
            <TextArea
              lines={1}
              label={text.proposals.title}
              required
              maxLength={160}
              {...control('title')}
            />
            <TextArea label={words.description} maxLength={2000} {...control('description')} />
            <Field label={words.location} maxLength={500} {...control('location')} />
            <Field label={text.proposals.audience} maxLength={500} {...control('audience')} />
            <Field
              label={words.starts(zone)}
              type="datetime-local"
              required
              {...control('startsAt')}
            />
            <Field
              ref={end}
              error={invalid === 'end' ? words.endOrder : undefined}
              label={words.ends(zone)}
              type="datetime-local"
              required
              {...control('endsAt')}
            />
            <Field
              label={words.capacity}
              type="number"
              min={0}
              max={100000}
              step={1}
              required
              {...control('capacity')}
            />
            {comparison}
            {invalid === 'form' && (
              <p role="alert" className="text-body-sm text-red-ink">
                {words.invalid}
              </p>
            )}
            <div className="flex flex-wrap gap-12">
              <Button
                ref={saveButton}
                type="submit"
                variant="secondary"
                aria-disabled={Boolean(pending) || conflict}
                loading={pending === 'save'}
              >
                {words.save}
              </Button>
              <Button
                type="button"
                aria-disabled={Boolean(pending) || conflict}
                loading={pending === 'publish'}
                onClick={() => {
                  save(true);
                }}
              >
                {words.publish}
              </Button>
            </div>
          </form>
        </>
      )}
    </>
  );
}
