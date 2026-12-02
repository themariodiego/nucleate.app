import {
  amountInMinor,
  decimalAmount,
  showAmount,
  type Crew,
  type CrewChange,
} from '@nucleate/shared';
import { useId, useRef, useState } from 'react';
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
export function RoleForm({ save, busy }: { save: Save; busy: boolean }) {
  const [name, setName] = useState('');
  const key = useRef(crypto.randomUUID());
  const field = useRef<HTMLInputElement>(null);
  return (
    <form
      className="grid gap-12 justify-items-start"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) {
          field.current?.focus();
          return;
        }
        void save(
          { kind: 'role', id: key.current, name: name.trim() },
          document.activeElement as HTMLElement,
          (focus) => {
            setName('');
            key.current = crypto.randomUUID();
            if (focus) field.current?.focus();
          },
        );
      }}
    >
      <Field
        ref={field}
        label={w.name}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          key.current = crypto.randomUUID();
        }}
        maxLength={120}
        required
        readOnly={busy}
      />
      <Button type="submit" variant="secondary" aria-disabled={busy}>
        {w.add}
      </Button>
    </form>
  );
}

export function BudgetPanel({ budget, save, busy }: { budget: Budget; save: Save; busy: boolean }) {
  const { currency, lines, approved } = budget;
  const [base, setBase] = useState<Line>();
  const [name, setName] = useState('');
  const [planned, setPlanned] = useState('');
  const [spent, setSpent] = useState('');
  const [invalid, setInvalid] = useState('');
  const first = useRef<HTMLInputElement>(null);
  const plan = useRef<HTMLInputElement>(null);
  const actual = useRef<HTMLInputElement>(null);
  const key = useRef(crypto.randomUUID());
  const edit = (line?: Line, focus = true) => {
    setBase(line);
    setName(line?.name ?? '');
    setPlanned(line ? decimalAmount(line.planned, currency) : '');
    setSpent(line ? decimalAmount(line.spent, currency) : '');
    setInvalid('');
    key.current = crypto.randomUUID();
    if (focus) first.current?.focus();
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
          if (!name.trim()) {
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
              id: base?.id ?? key.current,
              name: name.trim(),
              planned: p,
              spent: s,
              currency,
              ...(base && { before: base }),
            },
            document.activeElement as HTMLElement,
            (focus) => {
              edit(undefined, focus);
            },
          );
        }}
      >
        <Field
          ref={first}
          label={w.item}
          value={name}
          maxLength={120}
          required
          readOnly={busy}
          onChange={(e) => {
            setName(e.target.value);
            key.current = crypto.randomUUID();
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
              setPlanned(e.target.value);
              setInvalid('');
              key.current = crypto.randomUUID();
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
              setSpent(e.target.value);
              setInvalid('');
              key.current = crypto.randomUUID();
            }}
          />
        </div>
        <div className="flex flex-wrap gap-8">
          <Button type="submit" variant="secondary" aria-disabled={busy}>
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
