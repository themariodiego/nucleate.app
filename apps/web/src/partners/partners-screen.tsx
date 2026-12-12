import { dayOfDate } from '@nucleate/shared';
import {
  isNextStepOverdue,
  isRenewalReminderDue,
  partnerStages,
  sortPartnerSummaries,
  type ImportPartners,
  type NewPartner,
  type PartnerStage,
  type PartnerSummary,
} from '@nucleate/shared/partners';
import { Link } from '@tanstack/react-router';
import { Filter } from 'lucide-react';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { memberChanged, photoAt, refusalOf, responseStatus } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { partnerWords as words, text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Chip } from '../ui/chip';
import { EmptyState } from '../ui/empty-state';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { Select } from '../ui/select';
import { waitingBlock, waitingButton, waitingLine } from '../ui/skeleton';
import { Tag } from '../ui/tag';
import { titleLink } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { PartnerFormSheet } from './partner-form-sheet';
import { PartnerImportSheet } from './partner-import-sheet';
import { partnersApi } from './partners-api';

const titleType = 'w-fit max-w-full text-title sm:text-title-lg';
const stageOptions = words.stages;

const waiting: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.title, 'text-title sm:text-title-lg')}
        {waitingLine(words.subtitle)}
      </div>
      <div className="flex flex-wrap gap-12">
        {waitingButton(words.addButton)}
        {waitingButton(words.importButton)}
      </div>
      <div className="grid grid-cols-1 divide-y divide-line">
        {[0, 1].map((row) => (
          <div key={row} className="grid grid-cols-1 gap-8 py-16 first:pt-0 last:pb-0">
            {waitingLine(words.addButton, 'text-body')}
            {waitingLine(words.subtitle)}
            <div className="flex items-center gap-12">
              {waitingBlock('size-32 shrink-0 rounded-control')}
              {waitingLine(words.contactsCount(2))}
            </div>
          </div>
        ))}
      </div>
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

