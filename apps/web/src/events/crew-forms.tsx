import {
  amountInMinor,
  roleDraftSchema,
  wrapDraftSchema,
  budgetDraftSchema,
  decimalAmount,
  showAmount,
  type Crew,
  type CrewChange,
} from '@nucleate/shared/crew';
import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useStoredDraft } from '../use-comment-draft';
import { crewWords as w, text } from '../text';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { ComparedFields } from './draft-comparison';
import { compareBudgetLine, editValues } from './crew-budget-changes';

type Budget = NonNullable<Crew['budget']>;
type Line = Budget['lines'][number];
type WithoutMember<C> = C extends { expectedMember: string } ? Omit<C, 'expectedMember'> : never;
export type Action = WithoutMember<CrewChange>;
export type Save = (
  change: Action,
  control: HTMLElement | null,
  success?: (focus: boolean) => void,
) => Promise<void>;
export function useCrewDrafts(scope: string, currency: string) {
  const role = useStoredDraft(scope + ':role', roleDraftSchema);
  // Keep this tab’s original line and local fields through reload. A newly opened tab
  // can still resume an unfinished draft from this member’s last visit.
  const budget = useStoredDraft(
    scope + ':budget:' + currency,
    budgetDraftSchema,
    undefined,
    'sessionStorage',
    'localStorage',
  );
  const switching = useState<string>();
  const wrap = useStoredDraft(
    scope + ':wrap',
    wrapDraftSchema,
    undefined,
    'sessionStorage',
    'localStorage',
  );
  return { role, budget, switching, wrap };
}
interface FormProps {
  save: Save;
  busy: boolean;
  saving: boolean;
}
type Drafts = ReturnType<typeof useCrewDrafts>;
export function RoleForm({ save, busy, saving, state }: FormProps & { state: Drafts['role'] }) {
  const [draft, write, clear] = state;
  const name = draft?.name ?? '';
  const field = useRef<HTMLInputElement>(null);
  return (
    <form
      className="grid gap-12 justify-items-start"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft || !name.trim()) {
          field.current?.focus();
          return;
        }
        void save(
          { kind: 'role', id: draft.id, name: name.trim() },
          document.activeElement as HTMLElement,
          (focus) => {
            clear(draft.submissionId);
            if (focus) field.current?.focus();
          },
        );
      }}
    >
      <Field
        ref={field}
        data-crew-focus="role"
        label={w.name}
        pattern={'.*\\S.*'}
        value={name}
        onChange={(e) => {
          write(
            e.target.value
              ? {
                  id: draft?.id ?? crypto.randomUUID(),
                  submissionId: crypto.randomUUID(),
                  name: e.target.value,
                }
              : undefined,
          );
        }}
        maxLength={120}
        required
        readOnly={busy}
      />
      <Button
        data-crew-focus="add-role"
        type="submit"
        variant="secondary"
        loading={saving}
        aria-disabled={busy}
      >
        {w.add}
      </Button>
    </form>
  );
}

