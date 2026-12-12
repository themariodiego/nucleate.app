import { can, dayOfDate } from '@nucleate/shared';
import {
  isNextStepOverdue,
  isRenewalReminderDue,
  type AddPartnerContact,
  type AddPartnerContactLog,
  type PartnerChange,
  type PartnerContact,
  type PartnerStage,
} from '@nucleate/shared/partners';
import { Link } from '@tanstack/react-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { memberChanged, refusalOf, responseStatus } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { partnerWords as words, text } from '../text';
import { AskSheet } from '../ui/ask-sheet';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Choice } from '../ui/choice';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { waitingButton, waitingLine } from '../ui/skeleton';
import { inSentence } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { PartnerCommitmentCard } from './partner-commitment-card';
import { PartnerContactLogSection } from './partner-contact-log';
import { PartnerContactSheet } from './partner-contact-sheet';
import { PartnerNextStepCard } from './partner-next-step-card';
import { partnersApi } from './partners-api';

const titleType = 'w-fit max-w-full text-title sm:text-title-lg wrap-anywhere';
const stageOptions = words.stages;

function BackToPartners() {
  const { chapter } = useMe();
  return (
    <Link
      to="/$chapter/partners"
      params={{ chapter: chapter.slug }}
      state={{ pressed: true }}
      className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
    >
      {words.backToPartners}
    </Link>
  );
}

const waiting: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-24">
      {waitingLine(words.title, 'text-title sm:text-title-lg')}
      {waitingLine(words.subtitle)}
      <div className="grid justify-items-start">{waitingButton(words.detail.addContact)}</div>
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

/**
 * `/<chapter>/partners/<id>`: organisation detail with stage and owner selectors, ask, and
 * business contacts showing provenance and permanent deletion with keyboard focus handoff.
 */
