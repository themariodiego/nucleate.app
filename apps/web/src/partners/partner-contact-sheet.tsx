import {
  addPartnerContactSchema,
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
  const emailRef = useRef<HTMLInputElement>(null);
  const sourceRef = useRef<HTMLInputElement>(null);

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

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving || savingRef.current) return;
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = words.contactNameMissing;
    if (email.trim() && !optionalBusinessEmailSchema.safeParse(email).success) {
      next.email = words.contactEmailWrong;
    }
    if (!source.trim()) next.source = words.contactSourceMissing;
    if (Object.keys(next).length > 0) {
      setTries((n) => n + 1);
      setErrors(next);
      const target = next.name
        ? nameRef.current
        : next.email
          ? emailRef.current
          : sourceRef.current;
      target?.focus();
      target?.scrollIntoView({ block: 'nearest' });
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
    if (!parsed.success) return;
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
              setErrors((prev) => ({ ...prev, name: '' }));
            }}
          />
          <Field
            name="contactRole"
            label={words.contactRole}
            value={role}
            maxLength={partnerLimits.contactRole}
            autoComplete="off"
            onChange={(event) => {
              setRole(event.target.value);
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
              setErrors((prev) => ({ ...prev, email: '' }));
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
              setErrors((prev) => ({ ...prev, source: '' }));
            }}
          />
          <Field
            name="lastContactedAt"
            type="date"
            label={words.lastContactedAt}
            value={lastContactedAt}
            onChange={(event) => {
              setLastContactedAt(event.target.value);
            }}
          />
        </div>
        <div className="grid shrink-0 grid-cols-1 gap-12">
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
