import { dayOfDate } from '@nucleate/shared';
import {
  addPartnerContactLogSchema,
  hasFormulaPrefix,
  partnerLimits,
  type AddPartnerContactLog,
  type PartnerContactLog,
} from '@nucleate/shared/partners';
import { useEffect, useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { partnerWords } from '../text';
import { Button } from '../ui/button';
import { Field, TextArea } from '../ui/field';
import { oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { Sheet } from '../ui/sheet';
import { scrollFieldErrorIntoView } from './field-error-scroll';

const words = partnerWords.contactLog;
const formWords = partnerWords.form;

/**
 * Displays a partner's logged contacts newest date first and provides a sheet to log each new
 * contact with its date (story 10.5; AC4).
 */
export function PartnerContactLogSection({
  logs,
  today,
  timeZone,
  onLog,
  onLogged,
}: {
  logs: PartnerContactLog[];
  today: string;
  timeZone: string;
  onLog: (entry: AddPartnerContactLog) => Promise<string | null>;
  onLogged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [contactDate, setContactDate] = useState(today);
  const [summary, setSummary] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [tries, setTries] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const wasOpen = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLTextAreaElement>(null);
  const pendingErrorRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setRequestId(crypto.randomUUID());
      setContactDate(today);
      setSummary('');
      setErrors({});
      setTries(0);
      pendingErrorRef.current = null;
      dateRef.current?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open, today]);

  useLayoutEffect(() => {
    const target = pendingErrorRef.current;
    if (!target) return;
    pendingErrorRef.current = null;
    scrollFieldErrorIntoView(target);
  }, [tries]);

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!(key in prev) && !('form' in prev)) return prev;
      return Object.fromEntries(
        Object.entries(prev).filter(([entry]) => entry !== key && entry !== 'form'),
      );
    });
  };

  const close = () => {
    restOfGestureGoesNowhere();
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const focusError = (target: HTMLElement | null) => {
    target?.focus({ preventScroll: true });
    pendingErrorRef.current = target;
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving || savingRef.current) return;
    const next: Record<string, string> = {};
    if (!contactDate.trim()) next.contactDate = words.dateMissing;
    if (!summary.trim()) next.summary = words.summaryMissing;
    else if (hasFormulaPrefix(summary)) next.summary = formWords.formulaNotAllowed;

    if (Object.keys(next).length > 0) {
      setErrors(next);
      setTries((n) => n + 1);
      focusError(next.contactDate ? dateRef.current : summaryRef.current);
      return;
    }

    const parsed = addPartnerContactLogSchema.safeParse({
      requestId,
      contactDate: contactDate.trim(),
      summary,
    });
    if (!parsed.success) {
      setErrors({ contactDate: words.dateWrong });
      setTries((n) => n + 1);
      focusError(dateRef.current);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const error = await onLog(parsed.data);
      if (error === null) {
        close();
        onLogged();
      } else {
        setErrors({ form: error });
        setTries((n) => n + 1);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <section className="grid grid-cols-1 gap-16">
      <div className="flex flex-wrap items-center justify-between gap-12">
        <h2 className="text-title-sm">{words.heading}</h2>
        <Button
          ref={triggerRef}
          variant="secondary"
          dense
          onClick={() => {
            setOpen(true);
          }}
        >
          {words.logButton}
        </Button>
      </div>
      {logs.length === 0 ? (
        <p className="text-body-sm text-ink-soft">{words.empty}</p>
      ) : (
        <ul aria-label={words.listLabel} className="grid grid-cols-1 divide-y divide-line">
          {logs.map((entry) => (
            <li key={entry.id} className="grid grid-cols-1 gap-4 py-12 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline gap-8 text-caption text-ink-soft">
                <time dateTime={entry.contactDate}>{dayOfDate(entry.contactDate, timeZone)}</time>
                {entry.loggedBy && (
                  <>
                    <span aria-hidden>·</span>
                    <span>{words.loggedBy(entry.loggedBy.name)}</span>
                  </>
                )}
              </div>
              <p className="w-fit max-w-full text-body-sm leading-reading text-ink wrap-anywhere whitespace-pre-wrap">
                {entry.summary}
              </p>
            </li>
          ))}
        </ul>
      )}
      <Sheet label={words.sheetTitle} open={open} onClose={close}>
        <form
          noValidate
          onSubmit={(event) => void submit(event)}
          className="flex max-h-sheet flex-col gap-16 short:gap-8"
        >
          <div className="grid shrink-0 grid-cols-1 gap-8 short:gap-4">
            <h2 className="text-title-sm">{words.sheetTitle}</h2>
            <p className="text-body-sm text-ink-soft">{words.sheetHint}</p>
          </div>
          <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-16 overflow-y-auto px-4 py-4 short:gap-12">
            <Field
              ref={dateRef}
              data-sheet-start
              name="contactDate"
              type="date"
              label={words.dateLabel}
              value={contactDate}
              error={errors.contactDate}
              errorNumber={tries}
              onChange={(event) => {
                setContactDate(event.target.value);
                clearError('contactDate');
              }}
            />
            <TextArea
              ref={summaryRef}
              name="contactSummary"
              label={words.summaryLabel}
              hint={words.summaryHint}
              value={summary}
              maxLength={partnerLimits.contactLogSummary}
              error={errors.summary}
              errorNumber={tries}
              onChange={(event) => {
                setSummary(event.target.value);
                clearError('summary');
              }}
            />
          </div>
          {errors.form && (
            <p key={`${errors.form} ${tries}`} role="alert" className="text-body-sm text-red-ink">
              {errors.form}
            </p>
          )}
          <div className="grid shrink-0 grid-cols-1 gap-12 border-t border-line pt-12 short:gap-8">
            <Button type="submit" dense="short" loading={saving} {...oncePerGesture()}>
              {words.saveButton}
            </Button>
            <Button type="button" variant="secondary" dense="short" {...oncePerGesture(close)}>
              {formWords.cancel}
            </Button>
          </div>
        </form>
      </Sheet>
    </section>
  );
}