export function BudgetPanel({
  budget,
  save,
  busy,
  saving,
  state,
  switching,
}: FormProps & { budget: Budget; state: Drafts['budget']; switching: Drafts['switching'] }) {
  const { currency, lines, approved } = budget;
  const [draft, write, clear] = state;
  const { base, invalid, name = '', planned = '', spent = '' } = draft ?? {};
  const comparison = compareBudgetLine(draft, lines, currency);
  const completed = comparison?.created && !comparison.hasLocalEdits;
  const decision = useRef<HTMLParagraphElement>(null);
  const conflictNotice = useRef<HTMLParagraphElement>(null);
  const resolve = (local: boolean) => {
    if (!draft || !comparison || busy) return;
    const values = local ? comparison.keepEdits : comparison.saved;
    flushSync(() => {
      setRequested(undefined);
      write({
        ...values,
        base: comparison.line,
        id: comparison.line.id,
        submissionId: crypto.randomUUID(),
        invalid: local ? draft.invalid : undefined,
        selection: local ? 'local' : 'saved',
      });
    });
    decision.current?.focus();
  };
  const change = (key: 'name' | 'planned' | 'spent', value: string) => {
    const next = {
      base,
      submittedCreate: draft?.submittedCreate,
      name,
      planned,
      spent,
      id: draft?.id ?? crypto.randomUUID(),
      submissionId: crypto.randomUUID(),
      invalid:
        invalid === key && amountInMinor(value, currency) !== undefined ? undefined : invalid,
      [key]: value,
    };
    setRequested(undefined);
    write(next.name || next.planned || next.spent || next.base ? next : undefined);
  };

  const first = useRef<HTMLInputElement>(null);
  const plan = useRef<HTMLInputElement>(null);
  const actual = useRef<HTMLInputElement>(null);
  const [requestedId, setRequested] = switching;
  const requested = lines.find((line) => line.id === requestedId);
  const keep = useRef<HTMLButtonElement>(null);
  const edit = (line?: Line) => {
    setRequested(undefined);
    write(
      line
        ? {
            base: line,
            ...editValues(line, currency),
            id: line.id,
            submissionId: crypto.randomUUID(),
          }
        : undefined,
    );
    first.current?.focus();
  };
  const choose = (line: Line) => {
    if (completed) {
      flushSync(() => {
        edit(line);
      });
      first.current?.focus();
      return;
    }
    if ((base ?? comparison?.line)?.id === line.id) {
      setRequested(undefined);
      (comparison ? conflictNotice.current : first.current)?.focus();
      return;
    }
    const dirty =
      draft &&
      (name !== base?.name ||
        planned !== decimalAmount(base.planned, currency) ||
        spent !== decimalAmount(base.spent, currency));
    if (dirty) {
      flushSync(() => {
        setRequested(line.id);
      });
      keep.current?.focus();
    } else edit(line);
  };
  const total = (column: 'planned' | 'spent') => lines.reduce((sum, row) => sum + row[column], 0);
  const amount = (minor: number, kind: Parameters<typeof w.amount>[1]) =>
    w.amount(showAmount(minor, currency), kind);
  const left = approved === null ? null : approved - total('spent');
  const label = useId();
  return (
    <section aria-labelledby={label} className="grid grid-cols-1 gap-16">
      <h2 id={label} className="text-title-sm">
        {text.crew.budget}
      </h2>
      <div className="grid grid-cols-1 gap-4 rounded-field bg-canvas p-16">
        <span className="w-fit text-title-sm">{amount(total('spent'), 'spent')}</span>
        <span className="w-fit">{amount(total('planned'), 'planned')}</span>
        <span className="w-fit">
          {approved === null ? w.noApproval : amount(approved, 'approved')}
        </span>
        {left !== null && (
          <span className="w-fit">{amount(Math.abs(left), left < 0 ? 'over' : 'left')}</span>
        )}
      </div>
      {lines.length ? (
        <ul aria-label={text.crew.budget} className="divide-y divide-line">
          {lines.map((line) => (
            <li key={line.id} className="grid justify-items-start gap-4 py-8">
              <span className="w-fit wrap-anywhere">{line.name}</span>
              <span className="text-body-sm">
                {amount(line.planned, 'planned')} · {amount(line.spent, 'spent')}
              </span>
              <Button
                dense
                data-crew-focus={'edit-' + line.id}
                variant="secondary"
                aria-disabled={busy}
                onClick={() => {
                  choose(line);
                }}
                wrapLabel
              >
                {w.edit(line.name)}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-sm text-ink-soft">{w.noLines}</p>
      )}
      {requested && (
        <div className="grid grid-cols-1 justify-items-start gap-8">
          <p role="status">{w.unsaved}</p>
          <div className="grid w-full grid-cols-1 justify-items-start gap-8">
            <Button
              ref={keep}
              data-crew-focus="keep-draft"
              variant="secondary"
              onClick={() => {
                setRequested(undefined);
                first.current?.focus();
              }}
            >
              {w.keepEditing}
            </Button>
            <Button
              variant="quiet"
              wrapLabel
              aria-disabled={busy}
              data-crew-focus={'discard-for-' + requested.id}
              onClick={() => {
                edit(requested);
              }}
            >
              {w.discardFor(requested.name)}
            </Button>
          </div>
        </div>
      )}
      {comparison ? (
        <section
          className="grid grid-cols-1 gap-16"
          aria-label={completed ? w.lineAdded : text.planning.compare}
        >
          <p
            data-crew-focus="line-conflict"
            data-created-line={comparison.created || undefined}
            tabIndex={-1}
            role="alert"
            ref={conflictNotice}
          >
            {comparison.created ? w.lineAdded : w.lineConflict}
          </p>
          {completed ? (
            <>
              <div className="grid min-w-0 gap-4">
                <span className="text-body-sm text-ink-soft">{text.planning.storedValues}</span>
                <span className="wrap-anywhere">{comparison.line.name}</span>
                <span>
                  {amount(comparison.line.planned, 'planned')} ·{' '}
                  {amount(comparison.line.spent, 'spent')}
                </span>
              </div>
              <Button
                variant="secondary"
                data-crew-focus="complete-line"
                aria-disabled={busy}
                onClick={() => {
                  if (!draft) return;
                  flushSync(() => {
                    clear(draft.submissionId);
                    setRequested(undefined);
                  });
                  first.current?.focus();
                }}
              >
                {w.proceed}
              </Button>
            </>
          ) : (
            <>
              {comparison.created && <p>{w.lineConflict}</p>}
              <ComparedFields
                changes={comparison.changes.map(({ key, touched, ...values }) => ({
                  label: key === 'name' ? text.crew.item : w.field(text.crew[key], currency),
                  localLabel: touched ? text.planning.localValue : w.originalValue,
                  ...values,
                }))}
              />
              <div className="flex flex-wrap gap-8">
                <Button
                  data-crew-focus="local-line"
                  variant="secondary"
                  aria-disabled={busy}
                  onClick={() => {
                    resolve(true);
                  }}
                >
                  {text.planning.useEdits}
                </Button>
                <Button
                  data-crew-focus="saved-line"
                  variant="secondary"
                  aria-disabled={busy}
                  onClick={() => {
                    resolve(false);
                  }}
                >
                  {text.planning.useSaved}
                </Button>
              </div>
            </>
          )}
        </section>
      ) : (
        draft?.selection && (
          <p data-crew-focus="line-choice" tabIndex={-1} role="status" ref={decision}>
            {draft.selection === 'saved'
              ? text.planning.selectedSaved
              : invalid
                ? w.unsaved
                : w.selectedEdits}
          </p>
        )
      )}
      <form
        className={completed ? 'hidden' : 'grid grid-cols-1 gap-12'}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || comparison) return;
          if (!draft || !name.trim()) {
            first.current?.focus();
            return;
          }
          const p = amountInMinor(planned, currency),
            s = amountInMinor(spent, currency);
          if (p === undefined || s === undefined) {
            write({ ...draft, invalid: p === undefined ? 'planned' : 'spent' });
            (p === undefined ? plan : actual).current?.focus();
            return;
          }
          setRequested(undefined);
          const values = { id: draft.id, name: name.trim(), planned: p, spent: s };
          // A retry may still lose to the first request. Retain the original payload so
          // its later receipt never treats newer rejected edits as already committed.
          if (!base && !draft.submittedCreate) write({ ...draft, submittedCreate: values });
          void save(
            {
              kind: 'line',
              ...values,
              currency,
              ...(base && { before: base }),
            },
            document.activeElement as HTMLElement,
            (focus) => {
              flushSync(() => {
                clear(draft.submissionId);
              });
              if (focus) first.current?.focus();
            },
          );
        }}
      >
        <Field
          ref={first}
          data-crew-focus="item"
          label={text.crew.item}
          pattern={'.*\\S.*'}
          value={name}
          maxLength={120}
          required
          readOnly={busy || Boolean(comparison)}
          onChange={(e) => {
            change('name', e.target.value);
          }}
        />
        <div className="grid grid-cols-1 gap-12 sm:grid-cols-2">
          <Field
            ref={plan}
            inputMode="decimal"
            data-crew-focus="planned"
            label={w.field(text.crew.planned, currency)}
            value={planned}
            maxLength={24}
            required
            readOnly={busy || Boolean(comparison)}
            error={invalid === 'planned' ? w.invalidMoney(decimalAmount(123, currency)) : undefined}
            onChange={(e) => {
              change('planned', e.target.value);
            }}
          />
          <Field
            ref={actual}
            inputMode="decimal"
            data-crew-focus="spent"
            label={w.field(text.crew.spent, currency)}
            value={spent}
            maxLength={24}
            required
            readOnly={busy || Boolean(comparison)}
            error={invalid === 'spent' ? w.invalidMoney(decimalAmount(123, currency)) : undefined}
            onChange={(e) => {
              change('spent', e.target.value);
            }}
          />
        </div>
        <div className="flex flex-wrap gap-8">
          <Button
            data-crew-focus="save-line"
            type="submit"
            variant="secondary"
            loading={saving}
            aria-disabled={busy || Boolean(comparison)}
          >
            {base || comparison ? w.save : w.addLine}
          </Button>
          {base && (
            <Button
              variant="secondary"
              data-crew-focus="cancel-line"
              onClick={() => {
                edit();
              }}
              aria-disabled={busy}
            >
              {w.cancel}
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
