import type { ShownMember } from '@nucleate/shared';
import {
  hasFormulaPrefix,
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
      if (!(key in prev) && !('form' in prev)) return prev;
      return Object.fromEntries(
        Object.entries(prev).filter(([entry]) => entry !== key && entry !== 'form'),
      );
    });
  };

  const focusField = (fieldName: string) => {
    const escaped = CSS.escape(fieldName);
    const el = formRef.current?.querySelector<HTMLElement>(`[name="${escaped}"]`);
    el?.focus();
    el?.scrollIntoView({ block: 'nearest' });
  };

  const removeContact = (contactKey: string, idx: number) => {
    const nextKey = contacts[idx + 1]?.key ?? contacts[idx - 1]?.key;
    setContacts((prev) => prev.filter((c) => c.key !== contactKey));
    setErrors((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(
          ([entry]) => !entry.endsWith(`-${contactKey}`) && entry !== 'form',
        ),
      ),
    );
    if (nextKey) {
      requestAnimationFrame(() => {
        focusField(`contact-name-${nextKey}`);
      });
    }
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving || savingRef.current) return;
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.organisation = words.organisationMissing;
    else if (hasFormulaPrefix(name)) nextErrors.organisation = words.formulaNotAllowed;
    if (!ask.trim()) nextErrors.ask = words.askMissing;
    else if (hasFormulaPrefix(ask)) nextErrors.ask = words.formulaNotAllowed;
    if (!ownerId) nextErrors.owner = words.ownerMissing;

    const activeContacts = contacts.filter(hasContactInput);
    for (const c of activeContacts) {
      if (!c.name.trim()) nextErrors[`contact-name-${c.key}`] = words.contactNameMissing;
      else if (hasFormulaPrefix(c.name)) {
        nextErrors[`contact-name-${c.key}`] = words.formulaNotAllowed;
      }
      if (hasFormulaPrefix(c.role)) {
        nextErrors[`contact-role-${c.key}`] = words.formulaNotAllowed;
      }
      if (c.email.trim()) {
        if (hasFormulaPrefix(c.email)) {
          nextErrors[`contact-email-${c.key}`] = words.formulaNotAllowed;
        } else if (!optionalBusinessEmailSchema.safeParse(c.email).success) {
          nextErrors[`contact-email-${c.key}`] = words.contactEmailWrong;
        }
      }
      if (!c.source.trim()) nextErrors[`contact-source-${c.key}`] = words.contactSourceMissing;
      else if (hasFormulaPrefix(c.source)) {
        nextErrors[`contact-source-${c.key}`] = words.formulaNotAllowed;
      }
    }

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
      const issue = parsed.error.issues[0];
      const fallback: Record<string, string> = {};
      let focusTarget: string | undefined;
      const [head, second, third] = issue?.path ?? [];
      if (head === 'name') {
        fallback.organisation = words.organisationMissing;
        focusTarget = 'organisation';
      } else if (head === 'ask') {
        fallback.ask = words.askMissing;
        focusTarget = 'ask';
      } else if (head === 'ownerId') {
        fallback.owner = words.ownerMissing;
        focusTarget = 'owner';
      } else if (head === 'contacts' && typeof second === 'number') {
        const badContact = activeContacts[second];
        if (badContact) {
          const field =
            third === 'email'
              ? `contact-email-${badContact.key}`
              : third === 'source'
                ? `contact-source-${badContact.key}`
                : third === 'role'
                  ? `contact-role-${badContact.key}`
                  : `contact-name-${badContact.key}`;
          fallback[field] =
            third === 'email'
              ? words.contactEmailWrong
              : third === 'source'
                ? words.contactSourceMissing
                : words.checkFields;
          focusTarget = field;
        }
      }
      if (Object.keys(fallback).length === 0) {
        fallback.form = words.checkFields;
      }
      setTries((n) => n + 1);
      setErrors(fallback);
      if (focusTarget) focusField(focusTarget);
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
          className="-mx-4 flex min-h-0 flex-1 flex-col gap-16 overflow-y-auto bg-surface px-4 py-4"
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
              error={errors.owner}
              errorNumber={tries}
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
                  name={`contact-name-${contact.key}`}
                  label={words.contactName}
                  value={contact.name}
                  maxLength={partnerLimits.contactName}
                  error={errors[`contact-name-${contact.key}`]}
                  errorNumber={tries}
                  autoComplete="off"
                  onChange={(event) => {
                    updateContact(contact.key, { name: event.target.value });
                    clearError(`contact-name-${contact.key}`);
                  }}
                />
                <Field
                  name={`contact-role-${contact.key}`}
                  label={words.contactRole}
                  value={contact.role}
                  maxLength={partnerLimits.contactRole}
                  error={errors[`contact-role-${contact.key}`]}
                  errorNumber={tries}
                  autoComplete="off"
                  onChange={(event) => {
                    updateContact(contact.key, { role: event.target.value });
                    clearError(`contact-role-${contact.key}`);
                  }}
                />
                <Field
                  name={`contact-email-${contact.key}`}
                  type="email"
                  label={words.contactEmail}
                  value={contact.email}
                  maxLength={partnerLimits.contactEmail}
                  error={errors[`contact-email-${contact.key}`]}
                  errorNumber={tries}
                  autoComplete="off"
                  onChange={(event) => {
                    updateContact(contact.key, { email: event.target.value });
                    clearError(`contact-email-${contact.key}`);
                  }}
                />
                <Field
                  name={`contact-source-${contact.key}`}
                  label={words.contactSource}
                  hint={words.contactSourceHint}
                  value={contact.source}
                  maxLength={partnerLimits.contactSource}
                  error={errors[`contact-source-${contact.key}`]}
                  errorNumber={tries}
                  autoComplete="off"
                  onChange={(event) => {
                    updateContact(contact.key, { source: event.target.value });
                    clearError(`contact-source-${contact.key}`);
                  }}
                />
                {contacts.length > 1 && (
                  <div className="flex justify-end">
                    <Button
                      variant="quiet"
                      dense
                      onClick={() => {
                        removeContact(contact.key, idx);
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
        {errors.form && (
          <p key={`${errors.form} ${tries}`} role="alert" className="text-body-sm text-red-ink">
            {errors.form}
          </p>
        )}
        <div className="grid shrink-0 grid-cols-1 gap-12 border-t border-line bg-surface pt-16">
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
