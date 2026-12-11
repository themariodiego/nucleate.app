import type { ShownMember } from '@nucleate/shared';
import {
  newPartnerSchema,
  optionalBusinessEmailSchema,
  partnerLimits,
  type NewPartner,
  type PartnerStage,
} from '@nucleate/shared/partners';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { partnerWords } from '../text';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { Field, sendOnEnter, TextArea } from '../ui/field';
import { oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { Sheet } from '../ui/sheet';

const words = partnerWords.form;
const stageOptions = partnerWords.stages;

interface ContactDraft {
  key: string;
  name: string;
  role: string;
  email: string;
  source: string;
}

const emptyContact = (): ContactDraft => ({
  key: crypto.randomUUID(),
  name: '',
  role: '',
  email: '',
  source: '',
});

const hasContactInput = (c: ContactDraft) =>
  Boolean(c.name.trim() || c.role.trim() || c.email.trim() || c.source.trim());

/**
 * Sheet to add a partner organisation with its ask, owner, initial stage, and business contacts
 * (including required source provenance). Bounded scroll (`max-h-sheet`), Cancel last.
 */
export function PartnerFormSheet({
  open,
  owners,
  defaultOwnerId,
  onClose,
  onCreate,
}: {
  open: boolean;
  owners: ShownMember[];
  defaultOwnerId: string;
  onClose: () => void;
  onCreate: (asked: NewPartner) => Promise<boolean>;
}) {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState('');
  const [ask, setAsk] = useState('');
  const [ownerId, setOwnerId] = useState(defaultOwnerId);
  const [stage, setStage] = useState<PartnerStage>('lead');
  const [contacts, setContacts] = useState<ContactDraft[]>(() => [emptyContact()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [tries, setTries] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const wasOpen = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setRequestId(crypto.randomUUID());
      setName('');
      setAsk('');
      setOwnerId(
        owners.some((o) => o.id === defaultOwnerId) ? defaultOwnerId : (owners[0]?.id ?? ''),
      );
      setStage('lead');
      setContacts([emptyContact()]);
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
  }, [open, owners, defaultOwnerId]);

  const ownerOptions = Object.fromEntries(owners.map((o) => [o.id, o.name]));

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      return Object.fromEntries(Object.entries(prev).filter(([entry]) => entry !== key));
    });
  };

  const focusField = (fieldName: string) => {
    const el = formRef.current?.querySelector<HTMLElement>(`[name="${fieldName}"]`);
    el?.focus();
    el?.scrollIntoView({ block: 'nearest' });
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving || savingRef.current) return;
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.organisation = words.organisationMissing;
    if (!ask.trim()) nextErrors.ask = words.askMissing;
    if (!ownerId) nextErrors.owner = words.ownerMissing;

    const activeContacts = contacts.filter(hasContactInput);
    activeContacts.forEach((c, idx) => {
      if (!c.name.trim()) nextErrors[`contact-name-${idx}`] = words.contactNameMissing;
      if (c.email.trim() && !optionalBusinessEmailSchema.safeParse(c.email).success) {
        nextErrors[`contact-email-${idx}`] = words.contactEmailWrong;
      }
      if (!c.source.trim()) nextErrors[`contact-source-${idx}`] = words.contactSourceMissing;
    });

    const firstBad = Object.keys(nextErrors)[0];
    if (firstBad) {
      setTries((n) => n + 1);
      setErrors(nextErrors);
      focusField(firstBad);
      return;
    }

    const parsed = newPartnerSchema.safeParse({
      requestId,
      name,
      ask,
      ownerId,
      stage,
      contacts: activeContacts.map(({ name: cName, role, email, source }) => ({
        name: cName,
        role,
        email,
        source,
      })),
    });
    if (!parsed.success) {
      setTries((n) => n + 1);
      setErrors({ organisation: words.organisationMissing });
      focusField('organisation');
      return;
    }

    restOfGestureGoesNowhere();
    setErrors({});
    savingRef.current = true;
    setSaving(true);
    try {
      const ok = await onCreate(parsed.data);
      if (ok) onClose();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const updateContact = (key: string, patch: Partial<ContactDraft>) => {
    setContacts((prev) => prev.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  };

  return (
    <Sheet
      label={words.title}
      open={open}
      onClose={() => {
        restOfGestureGoesNowhere();
        onClose();
      }}
    >
      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex max-h-sheet flex-col gap-16"
      >
        <div className="grid shrink-0 grid-cols-1 gap-8 bg-surface">
          <h2 className="text-title-sm">{words.title}</h2>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>
        <div
          ref={scrollRef}
          className="flex min-h-0 flex-1 flex-col gap-16 overflow-y-auto bg-surface p-4"
        >
          <TextArea
            ref={nameRef}
            data-sheet-start
            name="organisation"
            label={words.organisation}
            lines={1}
            value={name}
            maxLength={partnerLimits.name}
            error={errors.organisation}
            errorNumber={tries}
            autoComplete="off"
            onKeyDown={sendOnEnter}
            onChange={(event) => {
              setName(event.target.value);
              clearError('organisation');
            }}
          />
          <TextArea
            name="ask"
            label={words.ask}
            hint={words.askHint}
            lines={1}
            value={ask}
            maxLength={partnerLimits.ask}
            error={errors.ask}
            errorNumber={tries}
            autoComplete="off"
            onKeyDown={sendOnEnter}
            onChange={(event) => {
              setAsk(event.target.value);
              clearError('ask');
            }}
          />
          <div className="grid grid-cols-1 gap-16 sm:grid-cols-2">
            <Choice
              name="owner"
              label={words.owner}
              value={ownerId}
              options={ownerOptions}
              onChange={(value) => {
                setOwnerId(value);
                clearError('owner');
              }}
            />
            <Choice
              name="stage"
              label={words.stage}
              value={stage}
              options={stageOptions}
              onChange={(value) => {
                setStage(value);
              }}
            />
          </div>
          <div className="grid grid-cols-1 gap-12 border-t border-line pt-16">
            <div className="grid grid-cols-1 gap-4">
              <h3 className="text-body">{words.contactsHeading}</h3>
              <p className="text-body-sm text-ink-soft">{words.contactsHint}</p>
            </div>
            {contacts.map((contact, idx) => (
              <div
                key={contact.key}
                className="grid grid-cols-1 gap-12 rounded-field border border-line p-12"
              >
                <Field
                  name={`contact-name-${idx}`}
                  label={words.contactName}
                  value={contact.name}
                  maxLength={partnerLimits.contactName}
                  error={errors[`contact-name-${idx}`]}
                  errorNumber={tries}
                  autoComplete="off"
                  onChange={(event) => {
                    updateContact(contact.key, { name: event.target.value });
                    clearError(`contact-name-${idx}`);
                  }}
                />
                <Field
                  name={`contact-role-${idx}`}
                  label={words.contactRole}
                  value={contact.role}
                  maxLength={partnerLimits.contactRole}
                  autoComplete="off"
                  onChange={(event) => {
                    updateContact(contact.key, { role: event.target.value });
                  }}
                />
                <Field
                  name={`contact-email-${idx}`}
                  type="email"
                  label={words.contactEmail}
                  value={contact.email}
                  maxLength={partnerLimits.contactEmail}
                  error={errors[`contact-email-${idx}`]}
                  errorNumber={tries}
                  autoComplete="off"
                  onChange={(event) => {
                    updateContact(contact.key, { email: event.target.value });
                    clearError(`contact-email-${idx}`);
                  }}
                />
                <Field
                  name={`contact-source-${idx}`}
                  label={words.contactSource}
                  hint={words.contactSourceHint}
                  value={contact.source}
                  maxLength={partnerLimits.contactSource}
                  error={errors[`contact-source-${idx}`]}
                  errorNumber={tries}
                  autoComplete="off"
                  onChange={(event) => {
                    updateContact(contact.key, { source: event.target.value });
                    clearError(`contact-source-${idx}`);
                  }}
                />
                {contacts.length > 1 && (
                  <div className="flex justify-end">
                    <Button
                      variant="quiet"
                      dense
                      onClick={() => {
                        setContacts((prev) => prev.filter((c) => c.key !== contact.key));
                      }}
                    >
                      {words.removeContact}
                    </Button>
                  </div>
                )}
              </div>
            ))}
            {contacts.length < partnerLimits.contactsPerCreate && (
              <div className="flex justify-start">
                <Button
                  variant="secondary"
                  dense
                  onClick={() => {
                    setContacts((prev) => [...prev, emptyContact()]);
                  }}
                >
                  {words.addAnotherContact}
                </Button>
              </div>
            )}
          </div>
        </div>
        <div className="grid shrink-0 grid-cols-1 gap-12 bg-surface">
          <Button type="submit" loading={saving} {...oncePerGesture()}>
            {words.submit}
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
