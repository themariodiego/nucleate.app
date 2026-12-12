import { dayOfDate } from '@nucleate/shared';
import {
  hasFormulaPrefix,
  partnerChangeSchema,
  partnerLimits,
  type PartnerChange,
  type PartnerDetail,
} from '@nucleate/shared/partners';
import { useEffect, useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { partnerWords } from '../text';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { Sheet } from '../ui/sheet';
import { scrollFieldErrorIntoView } from './field-error-scroll';

const words = partnerWords.nextStep;
const formWords = partnerWords.form;
type Partner = PartnerDetail['partner'];

/**
 * Displays and edits a partner's next step and target date, highlighting overdue steps clearly
 * (story 10.5; AC2).
 */
export function PartnerNextStepCard({
  partner,
  timeZone,
  onSave,
  onSaved,
}: {
  partner: Partner;
  timeZone: string;
  onSave: (change: PartnerChange) => Promise<string | null>;
  onSaved: (cleared: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState('');
  const [date, setDate] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [tries, setTries] = useState(0);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const busyRef = useRef(false);
  const wasOpen = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const stepRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const pendingErrorRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setStep(partner.nextStep);
      setDate(partner.nextStepDate ?? '');
      setErrors({});
      setTries(0);
      pendingErrorRef.current = null;
      stepRef.current?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open, partner.nextStep, partner.nextStepDate]);

  useLayoutEffect(() => {
    const target = pendingErrorRef.current;
    if (!target) return;
    pendingErrorRef.current = null;
    scrollFieldErrorIntoView(target);
  }, [tries]);

  const hasNextStep = Boolean(partner.nextStep && partner.nextStepDate);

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
    if (busyRef.current) return;
    const next: Record<string, string> = {};
    if (!step.trim()) next.step = words.stepMissing;
    else if (hasFormulaPrefix(step)) next.step = formWords.formulaNotAllowed;
    if (!date.trim()) next.date = words.dateMissing;

    if (Object.keys(next).length > 0) {
      setErrors(next);
      setTries((n) => n + 1);
      focusError(next.step ? stepRef.current : dateRef.current);
      return;
    }
    const parsed = partnerChangeSchema.safeParse({ nextStep: step, nextStepDate: date.trim() });
    if (!parsed.success) {
      setErrors({ date: words.dateWrong });
      setTries((n) => n + 1);
      focusError(dateRef.current);
      return;
    }

    busyRef.current = true;
    setSaving(true);
    try {
      const error = await onSave(parsed.data);
      if (error === null) {
        close();
        onSaved(false);
      } else {
        setErrors({ form: error });
        setTries((n) => n + 1);
      }
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setClearing(true);
    try {
      const error = await onSave({ nextStep: '', nextStepDate: null });
      if (error === null) {
        close();
        onSaved(true);
      } else {
        setErrors({ form: error });
        setTries((n) => n + 1);
      }
    } finally {
      busyRef.current = false;
      setClearing(false);
    }
  };

  return (
    <section className="grid grid-cols-1 gap-12 rounded-field bg-canvas p-16">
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
          {hasNextStep ? words.editButton : words.setButton}
        </Button>
      </div>
      {!hasNextStep ? (
        <p className="text-body-sm text-ink-soft">{words.empty}</p>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          <p className="w-fit max-w-full text-body wrap-anywhere">{partner.nextStep}</p>
          {partner.nextStepDate && (
            <p
              className={`w-fit max-w-full text-body-sm ${
                partner.nextStepOverdue ? 'text-red-ink' : 'text-ink-soft'
              }`}
            >
              {partner.nextStepOverdue
                ? words.overdueLine(dayOfDate(partner.nextStepDate, timeZone))
                : words.dueLine(dayOfDate(partner.nextStepDate, timeZone))}
            </p>
          )}
        </div>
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
              ref={stepRef}
              data-sheet-start
              name="nextStep"
              label={words.stepLabel}
              hint={words.stepHint}
              value={step}
              maxLength={partnerLimits.nextStep}
              error={errors.step}
              errorNumber={tries}
              autoComplete="off"
              onChange={(event) => {
                setStep(event.target.value);
                clearError('step');
              }}
            />
            <Field
              ref={dateRef}
              name="nextStepDate"
              type="date"
              label={words.dateLabel}
              value={date}
              error={errors.date}
              errorNumber={tries}
              onChange={(event) => {
                setDate(event.target.value);
                clearError('date');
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
            {hasNextStep && (
              <Button
                type="button"
                variant="quiet"
                dense="short"
                loading={clearing}
                {...oncePerGesture(() => void handleClear())}
              >
                {words.clearButton}
              </Button>
            )}
            <Button type="button" variant="secondary" dense="short" {...oncePerGesture(close)}>
              {formWords.cancel}
            </Button>
          </div>
        </form>
      </Sheet>
    </section>
  );
}
