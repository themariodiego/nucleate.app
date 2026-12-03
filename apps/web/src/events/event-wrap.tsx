import { useRef } from 'react';
import type { Crew } from '@nucleate/shared/crew';
import { text } from '../text';
import { Button } from '../ui/button';
import { Field, TextArea } from '../ui/field';
import type { Action, Save, useCrewDrafts } from './crew-forms';

const w = text.crew;
interface Props {
  crew: Crew;
  save: Save;
  busy: boolean;
  saving: Action | undefined;
  draft: ReturnType<typeof useCrewDrafts>['wrap'];
}
export function EventProgress({ crew, save, busy, saving, draft: [draft, write, clear] }: Props) {
  const { checkIn, wrapCount, wrapUp } = crew;
  const published = useRef<HTMLHeadingElement>(null);
  const section = 'grid grid-cols-1 gap-12 border-t border-line pt-16';
  if (checkIn)
    return (
      <section className={section} aria-label={w.checkIn}>
        <h2 className="w-fit text-title-sm">{w.checkIn}</h2>
        <p
          className="w-fit text-body-sm text-ink-soft"
          role="status"
          tabIndex={-1}
          data-crew-focus="check-in-status"
        >
          {saving?.kind === 'attendance' ? w.savingCheckIn : w.checked(crew.checkInCount ?? 0)}
        </p>
        {checkIn.length ? (
          <ul aria-label={w.attendees} className="divide-y divide-line">
            {checkIn.map((person) => (
              <li key={person.id}>
                <label className="flex min-h-control items-center gap-12 py-8 wrap-anywhere">
                  <input
                    type="checkbox"
                    className="size-20 shrink-0 accent-ink"
                    checked={
                      saving?.kind === 'attendance' && saving.attendee === person.id
                        ? saving.present
                        : person.present
                    }
                    data-crew-focus={'attendee-' + person.id}
                    aria-disabled={busy}
                    onChange={(e) => {
                      if (!busy)
                        void save(
                          { kind: 'attendance', attendee: person.id, present: e.target.checked },
                          e.currentTarget,
                        );
                    }}
                  />
                  <span className="w-fit">{person.name || text.events.unnamed}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p>{w.noAttendees}</p>
        )}
      </section>
    );
  if (wrapUp)
    return (
      <section className={section} aria-label={w.wrapUp}>
        <h2
          ref={published}
          className="w-fit text-title-sm"
          tabIndex={-1}
          data-crew-focus="publish-wrap"
        >
          {w.wrapUp}
        </h2>
        <p className="w-fit">{w.came(wrapUp.attended)}</p>
        {(['worked', 'change'] as const).map((key) => (
          <div key={key} className="grid gap-4">
            <h3 className="text-title-sm">{key === 'worked' ? w.worked : w.improve}</h3>
            <p className="w-fit max-w-full whitespace-pre-wrap wrap-anywhere">{wrapUp[key]}</p>
          </div>
        ))}
        {crew.budget &&
          draft &&
          (Number(draft.attended) !== wrapUp.attended ||
            draft.worked.trim() !== wrapUp.worked ||
            draft.change.trim() !== wrapUp.change) && (
            <details data-wrap-draft className="grid gap-8">
              <summary
                data-crew-focus="wrap-draft"
                className="min-h-control cursor-pointer content-center"
              >
                {w.unpublished}
              </summary>
              <p>
                {w.count}: {draft.attended}
              </p>
              <p className="whitespace-pre-wrap wrap-anywhere">
                {w.worked}: {draft.worked}
              </p>
              <p className="whitespace-pre-wrap wrap-anywhere">
                {w.improve}: {draft.change}
              </p>
              <Button
                variant="quiet"
                data-crew-focus="wrap-discard"
                onClick={() => {
                  published.current?.focus();
                  clear(draft.submissionId);
                }}
              >
                {w.discardWrap}
              </Button>
            </details>
          )}
      </section>
    );
  if (wrapCount === null) return null;
  const fields = draft ?? { attended: String(wrapCount), worked: '', change: '' };
  const edit = (key: 'attended' | 'worked' | 'change', value: string) => {
    write({ ...fields, [key]: value, submissionId: crypto.randomUUID() });
  };
  return (
    <section className={section} aria-label={w.wrapUp}>
      <h2 className="w-fit text-title-sm">{w.wrapUp}</h2>
      <form
        className="grid w-full max-w-form grid-cols-1 gap-16"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !draft) return;
          for (const control of e.currentTarget.querySelectorAll('textarea')) {
            control.setCustomValidity(control.value.trim() ? '' : w.requiredWrap);
            if (!control.reportValidity()) return;
          }
          void save(
            {
              kind: 'wrap',
              attended: Number(draft.attended),
              worked: draft.worked.trim(),
              change: draft.change.trim(),
            },
            document.activeElement as HTMLElement,
            () => clear(draft.submissionId),
          );
        }}
      >
        <Field
          data-crew-focus="wrap-attended"
          label={w.count}
          hint={w.countHint(wrapCount)}
          steady="always"
          inputMode="numeric"
          pattern="[0-9]{1,6}"
          maxLength={24}
          error={/^[0-9]{1,6}$/.test(fields.attended) ? undefined : w.invalidCount}
          onInvalid={(e) => {
            e.preventDefault();
            e.currentTarget.focus();
          }}
          required
          readOnly={busy}
          value={fields.attended}
          onChange={(e) => {
            edit('attended', e.target.value);
          }}
        />
        {(['worked', 'change'] as const).map((key) => (
          <TextArea
            key={key}
            data-crew-focus={'wrap-' + key}
            label={key === 'worked' ? w.worked : w.improve}
            required
            maxLength={600}
            readOnly={busy}
            value={fields[key]}
            onChange={(e) => {
              e.target.setCustomValidity('');
              edit(key, e.target.value);
            }}
          />
        ))}
        <div>
          <Button
            type="submit"
            data-crew-focus="publish-wrap"
            loading={saving?.kind === 'wrap'}
            aria-disabled={busy}
          >
            {w.publishWrap}
          </Button>
        </div>
      </form>
    </section>
  );
}
