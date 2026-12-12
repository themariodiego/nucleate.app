import {
  addPartnerContactSchema,
  hasFormulaPrefix,
  optionalBusinessEmailSchema,
  partnerLimits,
  type AddPartnerContact,
} from '@nucleate/shared/partners';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { partnerWords } from '../text';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { Sheet } from '../ui/sheet';

const words = partnerWords.form;
const detailWords = partnerWords.detail;

/**
 * Sheet to add a business contact to an existing partner organisation. Requires recording where
 * their details came from (`source`, AC4).
 */
export function PartnerContactSheet({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (contact: AddPartnerContact) => Promise<boolean>;
}) {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [email, setEmail] = useState('');
  const [source, setSource] = useState('');
  const [lastContactedAt, setLastContactedAt] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [tries, setTries] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const wasOpen = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const roleRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const sourceRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setRequestId(crypto.randomUUID());
      setName('');
      setRole('');
      setEmail('');
      setSource('');
      setLastContactedAt('');
      setErrors({});
      setTries(0);
      const resetScroll = () => {
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
        const dialog = scrollRef.current?.closest('dialog');
        if (dialog) dialog.scrollTop = 0;
      };
      resetScroll();
      nameRef.current?.focus({ preventScroll: true });
      requestAnimationFrame(resetScroll);
    }
    wasOpen.current = open;
  }, [open]);

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!(key in prev) && !('form' in prev)) return prev;
      return Object.fromEntries(
        Object.entries(prev).filter(([entry]) => entry !== key && entry !== 'form'),
      );
    });
  };

  const focusError = (next: Record<string, string>) => {
    const target = next.name
      ? nameRef.current
      : next.role
        ? roleRef.current
        : next.email
          ? emailRef.current
          : next.source
            ? sourceRef.current
            : next.lastContactedAt
              ? dateRef.current
              : null;
    target?.focus();
    target?.scrollIntoView({ block: 'nearest' });
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving || savingRef.current) return;
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = words.contactNameMissing;
    else if (hasFormulaPrefix(name)) next.name = words.formulaNotAllowed;
    if (hasFormulaPrefix(role)) next.role = words.formulaNotAllowed;
    if (email.trim()) {
      if (hasFormulaPrefix(email)) next.email = words.formulaNotAllowed;
      else if (!optionalBusinessEmailSchema.safeParse(email).success) {
        next.email = words.contactEmailWrong;
      }
    }
    if (!source.trim()) next.source = words.contactSourceMissing;
    else if (hasFormulaPrefix(source)) next.source = words.formulaNotAllowed;
    if (Object.keys(next).length > 0) {
      setTries((n) => n + 1);
      setErrors(next);
      focusError(next);
      return;
    }
    const parsed = addPartnerContactSchema.safeParse({
      requestId,
      name,
      role,
      email,
      source,
      lastContactedAt: lastContactedAt || null,
    });
    if (!parsed.success) {
      const head = parsed.error.issues[0]?.path[0];
      const fallback: Record<string, string> = {};
      if (head === 'name') fallback.name = words.contactNameMissing;
      else if (head === 'role') fallback.role = words.checkFields;
      else if (head === 'email') fallback.email = words.contactEmailWrong;
      else if (head === 'source') fallback.source = words.contactSourceMissing;
      else if (head === 'lastContactedAt') fallback.lastContactedAt = words.lastContactedAtWrong;
      else fallback.form = words.checkFields;
      setTries((n) => n + 1);
      setErrors(fallback);
      focusError(fallback);
      return;
    }
    restOfGestureGoesNowhere();
    setErrors({});
    savingRef.current = true;
    setSaving(true);
    try {
      const ok = await onAdd(parsed.data);
      if (ok) onClose();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Sheet
      label={detailWords.addContactTitle}
      open={open}
      onClose={() => {
        restOfGestureGoesNowhere();
        onClose();
      }}
    >
      <form
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex max-h-sheet flex-col gap-16"
      >
        <div className="grid shrink-0 grid-cols-1 gap-8">
          <h2 className="text-title-sm">{detailWords.addContactTitle}</h2>
          <p className="text-body-sm text-ink-soft">{words.contactsHint}</p>
        </div>
        <div
          ref={scrollRef}
          className="-mx-4 flex min-h-0 flex-1 flex-col gap-16 overflow-y-auto px-4 py-4"
        >
          <Field
            ref={nameRef}
            data-sheet-start
            name="contactName"
            label={words.contactName}
            value={name}
            maxLength={partnerLimits.contactName}
            error={errors.name}
            errorNumber={tries}
            autoComplete="off"
            onChange={(event) => {
              setName(event.target.value);
              clearError('name');
            }}
          />
          <Field
            ref={roleRef}
            name="contactRole"
            label={words.contactRole}
            value={role}
            maxLength={partnerLimits.contactRole}
            error={errors.role}
            errorNumber={tries}
            autoComplete="off"
            onChange={(event) => {
              setRole(event.target.value);
              clearError('role');
            }}
          />
          <Field
            ref={emailRef}
            name="contactEmail"
            type="email"
            label={words.contactEmail}
            value={email}
            maxLength={partnerLimits.contactEmail}
            error={errors.email}
            errorNumber={tries}
            autoComplete="off"
            onChange={(event) => {
              setEmail(event.target.value);
              clearError('email');
            }}
          />
          <Field
            ref={sourceRef}
            name="contactSource"
            label={words.contactSource}
            hint={words.contactSourceHint}
            value={source}
            maxLength={partnerLimits.contactSource}
            error={errors.source}
            errorNumber={tries}
            autoComplete="off"
            onChange={(event) => {
              setSource(event.target.value);
              clearError('source');
            }}
          />
          <Field
            ref={dateRef}
            name="lastContactedAt"
            type="date"
            label={words.lastContactedAt}
            value={lastContactedAt}
            error={errors.lastContactedAt}
            errorNumber={tries}
            onChange={(event) => {
              setLastContactedAt(event.target.value);
              clearError('lastContactedAt');
            }}
          />
        </div>
        {errors.form && (
          <p key={`${errors.form} ${tries}`} role="alert" className="text-body-sm text-red-ink">
            {errors.form}
          </p>
        )}
        <div className="grid shrink-0 grid-cols-1 gap-12 border-t border-line bg-surface pt-16">
          <Button type="submit" loading={saving} {...oncePerGesture()}>
            {detailWords.addContactSubmit}
          </Button>
          <Button
            type="button"
            variant="secondary"
            {...oncePerGesture(() => {
              restOfGestureGoesNowhere();
              onClose();
            })}
          >
            {words.cancel}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