function PartnerRow({
  item,
  chapterSlug,
  timeZone,
  onMoveStage,
}: {
  item: PartnerSummary;
  chapterSlug: string;
  timeZone: string;
  onMoveStage: (item: PartnerSummary, stage: PartnerStage) => void;
}) {
  return (
    <li className="grid grid-cols-1 gap-12 py-16 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-12">
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-4">
          <div className="flex flex-wrap items-center gap-8">
            <Link
              to="/$chapter/partners/$id"
              params={{ chapter: chapterSlug, id: item.id }}
              state={{ pressed: true }}
              className={`${titleLink} w-fit max-w-full wrap-anywhere`}
            >
              {item.name}
            </Link>
            {item.stage === 'committed' && item.tier && <Tag>{item.tier}</Tag>}
          </div>
          {item.ask && (
            <p className="w-fit max-w-full text-body-sm text-ink-soft wrap-anywhere">{item.ask}</p>
          )}
          {item.nextStep && item.nextStepDate && (
            <p
              className={`w-fit max-w-full text-body-sm wrap-anywhere ${
                item.nextStepOverdue ? 'text-red-ink' : 'text-ink-soft'
              }`}
            >
              {item.nextStepOverdue
                ? words.nextStepOverdueLine(item.nextStep, dayOfDate(item.nextStepDate, timeZone))
                : words.nextStepLine(item.nextStep, dayOfDate(item.nextStepDate, timeZone))}
            </p>
          )}
          {item.renewalSoon && item.renewalDate && (
            <p className="w-fit max-w-full text-caption text-red-ink">
              {words.renewalSoonLine(dayOfDate(item.renewalDate, timeZone))}
            </p>
          )}
        </div>
        <div className="w-full sm:w-auto">
          <Select
            label={words.stageFor(item.name)}
            value={item.stage}
            options={stageOptions}
            onChange={(event) => {
              onMoveStage(item, event.target.value as PartnerStage);
            }}
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4">
        <div className="flex flex-wrap items-center gap-12 text-body-sm text-ink-soft">
          {item.owner ? (
            <span className="inline-flex min-w-0 items-center gap-8">
              <Avatar
                size="small"
                name={item.owner.name}
                src={photoAt(chapterSlug, item.owner.photo)}
                alt=""
              />
              <span className="wrap-anywhere">{item.owner.name}</span>
            </span>
          ) : (
            <span>{words.unassigned}</span>
          )}
          <span aria-hidden>·</span>
          <span>{words.contactsCount(item.contactCount)}</span>
        </div>
        {item.staleContactCount > 0 && (
          <p className="w-fit max-w-full text-caption text-red-ink">
            {words.staleBadge(item.staleContactCount)}
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * `/<chapter>/partners`: partner and sponsor pipeline for chapter leads and members of the
 * Partnerships team. Any other member receives 404 from the server and sees a calm refusal card.
 */
export function PartnersScreen() {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const showToast = useToast();
  const [stageFilter, setStageFilter] = useState<PartnerStage | 'all'>('all');
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const importRef = useRef<HTMLButtonElement>(null);

  const read = useCallback(
    (slug: string, expectedMember: string) => partnersApi.list(slug, expectedMember),
    [],
  );
  // collection=false so a 404 for non-partnerships members verifies /me and renders our refusal
  // screen instead of replacing the chapter shell with MemberChanged.
  const { state, guard } = useTabMember(chapter.slug, member.id, read);
  const list = state.kind === 'ready' ? state.data : undefined;

  const stageSeq = useRef<Map<string, number>>(new Map());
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
    if (refused === 'duplicate') showToast({ message: words.toasts.duplicate });
    else if (refused === 'noOwner') showToast({ message: words.toasts.noOwner });
    else showToast({ message: words.toasts.notSaved });
  };

  const handleCreate = async (asked: NewPartner) => {
    const ticket = guard.ticket();
    if (!ticket) return false;
    mutationGen.current++;
    try {
      const saved = await partnersApi.create(chapter.slug, member.id, asked);
      const current = guard.snapshot();
      if (!ticket.current() || current.kind !== 'ready') return true;
      const summary: PartnerSummary = {
        id: saved.partner.id,
        name: saved.partner.name,
        stage: saved.partner.stage,
        ask: saved.partner.ask,
        tier: saved.partner.tier,
        owner: saved.partner.owner,
        nextStep: saved.partner.nextStep,
        nextStepDate: saved.partner.nextStepDate,
        nextStepOverdue: saved.partner.nextStepOverdue,
        renewalDate: saved.partner.renewalDate,
        renewalSoon: saved.partner.renewalSoon,
        contactCount: saved.partner.contacts.length,
        staleContactCount: saved.partner.contacts.filter((c) => c.flaggedForDeletion).length,
        updatedAt: saved.partner.updatedAt,
      };
      const rest = current.data.partners.filter((p) => p.id !== summary.id);
      ticket.update({
        memberId: saved.memberId,
        data: {
          ...current.data,
          partners: sortPartnerSummaries([summary, ...rest]),
          owners: saved.owners,
        },
      });
      showToast({ message: words.toasts.added });
      return true;
    } catch (error) {
      if (!ticket.current()) return false;
      await handleWriteError(error, ticket);
      return false;
    }
  };

  const handleMoveStage = (item: PartnerSummary, nextStage: PartnerStage) => {
    const ticket = guard.ticket();
    const current = guard.snapshot();
    if (!ticket || current.kind !== 'ready') return;
    const liveItem = current.data.partners.find((p) => p.id === item.id) ?? item;
    if (liveItem.stage === nextStage) return;
    const priorStage = liveItem.stage;
    const seq = (stageSeq.current.get(item.id) ?? 0) + 1;
    stageSeq.current.set(item.id, seq);
    mutationGen.current++;

    ticket.update({
      memberId: current.data.memberId,
      data: {
        ...current.data,
        partners: sortPartnerSummaries(
          current.data.partners.map((p) =>
            p.id === item.id
              ? {
                  ...p,
                  stage: nextStage,
                  nextStepOverdue: isNextStepOverdue(nextStage, p.nextStepDate, current.data.today),
                  renewalSoon: isRenewalReminderDue(nextStage, p.renewalDate, current.data.today),
                }
              : p,
          ),
        ),
      },
    });
    void partnersApi.update(chapter.slug, member.id, item.id, { stage: nextStage }).then(
      (saved) => {
        if (!ticket.current() || stageSeq.current.get(item.id) !== seq) return;
        const latest = guard.snapshot();
        if (latest.kind !== 'ready') return;
        ticket.update({
          memberId: saved.memberId,
          data: {
            ...latest.data,
            owners: saved.owners,
            partners: sortPartnerSummaries(
              latest.data.partners.map((p) =>
                p.id === saved.partner.id
                  ? {
                      ...p,
                      stage: saved.partner.stage,
                      nextStepOverdue: saved.partner.nextStepOverdue,
                      renewalSoon: saved.partner.renewalSoon,
                      updatedAt: saved.partner.updatedAt,
                    }
                  : p,
              ),
            ),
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
        const isLatest = stageSeq.current.get(item.id) === seq;
        if (isLatest && !revoked) {
          const latest = guard.snapshot();
          if (latest.kind === 'ready') {
            ticket.update({
              memberId: latest.data.memberId,
              data: {
                ...latest.data,
                partners: sortPartnerSummaries(
                  latest.data.partners.map((p) =>
                    p.id === item.id
                      ? {
                          ...p,
                          stage: priorStage,
                          nextStepOverdue: isNextStepOverdue(
                            priorStage,
                            p.nextStepDate,
                            latest.data.today,
                          ),
                          renewalSoon: isRenewalReminderDue(
                            priorStage,
                            p.renewalDate,
                            latest.data.today,
                          ),
                        }
                      : p,
                  ),
                ),
              },
            });
          }
          refreshQuiet();
        }
        if (revoked || isLatest) void handleWriteError(error, ticket);
      },
    );
  };

  const handleImport = async (asked: ImportPartners) => {
    const ticket = guard.ticket();
    if (!ticket) return false;
    mutationGen.current++;
    try {
      const result = await partnersApi.importSpreadsheet(chapter.slug, member.id, asked);
      const current = guard.snapshot();
      if (!ticket.current() || current.kind !== 'ready') return true;
      ticket.update({
        memberId: result.memberId,
        data: { ...current.data, partners: result.partners },
      });
      showToast({ message: words.toasts.imported });
      return true;
    } catch (error) {
      if (!ticket.current()) return false;
      await handleWriteError(error, ticket);
      return false;
    }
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
          {words.refusedTitle}
        </h1>
        <p className="w-fit max-w-form text-body-sm text-ink-soft">{words.refusedSays}</p>
      </div>
    ) : state.kind === 'refused' ? (
      <div className="grid grid-cols-1 gap-16">
        <h1 {...heading} className={titleType}>
          {words.title}
        </h1>
        <NotLoaded says={words.failed} retry={guard.check} announce />
      </div>
    ) : null;

  return (
    <Card aria-busy={state.kind === 'checking' || undefined} className="grid grid-cols-1 gap-24">
      <VerifiedPanel
        key={member.id}
        data={list}
        ticket={guard.ticket}
        keepsSheets
        recovery={state.kind === 'changed' || state.kind === 'refused'}
        fallback={fallback}
      >
        {(loaded) => {
          const visible =
            stageFilter === 'all'
              ? loaded.partners
              : loaded.partners.filter((p) => p.stage === stageFilter);
          return (
            <>
              <div className="grid grid-cols-1 gap-8">
                <h1 {...heading} className={titleType}>
                  {words.title}
                </h1>
                <p className="text-body-sm text-ink-soft">{words.subtitle}</p>
              </div>
              <div className="flex flex-wrap gap-12">
                <Button
                  ref={addRef}
                  onClick={() => {
                    setAdding(true);
                  }}
                >
                  {words.addButton}
                </Button>
                <Button
                  ref={importRef}
                  variant="secondary"
                  onClick={() => {
                    setImporting(true);
                  }}
                >
                  {words.importButton}
                </Button>
              </div>
              {loaded.partners.length > 0 && (
                <div className="flex flex-wrap gap-8">
                  <Chip
                    icon={Filter}
                    selected={stageFilter === 'all'}
                    onClick={() => {
                      setStageFilter('all');
                    }}
                  >
                    {`${words.allStages} ${loaded.partners.length}`}
                  </Chip>
                  {partnerStages.map((stage) => {
                    const count = loaded.partners.filter((p) => p.stage === stage).length;
                    return (
                      <Chip
                        key={stage}
                        icon={Filter}
                        selected={stageFilter === stage}
                        onClick={() => {
                          setStageFilter(stage);
                        }}
                      >
                        {count > 0 ? `${words.stages[stage]} ${count}` : words.stages[stage]}
                      </Chip>
                    );
                  })}
                </div>
              )}
              {loaded.partners.length === 0 ? (
                <EmptyState>{words.empty}</EmptyState>
              ) : visible.length === 0 ? (
                <p className="text-body-sm text-ink-soft">{words.emptyStage}</p>
              ) : (
                <ul aria-label={words.listLabel} className="grid grid-cols-1 divide-y divide-line">
                  {visible.map((item) => (
                    <PartnerRow
                      key={item.id}
                      item={item}
                      chapterSlug={chapter.slug}
                      timeZone={loaded.timeZone}
                      onMoveStage={handleMoveStage}
                    />
                  ))}
                </ul>
              )}
              <PartnerFormSheet
                open={adding}
                owners={loaded.owners}
                defaultOwnerId={member.id}
                onClose={() => {
                  setAdding(false);
                  requestAnimationFrame(() => addRef.current?.focus());
                }}
                onCreate={handleCreate}
              />
              <PartnerImportSheet
                open={importing}
                owners={loaded.owners}
                timeZone={loaded.timeZone}
                onClose={() => {
                  setImporting(false);
                  requestAnimationFrame(() => importRef.current?.focus());
                }}
                onImport={handleImport}
              />
            </>
          );
        }}
      </VerifiedPanel>
    </Card>
  );
}
