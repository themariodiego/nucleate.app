import {
  amountInMinor,
  roleDraftSchema,
  budgetDraftSchema,
  decimalAmount,
  showAmount,
  type Crew,
  type CrewChange,
} from '@nucleate/shared';
import { useId, useRef, useState } from 'react';
import { useStoredDraft } from '../use-comment-draft';
import { text } from '../text';
import { Button } from '../ui/button';
import { Field } from '../ui/field';

const w = text.crew;
type Budget = NonNullable<Crew['budget']>;
type Line = Budget['lines'][number];
type WithoutMember<C> = C extends { expectedMember: string } ? Omit<C, 'expectedMember'> : never;
export type Action = WithoutMember<CrewChange>;
export type Save = (
  change: Action,
  control: HTMLElement | null,
  success?: (focus: boolean) => void,
) => Promise<void>;
interface FormProps {
  save: Save;
  busy: boolean;
  saving: boolean;
  scope: string;
}
export function RoleForm({ save, busy, saving, scope }: FormProps) {
  const [draft, write, clear] = useStoredDraft(scope + ':role', roleDraftSchema);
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
      <Button type="submit" variant="secondary" loading={saving} aria-disabled={busy}>
        {w.add}
      </Button>
    </form>
  );
}

export function BudgetPanel({ budget, save, busy, saving, scope }: FormProps & { budget: Budget }) {
  const { currency, lines, approved } = budget;
  const [draft, write, clear] = useStoredDraft(scope + ':budget:' + currency, budgetDraftSchema);
  const { base, name = '', planned = '', spent = '' } = draft ?? {};
  const change = (key: 'name' | 'planned' | 'spent', value: string) => {
    const next = {
      base,
      name,
      planned,
      spent,
      id: draft?.id ?? crypto.randomUUID(),
      submissionId: crypto.randomUUID(),
      [key]: value,
    };
    write(next.name || next.planned || next.spent || next.base ? next : undefined);
    setInvalid('');
  };
  const [invalid, setInvalid] = useState('');
  const first = useRef<HTMLInputElement>(null);
  const plan = useRef<HTMLInputElement>(null);
  const actual = useRef<HTMLInputElement>(null);
  const edit = (line?: Line) => {
    write(
      line
        ? {
            base: line,
            name: line.name,
            planned: decimalAmount(line.planned, currency),
            spent: decimalAmount(line.spent, currency),
            id: line.id,
            submissionId: crypto.randomUUID(),
          }
        : undefined,
    );
    setInvalid('');
    first.current?.focus();
  };
  const total = (column: 'planned' | 'spent') => lines.reduce((sum, row) => sum + row[column], 0);
  const amount = (minor: number, kind: Parameters<typeof w.amount>[1]) =>
    w.amount(showAmount(minor, currency), kind);
  const left = approved === null ? null : approved - total('spent');
  const label = useId();
  return (
    <section aria-labelledby={label} className="grid grid-cols-1 gap-16">
      <h2 id={label} className="text-title-sm">
        {w.budget}
      </h2>
      <div className="grid grid-cols-1 gap-4 rounded-field bg-canvas p-16">
        <strong className="w-fit text-title-sm">{amount(total('spent'), 'spent')}</strong>
        <span className="w-fit">{amount(total('planned'), 'planned')}</span>
        <span className="w-fit">
          {approved === null ? w.noApproval : amount(approved, 'approved')}
        </span>
        {left !== null && (
          <span className="w-fit">{amount(Math.abs(left), left < 0 ? 'over' : 'left')}</span>
        )}
      </div>
      {lines.length ? (
        <ul aria-label={w.budget} className="divide-y divide-line">
          {lines.map((line) => (
            <li key={line.id} className="grid justify-items-start gap-4 py-8">
              <strong className="w-fit wrap-anywhere">{line.name}</strong>
              <span className="text-body-sm">
                {amount(line.planned, 'planned')} · {amount(line.spent, 'spent')}
              </span>
              <Button
                dense
                variant="secondary"
                aria-disabled={busy}
                onClick={() => {
                  edit(line);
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
      <form
        className="grid grid-cols-1 gap-12"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft || !name.trim()) {
            first.current?.focus();
            return;
          }
          const p = amountInMinor(planned, currency),
            s = amountInMinor(spent, currency);
          if (p === undefined || s === undefined) {
            setInvalid(p === undefined ? 'planned' : 'spent');
            (p === undefined ? plan : actual).current?.focus();
            return;
          }
          setInvalid('');
          void save(
            {
              kind: 'line',
              id: draft.id,
              name: name.trim(),
              planned: p,
              spent: s,
              currency,
              ...(base && { before: base }),
            },
            document.activeElement as HTMLElement,
            (focus) => {
              clear(draft.submissionId);
              if (focus) first.current?.focus();
            },
          );
        }}
      >
        <Field
          ref={first}
          label={w.item}
          pattern={'.*\\S.*'}
          value={name}
          maxLength={120}
          required
          readOnly={busy}
          onChange={(e) => {
            change('name', e.target.value);
          }}
        />
        <div className="grid grid-cols-1 gap-12 sm:grid-cols-2">
          <Field
            ref={plan}
            inputMode="decimal"
            label={w.field(w.planned, currency)}
            value={planned}
            maxLength={24}
            required
            readOnly={busy}
            error={invalid === 'planned' ? w.invalidMoney : undefined}
            onChange={(e) => {
              change('planned', e.target.value);
            }}
          />
          <Field
            ref={actual}
            inputMode="decimal"
            label={w.field(w.spent, currency)}
            value={spent}
            maxLength={24}
            required
            readOnly={busy}
            error={invalid === 'spent' ? w.invalidMoney : undefined}
            onChange={(e) => {
              change('spent', e.target.value);
            }}
          />
        </div>
        <div className="flex flex-wrap gap-8">
          <Button type="submit" variant="secondary" loading={saving} aria-disabled={busy}>
            {base ? w.save : w.addLine}
          </Button>
          {base && (
            <Button
              variant="secondary"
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
