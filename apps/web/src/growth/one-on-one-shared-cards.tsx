import { dayOfDate } from '@nucleate/shared';
import { oneOnOneLimits, type OneOnOneDetail } from '@nucleate/shared/one-on-ones';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { photoAt } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { oneOnOneWords as words } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field, TextArea } from '../ui/field';
import { useLeaveGuard } from '../ui/leave-guard';
import { inSentence } from '../ui/title-link';
import { useVerifiedTickets } from '../ui/verified-panel';

const titleType = 'text-title sm:text-title-lg wrap-anywhere';

export function BackToOneOnOnes() {
  const { chapter } = useMe();
  return (
    <Link
      to="/$chapter/growth/one-on-ones"
      params={{ chapter: chapter.slug }}
      state={{ pressed: true }}
      className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
    >
      {words.backToList}
    </Link>
  );
}

export function OneOnOneSharedCards({
  loaded,
  onSavePlan,
  onSaveNotes,
}: {
  loaded: OneOnOneDetail;
  onSavePlan: (date: string, agenda: string) => Promise<boolean>;
  onSaveNotes: (notes: string) => Promise<boolean>;
}) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const { oneOnOne } = loaded;
  const partner = oneOnOne.lead.id === member.id ? oneOnOne.member : oneOnOne.lead;
  const day = dayOfDate(oneOnOne.date, loaded.timeZone);

  const [date, setDate] = useState(oneOnOne.date);
  const [agenda, setAgenda] = useState(oneOnOne.agenda);
  const [notes, setNotes] = useState(oneOnOne.notes);
  const [planDirty, setPlanDirty] = useState(false);
  const [notesDirty, setNotesDirty] = useState(false);
  const [dateError, setDateError] = useState<string | undefined>();
  const [dateTries, setDateTries] = useState(0);
  const [savingPlan, setSavingPlan] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const dateRef = useRef<HTMLInputElement>(null);
  const savingPlanRef = useRef(false);
  const savingNotesRef = useRef(false);
  const planEditRef = useRef(0);
  const notesEditRef = useRef(0);
  const ticket = useVerifiedTickets();
  const leaveGuard = useLeaveGuard(() => Boolean(ticket()) && (planDirty || notesDirty));

  useEffect(() => {
    if (!planDirty) {
      setDate(oneOnOne.date);
      setAgenda(oneOnOne.agenda);
      setDateError(undefined);
    }
  }, [oneOnOne.date, oneOnOne.agenda, planDirty]);

  useEffect(() => {
    if (!notesDirty) setNotes(oneOnOne.notes);
  }, [oneOnOne.notes, notesDirty]);

  const submitPlan = async (event: SubmitEvent) => {
    event.preventDefault();
    if (savingPlan || savingPlanRef.current) return;
    if (!date) {
      setDateTries((n) => n + 1);
      setDateError(words.dateMissing);
      dateRef.current?.focus();
      dateRef.current?.scrollIntoView({ block: 'nearest' });
      return;
    }
    setDateError(undefined);
    const revision = planEditRef.current;
    savingPlanRef.current = true;
    setSavingPlan(true);
    try {
      const ok = await onSavePlan(date, agenda.trim());
      if (ok && planEditRef.current === revision) setPlanDirty(false);
    } finally {
      savingPlanRef.current = false;
      setSavingPlan(false);
    }
  };

  const submitNotes = async (event: SubmitEvent) => {
    event.preventDefault();
    if (savingNotes || savingNotesRef.current) return;
    const revision = notesEditRef.current;
    savingNotesRef.current = true;
    setSavingNotes(true);
    try {
      const ok = await onSaveNotes(notes.trim());
      if (ok && notesEditRef.current === revision) setNotesDirty(false);
    } finally {
      savingNotesRef.current = false;
      setSavingNotes(false);
    }
  };

  return (
    <>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-12">
          <BackToOneOnOnes />
          <div className="flex items-center gap-12">
            <Avatar
              size="small"
              name={partner.name}
              src={photoAt(chapter.slug, partner.photo)}
              alt=""
            />
            <h1 {...heading} className={titleType}>
              {words.withPerson(partner.name)}
            </h1>
          </div>
          <p className="w-fit max-w-full text-body-sm text-ink-soft">
            {day} · {words.privateNotice(partner.name)}
          </p>
        </div>
        <form
          noValidate
          onSubmit={(event) => void submitPlan(event)}
          className="grid grid-cols-1 gap-16"
        >
          <Field
            ref={dateRef}
            label={words.dateLabel}
            type="date"
            value={date}
            error={dateError}
            errorNumber={dateTries}
            onChange={(event) => {
              planEditRef.current += 1;
              setDate(event.target.value);
              setPlanDirty(true);
              if (dateError) setDateError(undefined);
            }}
          />
          <TextArea
            label={words.agendaLabel}
            hint={words.agendaHint}
            value={agenda}
            maxLength={oneOnOneLimits.agenda}
            onChange={(event) => {
              planEditRef.current += 1;
              setAgenda(event.target.value);
              setPlanDirty(true);
            }}
          />
          <div className="grid justify-items-start">
            <Button type="submit" loading={savingPlan}>
              {words.savePlan}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h2 className="text-title-sm">{words.notesLabel}</h2>
          <p className="text-body-sm text-ink-soft">{words.notesHint(partner.name)}</p>
        </div>
        <form onSubmit={(event) => void submitNotes(event)} className="grid grid-cols-1 gap-16">
          <TextArea
            label={words.notesLabel}
            value={notes}
            maxLength={oneOnOneLimits.notes}
            onChange={(event) => {
              notesEditRef.current += 1;
              setNotes(event.target.value);
              setNotesDirty(true);
            }}
          />
          <div className="grid justify-items-start">
            <Button type="submit" variant="secondary" loading={savingNotes}>
              {words.saveNotes}
            </Button>
          </div>
        </form>
      </Card>
      {leaveGuard}
    </>
  );
}