export function PartnerDetailScreen({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const showToast = useToast();
  const [addingContact, setAddingContact] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<PartnerContact | null>(null);
  const addContactRef = useRef<HTMLButtonElement>(null);
  const deleteRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const mayAccessLocally = can(member, 'see-partners', {
    onPartnershipsTeam: member.onPartnershipsTeam,
  });

  const read = useCallback(
    (slug: string, expectedMember: string) => partnersApi.detail(slug, expectedMember, id),
    [id],
  );
  const { state, guard } = useTabMember(chapter.slug, member.id, read);
  const detail = state.kind === 'ready' ? state.data : undefined;

  const stageSeq = useRef(0);
  const ownerSeq = useRef(0);
  const pendingDeletes = useRef<Set<string>>(new Set());
  const mutationGen = useRef(0);

  const refreshQuiet = useCallback(() => {
    const ticket = guard.ticket();
    if (!ticket) return;
    const gen = mutationGen.current;
    void read(chapter.slug, member.id).then(
      (answer) => {
        if (ticket.current() && mutationGen.current === gen) {
          ticket.update(answer);
        }
      },
      (error: unknown) => {
        if (!ticket.current()) return;
        const status = responseStatus(error);
        if (memberChanged(error) || status === 401) {
          guard.deny(error);
        } else if (status === 403 || status === 404) {
          ticket.report(error);
          guard.check();
        }
      },
    );
  }, [chapter.slug, member.id, guard, read]);

  const handleWriteError = async (
    error: unknown,
    ticket: NonNullable<ReturnType<typeof guard.ticket>>,
  ) => {
    if (memberChanged(error) || responseStatus(error) === 401) {
      guard.deny(error);
      return;
    }
    const status = responseStatus(error);
    if (status === 403 || status === 404) {
      ticket.report(error);
      showToast({ message: words.toasts.notSaved });
      guard.check();
      return;
    }
    const refused = await partnersApi.refused(error);
    if (refused === 'noOwner') showToast({ message: words.toasts.noOwner });
    else showToast({ message: words.toasts.notSaved });
  };

  const handleStageChange = (nextStage: PartnerStage) => {
    const ticket = guard.ticket();
    const current = guard.snapshot();
    if (!ticket || current.kind !== 'ready' || current.data.partner.stage === nextStage) return;
    const priorStage = current.data.partner.stage;
    const seq = ++stageSeq.current;
    mutationGen.current++;
    ticket.update({
      memberId: current.data.memberId,
      data: {
        ...current.data,
        partner: {
          ...current.data.partner,
          stage: nextStage,
          nextStepOverdue: isNextStepOverdue(
            nextStage,
            current.data.partner.nextStepDate,
            current.data.today,
          ),
          renewalSoon: isRenewalReminderDue(
            nextStage,
            current.data.partner.renewalDate,
            current.data.today,
          ),
        },
      },
    });
    void partnersApi.update(chapter.slug, member.id, id, { stage: nextStage }).then(
      (saved) => {
        if (!ticket.current() || stageSeq.current !== seq) return;
        const latest = guard.snapshot();
        if (latest.kind !== 'ready') return;
        ticket.update({
          memberId: saved.memberId,
          data: {
            ...latest.data,
            owners: saved.owners,
            partner: {
              ...latest.data.partner,
              stage: saved.partner.stage,
              nextStepOverdue: saved.partner.nextStepOverdue,
              renewalSoon: saved.partner.renewalSoon,
              updatedAt: saved.partner.updatedAt,
            },
          },
        });
        showToast({ message: words.toasts.stageUpdated });
      },
      (error: unknown) => {
        if (!ticket.current()) return;
        const status = responseStatus(error);
        const revoked =
          memberChanged(error) ||
          status === 401 ||
          status === 403 ||
          status === 404 ||
          status === 412;
        const isLatest = stageSeq.current === seq;
        if (isLatest && !revoked) {
          const latest = guard.snapshot();
          if (latest.kind === 'ready') {
            ticket.update({
              memberId: latest.data.memberId,
              data: {
                ...latest.data,
                partner: {
                  ...latest.data.partner,
                  stage: priorStage,
                  nextStepOverdue: isNextStepOverdue(
                    priorStage,
                    latest.data.partner.nextStepDate,
                    latest.data.today,
                  ),
                  renewalSoon: isRenewalReminderDue(
                    priorStage,
                    latest.data.partner.renewalDate,
                    latest.data.today,
                  ),
                },
              },
            });
          }
          refreshQuiet();
        }
        if (revoked || isLatest) void handleWriteError(error, ticket);
      },
    );
  };

  const handleOwnerChange = (nextOwnerId: string) => {
    const ticket = guard.ticket();
    const current = guard.snapshot();
    if (!ticket || current.kind !== 'ready') return;
    const ownerId = nextOwnerId || null;
    const priorOwner = current.data.partner.owner;
    if ((priorOwner?.id ?? null) === ownerId) return;
    const seq = ++ownerSeq.current;
    mutationGen.current++;
    const nextOwner = ownerId
      ? (current.data.owners.find((o) => o.id === ownerId) ??
        (priorOwner?.id === ownerId ? priorOwner : null))
      : null;
    ticket.update({
      memberId: current.data.memberId,
      data: { ...current.data, partner: { ...current.data.partner, owner: nextOwner } },
    });
    void partnersApi.update(chapter.slug, member.id, id, { ownerId }).then(
      (saved) => {
        if (!ticket.current() || ownerSeq.current !== seq) return;
        const latest = guard.snapshot();
        if (latest.kind !== 'ready') return;
        ticket.update({
          memberId: saved.memberId,
          data: {
            ...latest.data,
            owners: saved.owners,
            partner: {
              ...latest.data.partner,
              owner: saved.partner.owner,
              updatedAt: saved.partner.updatedAt,
            },
          },
        });
        showToast({ message: words.toasts.ownerUpdated });
      },
      (error: unknown) => {
        if (!ticket.current()) return;
        const status = responseStatus(error);
        const revoked =
          memberChanged(error) ||
          status === 401 ||
          status === 403 ||
          status === 404 ||
          status === 412;
        const isLatest = ownerSeq.current === seq;
        if (isLatest && !revoked) {
          const latest = guard.snapshot();
          if (latest.kind === 'ready') {
            ticket.update({
              memberId: latest.data.memberId,
              data: { ...latest.data, partner: { ...latest.data.partner, owner: priorOwner } },
            });
          }
          refreshQuiet();
        }
        if (revoked || isLatest) void handleWriteError(error, ticket);
      },
    );
  };

  const handleSheetWriteError = async (
    error: unknown,
    ticket: NonNullable<ReturnType<typeof guard.ticket>>,
  ): Promise<string> => {
    if (memberChanged(error) || responseStatus(error) === 401) {
      guard.deny(error);
      return words.toasts.notSaved;
    }
    const status = responseStatus(error);
    if (status === 403 || status === 404) {
      ticket.report(error);
      guard.check();
      return words.toasts.notSaved;
    }
    const refused = await partnersApi.refused(error);
    if (refused === 'notCommitted') return words.toasts.notCommitted;
    if (refused === 'noOwner') return words.toasts.noOwner;
    return words.toasts.notSaved;
  };

  const handleSaveCommitment = async (change: PartnerChange): Promise<string | null> => {
    const ticket = guard.ticket();
    if (!ticket) return words.toasts.notSaved;
    mutationGen.current++;
    try {
      const saved = await partnersApi.update(chapter.slug, member.id, id, change);
      const latest = guard.snapshot();
      if (!ticket.current() || latest.kind !== 'ready') return null;
      ticket.update({
        memberId: saved.memberId,
        data: {
          ...latest.data,
          owners: saved.owners,
          partner: {
            ...latest.data.partner,
            tier: saved.partner.tier,
            supportKind: saved.partner.supportKind,
            supportAmountMinor: saved.partner.supportAmountMinor,
            supportCurrency: saved.partner.supportCurrency,
            supportInKind: saved.partner.supportInKind,
            promises: saved.partner.promises,
            renewalDate: saved.partner.renewalDate,
            renewalSoon: saved.partner.renewalSoon,
            updatedAt: saved.partner.updatedAt,
          },
        },
      });
      return null;
    } catch (error) {
      if (!ticket.current()) return words.toasts.notSaved;
      return handleSheetWriteError(error, ticket);
    }
  };

  const handleSaveNextStep = async (change: PartnerChange): Promise<string | null> => {
    const ticket = guard.ticket();
    if (!ticket) return words.toasts.notSaved;
    mutationGen.current++;
    try {
      const saved = await partnersApi.update(chapter.slug, member.id, id, change);
      const latest = guard.snapshot();
      if (!ticket.current() || latest.kind !== 'ready') return null;
      ticket.update({
        memberId: saved.memberId,
        data: {
          ...latest.data,
          owners: saved.owners,
          partner: {
            ...latest.data.partner,
            nextStep: saved.partner.nextStep,
            nextStepDate: saved.partner.nextStepDate,
            nextStepOverdue: saved.partner.nextStepOverdue,
            updatedAt: saved.partner.updatedAt,
          },
        },
      });
      return null;
    } catch (error) {
      if (!ticket.current()) return words.toasts.notSaved;
      return handleSheetWriteError(error, ticket);
    }
  };

  const handleAddContactLog = async (entry: AddPartnerContactLog): Promise<string | null> => {
    const ticket = guard.ticket();
    if (!ticket) return words.toasts.notSaved;
    mutationGen.current++;
    try {
      const saved = await partnersApi.addContactLog(chapter.slug, member.id, id, entry);
      const latest = guard.snapshot();
      if (!ticket.current() || latest.kind !== 'ready') return null;
      ticket.update({
        memberId: saved.memberId,
        data: {
          ...latest.data,
          owners: saved.owners,
          partner: {
            ...latest.data.partner,
            contactLogs: saved.partner.contactLogs,
            updatedAt: saved.partner.updatedAt,
          },
        },
      });
      return null;
    } catch (error) {
      if (!ticket.current()) return words.toasts.notSaved;
      return handleSheetWriteError(error, ticket);
    }
  };

  const handleAddContact = async (asked: AddPartnerContact) => {
    const ticket = guard.ticket();
    if (!ticket) return false;
    mutationGen.current++;
    try {
      const saved = await partnersApi.addContact(chapter.slug, member.id, id, asked);
      const latest = guard.snapshot();
      if (!ticket.current() || latest.kind !== 'ready') return true;
      ticket.update({
        memberId: saved.memberId,
        data: {
          ...latest.data,
          owners: saved.owners,
          partner: {
            ...latest.data.partner,
            contacts: saved.partner.contacts.filter((c) => !pendingDeletes.current.has(c.id)),
            updatedAt: saved.partner.updatedAt,
          },
        },
      });
      showToast({ message: words.toasts.contactAdded });
      return true;
    } catch (error) {
      if (!ticket.current()) return false;
      await handleWriteError(error, ticket);
      return false;
    }
  };

  const handleConfirmDelete = () => {
    const target = confirmDelete;
    const ticket = guard.ticket();
    const current = guard.snapshot();
    if (!target || !ticket || current.kind !== 'ready') return;
    setConfirmDelete(null);

    const contacts = current.data.partner.contacts;
    const idx = contacts.findIndex((c) => c.id === target.id);
    const nextFocusId = contacts[idx + 1]?.id ?? contacts[idx - 1]?.id;
    pendingDeletes.current.add(target.id);
    mutationGen.current++;
    const remaining = contacts.filter((c) => c.id !== target.id);
    ticket.update({
      memberId: current.data.memberId,
      data: { ...current.data, partner: { ...current.data.partner, contacts: remaining } },
    });
    requestAnimationFrame(() => {
      if (nextFocusId) deleteRefs.current.get(nextFocusId)?.focus();
      else addContactRef.current?.focus();
    });

    void partnersApi.deleteContact(chapter.slug, member.id, id, target.id).then(
      (saved) => {
        pendingDeletes.current.delete(target.id);
        if (!ticket.current()) return;
        const latest = guard.snapshot();
        if (latest.kind !== 'ready') return;
        ticket.update({
          memberId: saved.memberId,
          data: {
            ...latest.data,
            owners: saved.owners,
            partner: {
              ...latest.data.partner,
              contacts: saved.partner.contacts.filter((c) => !pendingDeletes.current.has(c.id)),
              updatedAt: saved.partner.updatedAt,
            },
          },
        });
        showToast({ message: words.toasts.contactDeleted });
      },
      (error: unknown) => {
        pendingDeletes.current.delete(target.id);
        if (!ticket.current()) return;
        const status = responseStatus(error);
        const revoked = memberChanged(error) || status === 401 || status === 403 || status === 404;
        if (!revoked) {
          const latest = guard.snapshot();
          if (latest.kind === 'ready') {
            const currentContacts = latest.data.partner.contacts;
            if (!currentContacts.some((c) => c.id === target.id)) {
              const restored = [...currentContacts];
              restored.splice(Math.min(Math.max(idx, 0), restored.length), 0, target);
              ticket.update({
                memberId: latest.data.memberId,
                data: { ...latest.data, partner: { ...latest.data.partner, contacts: restored } },
              });
            }
          }
          refreshQuiet();
        }
        void handleWriteError(error, ticket);
      },
    );
  };

  const refused = state.kind === 'refused' ? refusalOf(state.error) : undefined;
  const fallback =
    state.kind === 'checking' ? (
      waiting
    ) : state.kind === 'changed' || refused === 'signed-out' ? (
      <MemberChanged error={state.kind === 'refused' ? state.error : undefined} heading />
    ) : refused === 'not-found' || refused === 'not-allowed' ? (
      <div className="grid grid-cols-1 gap-8">
        <h1 {...heading} className={titleType}>
          {mayAccessLocally ? words.notFoundTitle : words.refusedTitle}
        </h1>
        <p className="w-fit max-w-form text-body-sm text-ink-soft">
          {mayAccessLocally ? words.notFoundSays : words.refusedSays}
        </p>
      </div>
    ) : state.kind === 'refused' ? (
      <div className="grid grid-cols-1 gap-16">
        <h1 {...heading} className={titleType}>
          {words.title}
        </h1>
        <NotLoaded says={words.detailFailed} retry={guard.check} announce />
      </div>
    ) : null;

  return (
    <Card aria-busy={state.kind === 'checking' || undefined} className="grid grid-cols-1 gap-16">
      {mayAccessLocally && <BackToPartners />}
      <VerifiedPanel
        key={`${member.id}:${id}`}
        data={detail}
        ticket={guard.ticket}
        keepsSheets
        recovery={state.kind === 'changed' || state.kind === 'refused'}
        fallback={fallback}
      >
        {(loaded) => {
          const { partner, owners, timeZone } = loaded;
          const ownerOptions: Record<string, string> = {
            '': words.unassigned,
            ...(partner.owner && !owners.some((o) => o.id === partner.owner?.id)
              ? { [partner.owner.id]: partner.owner.name }
              : {}),
            ...Object.fromEntries(owners.map((o) => [o.id, o.name])),
          };
          return (
            <div className="grid grid-cols-1 gap-24">
              <h1 {...heading} className={titleType}>
                {partner.name}
              </h1>
              <div className="grid grid-cols-1 gap-16 sm:grid-cols-2">
                <Choice
                  name="stage"
                  label={words.detail.stageLabel}
                  value={partner.stage}
                  options={stageOptions}
                  onChange={(value) => {
                    handleStageChange(value);
                  }}
                />
                <Choice
                  name="owner"
                  label={words.detail.ownerLabel}
                  value={partner.owner?.id ?? ''}
                  options={ownerOptions}
                  onChange={handleOwnerChange}
                />
              </div>
              <section className="grid grid-cols-1 gap-8 rounded-field bg-canvas p-16">
                <h2 className="text-body">{words.detail.askHeading}</h2>
                <p className="text-body-sm leading-reading text-ink-soft wrap-anywhere whitespace-pre-wrap">
                  {partner.ask || words.detail.askEmpty}
                </p>
              </section>
              <PartnerNextStepCard
                partner={partner}
                timeZone={timeZone}
                onSave={handleSaveNextStep}
                onSaved={(cleared) => {
                  showToast({
                    message: cleared ? words.toasts.nextStepCleared : words.toasts.nextStepSaved,
                  });
                }}
              />
              <PartnerCommitmentCard
                partner={partner}
                currency={loaded.currency}
                timeZone={timeZone}
                onSave={handleSaveCommitment}
                onSaved={() => {
                  showToast({ message: words.toasts.commitmentSaved });
                }}
              />
              <PartnerContactLogSection
                logs={partner.contactLogs}
                today={loaded.today}
                timeZone={timeZone}
                onLog={handleAddContactLog}
                onLogged={() => {
                  showToast({ message: words.toasts.contactLogged });
                }}
              />
              <section className="grid grid-cols-1 gap-16">
                <div className="flex flex-wrap items-center justify-between gap-12">
                  <h2 className="text-title-sm">{words.detail.contactsHeading}</h2>
                  <Button
                    ref={addContactRef}
                    variant="secondary"
                    dense
                    onClick={() => {
                      setAddingContact(true);
                    }}
                  >
                    {words.detail.addContact}
                  </Button>
                </div>
                {partner.contacts.length === 0 ? (
                  <p className="text-body-sm text-ink-soft">{words.detail.emptyContacts}</p>
                ) : (
                  <ul
                    aria-label={words.detail.contactsLabel}
                    className="grid grid-cols-1 divide-y divide-line"
                  >
                    {partner.contacts.map((contact) => (
                      <li
                        key={contact.id}
                        className="grid grid-cols-1 gap-8 py-16 first:pt-0 last:pb-0"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-12">
                          <div className="grid min-w-0 flex-1 grid-cols-1 gap-4">
                            <p className="w-fit max-w-full text-body wrap-anywhere">
                              {contact.name}
                            </p>
                            {contact.role && (
                              <p className="text-body-sm text-ink-soft wrap-anywhere">
                                {contact.role}
                              </p>
                            )}
                            {contact.email && (
                              <p className="text-body-sm text-ink-soft break-all">
                                {contact.email}
                              </p>
                            )}
                          </div>
                          <Button
                            ref={(node) => {
                              if (node) deleteRefs.current.set(contact.id, node);
                              else deleteRefs.current.delete(contact.id);
                            }}
                            variant="quiet"
                            dense
                            aria-label={words.detail.deleteButton(contact.name)}
                            onClick={() => {
                              setConfirmDelete(contact);
                            }}
                          >
                            {words.detail.deleteShort}
                          </Button>
                        </div>
                        <p className="w-fit max-w-full text-body-sm text-ink-soft wrap-anywhere">
                          {words.detail.sourcePrefix(contact.source)}
                        </p>
                        {contact.lastContactedAt && (
                          <p className="text-caption text-ink-soft">
                            {words.detail.lastContact(dayOfDate(contact.lastContactedAt, timeZone))}
                          </p>
                        )}
                        {contact.flaggedForDeletion && (
                          <p className="w-fit max-w-full text-caption text-red-ink">
                            {words.detail.staleWarning}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <PartnerContactSheet
                open={addingContact}
                onClose={() => {
                  setAddingContact(false);
                  requestAnimationFrame(() => addContactRef.current?.focus());
                }}
                onAdd={handleAddContact}
              />
              <AskSheet
                open={confirmDelete !== null}
                asked={words.detail.deleteAsk(confirmDelete?.name ?? '')}
                onCancel={() => {
                  const targetId = confirmDelete?.id;
                  setConfirmDelete(null);
                  if (targetId) {
                    requestAnimationFrame(() => deleteRefs.current.get(targetId)?.focus());
                  }
                }}
                onConfirm={handleConfirmDelete}
              />
            </div>
          );
        }}
      </VerifiedPanel>
    </Card>
  );
}
