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
  onPlan: (asked: { partnerId: string; date: string; agenda: string }) => Promise<boolean>;
}) {
  const [partnerId, setPartnerId] = useState(list.partners[0]?.id ?? '');
  const [date, setDate] = useState(() => dateIn(new Date(), list.timeZone));
  const [agenda, setAgenda] = useState('');
  const [error, setError] = useState<{ field: 'partner' | 'date'; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setPartnerId(list.partners[0]?.id ?? '');
    setDate(dateIn(new Date(), list.timeZone));
    setAgenda('');
    setError(null);
    cancelRef.current?.focus();
  }, [open, list.partners, list.timeZone]);

  const partnerOptions = Object.fromEntries(list.partners.map((p) => [p.id, p.name]));

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (!partnerId) {
      setError({ field: 'partner', message: words.partnerMissing });
      return;
    }
    if (!date) {
      setError({ field: 'date', message: words.dateMissing });
      return;
    }
    setError(null);
    setSaving(true);
    const ok = await onPlan({ partnerId, date, agenda: agenda.trim() });
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Sheet label={words.planTitle} open={open} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} className="grid grid-cols-1 gap-16">
        <h2 className="text-title-sm">{words.planTitle}</h2>
        <Choice
          label={words.partnerLabel}
          name="partner"
          value={partnerId}
          options={partnerOptions}
          onChange={setPartnerId}
        />
        <Field
          label={words.dateLabel}
          type="date"
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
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
