import { dayOfDate } from '@nucleate/shared';
import {
  decimalAmount,
  displayBudget,
  hasFormulaPrefix,
  parseBudget,
  partnerChangeSchema,
  partnerLimits,
  type PartnerChange,
  type PartnerDetail,
  type PartnerSupportKind,
} from '@nucleate/shared/partners';
import { useEffect, useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { partnerWords } from '../text';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { Field, TextArea } from '../ui/field';
import { oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { Sheet } from '../ui/sheet';
import { scrollFieldErrorIntoView } from './field-error-scroll';

const words = partnerWords.commitment;
const formWords = partnerWords.form;
type Partner = PartnerDetail['partner'];
type SupportChoice = '' | PartnerSupportKind;

/**
 * Displays and edits commitment details (tier, money/in-kind support, promises, renewal date)
 * for a committed partner (story 10.5; AC1).
 */
export function PartnerCommitmentCard({
  partner,
  currency,
  timeZone,
  onSave,
  onSaved,
}: {
  partner: Partner;
  currency: string;
  timeZone: string;
  onSave: (change: PartnerChange) => Promise<string | null>;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [tier, setTier] = useState('');
  const [supportKind, setSupportKind] = useState<SupportChoice>('');
  const [moneyText, setMoneyText] = useState('');
  const [inKind, setInKind] = useState('');
  const [promises, setPromises] = useState('');
  const [renewalDate, setRenewalDate] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [tries, setTries] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const wasOpen = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const tierRef = useRef<HTMLInputElement>(null);
  const moneyRef = useRef<HTMLInputElement>(null);
  const inKindRef = useRef<HTMLTextAreaElement>(null);
  const promisesRef = useRef<HTMLTextAreaElement>(null);
  const renewalRef = useRef<HTMLInputElement>(null);
  const pendingErrorRef = useRef<HTMLElement | null>(null);

  const activeCurrency = partner.supportCurrency ?? currency;

  useEffect(() => {
    if (open && !wasOpen.current) {
      setTier(partner.tier);
      setSupportKind(partner.supportKind ?? '');
      setMoneyText(
        partner.supportAmountMinor !== null
          ? decimalAmount(partner.supportAmountMinor, activeCurrency)
          : '',
      );
      setInKind(partner.supportInKind);
      setPromises(partner.promises);
      setRenewalDate(partner.renewalDate ?? '');
      setErrors({});
      setTries(0);
      pendingErrorRef.current = null;
      const resetScroll = () => {
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
        const dialog = scrollRef.current?.closest('dialog');
        if (dialog) dialog.scrollTop = 0;
      };
      resetScroll();
      tierRef.current?.focus({ preventScroll: true });
      requestAnimationFrame(resetScroll);
    }
    wasOpen.current = open;
  }, [open, partner, activeCurrency]);

  useLayoutEffect(() => {
    const target = pendingErrorRef.current;
    if (!target) return;
    pendingErrorRef.current = null;
    scrollFieldErrorIntoView(target);
  }, [tries]);

  if (partner.stage !== 'committed') return null;

  const hasDetails =
    partner.tier !== '' ||
    partner.supportKind !== null ||
    partner.supportAmountMinor !== null ||
    partner.supportInKind !== '' ||
    partner.promises !== '' ||
    partner.renewalDate !== null;

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!(key in prev) && !('form' in prev)) return prev;
      return Object.fromEntries(
        Object.entries(prev).filter(([entry]) => entry !== key && entry !== 'form'),
      );
    });
  };

  const focusError = (next: Record<string, string>) => {
    const target = next.tier
      ? tierRef.current
      : next.money
        ? moneyRef.current
        : next.inKind
          ? inKindRef.current
          : next.promises
            ? promisesRef.current
            : next.renewalDate
              ? renewalRef.current
              : null;
    target?.focus({ preventScroll: true });
    pendingErrorRef.current = target;
  };

  const close = () => {
    restOfGestureGoesNowhere();
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving || savingRef.current) return;
    const next: Record<string, string> = {};
    if (hasFormulaPrefix(tier)) next.tier = formWords.formulaNotAllowed;
    if (hasFormulaPrefix(inKind)) next.inKind = formWords.formulaNotAllowed;
    if (hasFormulaPrefix(promises)) next.promises = formWords.formulaNotAllowed;

    const needsMoney = supportKind === 'money' || supportKind === 'both';
    const needsInKind = supportKind === 'in_kind' || supportKind === 'both';
    let parsedMinor: number | null = null;
    if (needsMoney) {
      if (!moneyText.trim()) {
        next.money = words.moneyMissing;
      } else {
        const parsed = parseBudget(moneyText, activeCurrency);
        if (parsed === 'precision' || parsed === 0) next.money = words.moneyPrecision;
        else if (parsed === 'maximum') next.money = words.moneyTooLarge;
        else parsedMinor = parsed;
      }
    }
    if (needsInKind && !inKind.trim()) {
      next.inKind = words.inKindMissing;
    }

    const candidate: PartnerChange = {
      tier,
      supportKind: supportKind || null,
      supportAmountMinor: needsMoney ? parsedMinor : null,
      supportCurrency: needsMoney ? activeCurrency : null,
      supportInKind: needsInKind ? inKind : '',
      promises,
      renewalDate: renewalDate.trim() || null,
    };

    if (Object.keys(next).length > 0) {
      setErrors(next);
      setTries((n) => n + 1);
      focusError(next);
      return;
    }
    const parsed = partnerChangeSchema.safeParse(candidate);
    if (!parsed.success) {
      const formNext: Record<string, string> = {};
      if (parsed.error.issues.some((issue) => issue.path[0] === 'renewalDate')) {
        formNext.renewalDate = words.renewalWrong;
      } else {
        formNext.form = formWords.checkFields;
      }
      setErrors(formNext);
      setTries((n) => n + 1);
      focusError(formNext);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const error = await onSave(parsed.data);
      if (error === null) {
        close();
        onSaved();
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
          {hasDetails ? words.editButton : words.recordButton}
        </Button>
      </div>
      {!hasDetails ? (
        <p className="text-body-sm text-ink-soft">{words.empty}</p>
      ) : (
        <div className="grid grid-cols-1 gap-8">
          {partner.tier && (
            <p className="w-fit max-w-full text-body wrap-anywhere">
              {words.tierLine(partner.tier)}
            </p>
          )}
          {partner.supportAmountMinor !== null && (
            <p className="w-fit max-w-full text-body-sm text-ink wrap-anywhere">
              {displayBudget(partner.supportAmountMinor, partner.supportCurrency ?? currency)}
            </p>
          )}
          {partner.supportInKind && (
            <div className="grid grid-cols-1 gap-4">
              <h3 className="text-body-sm text-ink">{words.inKindHeading}</h3>
              <p className="w-fit max-w-full text-body-sm leading-reading text-ink-soft wrap-anywhere whitespace-pre-wrap">
                {partner.supportInKind}
              </p>
            </div>
          )}
          {partner.promises && (
            <div className="grid grid-cols-1 gap-4">
              <h3 className="text-body-sm text-ink">{words.promisesHeading}</h3>
              <p className="w-fit max-w-full text-body-sm leading-reading text-ink-soft wrap-anywhere whitespace-pre-wrap">
                {partner.promises}
              </p>
            </div>
          )}
          {partner.renewalDate && (
            <p className="w-fit max-w-full text-body-sm text-ink-soft">
              {words.renewalLine(dayOfDate(partner.renewalDate, timeZone))}
            </p>
          )}
          {partner.renewalSoon && (
            <p className="w-fit max-w-full text-body-sm text-red-ink">{words.renewalSoonNotice}</p>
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
          <div
            ref={scrollRef}
            className="-mx-4 flex min-h-0 flex-1 flex-col gap-16 overflow-y-auto bg-surface px-4 py-4 short:gap-12"
          >
            <Field
              ref={tierRef}
              data-sheet-start
              name="tier"
              label={words.tierLabel}
              hint={words.tierHint}
              value={tier}
              maxLength={partnerLimits.tier}
              error={errors.tier}
              errorNumber={tries}
              autoComplete="off"
              onChange={(event) => {
                setTier(event.target.value);
                clearError('tier');
              }}
            />
            <Choice
              name="supportKind"
              label={words.supportTypeLabel}
              value={supportKind}
              options={words.supportKinds}
              onChange={(value) => {
                setSupportKind(value);
                clearError('money');
                clearError('inKind');
              }}
            />
            {(supportKind === 'money' || supportKind === 'both') && (
              <Field
                ref={moneyRef}
                name="supportAmount"
                inputMode="decimal"
                label={words.moneyLabel(activeCurrency)}
                hint={words.moneyHint}
                value={moneyText}
                error={errors.money}
                errorNumber={tries}
                autoComplete="off"
                onChange={(event) => {
                  setMoneyText(event.target.value);
                  clearError('money');
                }}
              />
            )}
            {(supportKind === 'in_kind' || supportKind === 'both') && (
              <TextArea
                ref={inKindRef}
                name="supportInKind"
                label={words.inKindLabel}
                hint={words.inKindHint}
                value={inKind}
                maxLength={partnerLimits.supportInKind}
                error={errors.inKind}
                errorNumber={tries}
                onChange={(event) => {
                  setInKind(event.target.value);
                  clearError('inKind');
                }}
              />
            )}
            <TextArea
              ref={promisesRef}
              name="promises"
              label={words.promisesLabel}
              hint={words.promisesHint}
              value={promises}
              maxLength={partnerLimits.promises}
              error={errors.promises}
              errorNumber={tries}
              onChange={(event) => {
                setPromises(event.target.value);
                clearError('promises');
              }}
            />
            <Field
              ref={renewalRef}
              name="renewalDate"
              type="date"
              label={words.renewalLabel}
              value={renewalDate}
              error={errors.renewalDate}
              errorNumber={tries}
              onChange={(event) => {
                setRenewalDate(event.target.value);
                clearError('renewalDate');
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
