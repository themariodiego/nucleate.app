import {
  dateIn,
  timeZoneOrDevice,
  timeOfDay,
  momentOf,
  displayBudget,
  type EditDraft,
  type EventDraft,
  type PlanningWork,
} from '@nucleate/shared';
import { editDraftSchema } from '@nucleate/shared/event-planning';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useMe } from '../shell/chapter';
import { planningWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Field, TextArea } from '../ui/field';
import { DraftComparison } from './draft-comparison';
import { titleLink } from '../ui/title-link';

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
  const [validating, setValidating] = useState<boolean>();
  const form = useRef<HTMLFormElement>(null);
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
  const value = (field: FieldName) => fields[field] ?? saved(field);
  const inspect = (publish: boolean) => {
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
    return editDraftSchema.safeParse({
      expectedMember: draft.memberId,
      base: work.base < 0 ? draft.version : work.base,
      publish,
      title: value('title'),
      description: value('description'),
      location: value('location'),
      audience: value('audience'),
      startsAt: instant('startsAt'),
      endsAt: instant('endsAt'),
      capacity: Number(value('capacity').trim() || NaN),
    });
  };
  const issues = (publish: boolean, read: ReturnType<typeof inspect>) => {
    const errors: Partial<Record<FieldName, string>> = {};
    for (const issue of read.error?.issues ?? []) {
      const field = issue.path[0] as FieldName;
      if (field in names) {
        errors[field] =
          field === 'endsAt' && issue.code === 'custom'
            ? words.endOrder
            : field === 'capacity' && !publish
              ? words.errors.draftCapacity
              : words.errors[field];
      }
    }
    return errors;
  };
  const errors = validating === undefined ? {} : issues(validating, inspect(validating));
  const control = (field: FieldName) => ({
    name: field,
    readOnly:
      pending === 'publish' ||
      (work.pending && 'publish' in work.pending.body && work.pending.body.publish),
    error: errors[field],
    value: value(field),
    onChange: (e: { target: { value: string } }) => {
      editing(field, e.target.value, draft.version);
    },
  });
  const save = (publish: boolean) => {
    if (conflict || pending) return;
    const read = inspect(publish);
    if (!read.success) {
      flushSync(() => {
        setValidating(publish);
      });
      const invalid = issues(publish, read);
      const first = (Object.keys(names) as FieldName[]).find((field) => invalid[field]);
      const control = first && form.current?.elements.namedItem(first);
      if (control instanceof HTMLElement) control.focus();
      return;
    }
    setValidating(undefined);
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
            ref={form}
            data-member-form
            noValidate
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
            <Field label={words.ends(zone)} type="datetime-local" required {...control('endsAt')} />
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
            <div className="flex flex-wrap gap-12">
              <Button
                ref={saveButton}
                name="saveDraft"
                type="submit"
                variant="secondary"
                aria-disabled={Boolean(pending) || conflict}
                loading={pending === 'save'}
              >
                {words.save}
              </Button>
              <Button
                type="button"
                name="publishDraft"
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
