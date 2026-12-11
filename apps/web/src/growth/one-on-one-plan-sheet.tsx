import { dateIn } from '@nucleate/shared';
import { oneOnOneLimits, type OneOnOneList } from '@nucleate/shared/one-on-ones';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { oneOnOneWords as words } from '../text';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { Field, TextArea } from '../ui/field';
import { Sheet } from '../ui/sheet';

export function OneOnOnePlanSheet({
  open,
  list,
  onClose,
  onPlan,
}: {
  open: boolean;
  list: OneOnOneList;
  onClose: () => void;
  onPlan: (asked: {
    id: string;
    partnerId: string;
    date: string;
    agenda: string;
  }) => Promise<boolean>;
}) {
  const [draftId, setDraftId] = useState(() => crypto.randomUUID());
  const [partnerId, setPartnerId] = useState(list.partners[0]?.id ?? '');
  const [date, setDate] = useState(() => dateIn(new Date(), list.timeZone));
  const [agenda, setAgenda] = useState('');
  const [error, setError] = useState<{ field: 'partner' | 'date'; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const wasOpen = useRef(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setDraftId(crypto.randomUUID());
      setPartnerId(list.partners[0]?.id ?? '');
      setDate(dateIn(new Date(), list.timeZone));
      setAgenda('');
      setError(null);
      cancelRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open, list.partners, list.timeZone]);

  const partnerOptions = Object.fromEntries(list.partners.map((p) => [p.id, p.name]));

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving || savingRef.current) return;
    if (!partnerId) {
      setError({ field: 'partner', message: words.partnerMissing });
      return;
    }
    if (!date) {
      setError({ field: 'date', message: words.dateMissing });
      return;
    }
    setError(null);
    savingRef.current = true;
    setSaving(true);
    try {
      const ok = await onPlan({ id: draftId, partnerId, date, agenda: agenda.trim() });
      if (ok) onClose();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Sheet label={words.planTitle} open={open} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} className="grid grid-cols-1 gap-16">
        <h2 className="text-title-sm">{words.planTitle}</h2>
        <div className="grid grid-cols-1 gap-8">
          <Choice
            label={words.partnerLabel}
            name="partner"
            value={partnerId}
            options={partnerOptions}
            onChange={(value) => {
              setPartnerId(value);
              if (error?.field === 'partner') setError(null);
            }}
          />
          {error?.field === 'partner' && (
            <p role="alert" className="text-body-sm text-red-ink">
              {error.message}
            </p>
          )}
        </div>
        <Field
          label={words.dateLabel}
          type="date"
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
            if (error?.field === 'date') setError(null);
          }}
          error={error?.field === 'date' ? error.message : undefined}
        />
        <TextArea
          label={words.agendaLabel}
          hint={words.agendaHint}
          value={agenda}
          maxLength={oneOnOneLimits.agenda}
          onChange={(event) => {
            setAgenda(event.target.value);
          }}
        />
        <div className="grid grid-cols-1 gap-12">
          <Button type="submit" loading={saving}>
            {words.planSubmit}
          </Button>
          <Button
            ref={cancelRef}
            data-sheet-start
            type="button"
            variant="secondary"
            onClick={onClose}
          >
            {words.cancel}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
