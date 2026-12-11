import { dayOfDate } from '@nucleate/shared';
import { agendaPreviewOf, type OneOnOneSummary } from '@nucleate/shared/one-on-ones';
import { Link } from '@tanstack/react-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { memberChanged, photoAt, refusalOf, responseStatus } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { oneOnOneWords as words, text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingButton, waitingLine } from '../ui/skeleton';
import { inSentence, titleLink } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { OneOnOnePlanSheet } from './one-on-one-plan-sheet';
import { oneOnOnesApi } from './one-on-ones-api';

const titleType = 'text-title sm:text-title-lg';

function BackToGrowth() {
  const { chapter } = useMe();
  return (
    <Link
      to="/$chapter/$place"
      params={{ chapter: chapter.slug, place: 'growth' }}
      state={{ pressed: true }}
      className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
    >
      {words.backToGrowth}
    </Link>
  );
}

function OneOnOneRow({
  item,
  timeZone,
  selfId,
  chapterSlug,
}: {
  item: OneOnOneSummary;
  timeZone: string;
  selfId: string;
  chapterSlug: string;
}) {
  const partner = item.lead.id === selfId ? item.member : item.lead;
  const day = dayOfDate(item.date, timeZone);
  return (
    <li className="grid grid-cols-1 gap-8 py-16 first:pt-0 last:pb-0">
      <div className="flex items-center gap-12">
        <Avatar size="small" name={partner.name} src={photoAt(chapterSlug, partner.photo)} alt="" />
        <Link
          to="/$chapter/growth/one-on-ones/$id"
          params={{ chapter: chapterSlug, id: item.id }}
          state={{ pressed: true }}
          className={titleLink}
        >
          {words.withPerson(partner.name)}
        </Link>
      </div>
      <p className="text-body-sm text-ink-soft">
        {day}
        {item.actionItemCount > 0 ? ` · ${words.actionItemsCount(item.actionItemCount)}` : ''}
      </p>
      {item.agendaPreview && (
        <p className="text-body-sm text-ink-soft wrap-anywhere">{item.agendaPreview}</p>
      )}
    </li>
  );
}

const waiting: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-24">
      <div className="grid justify-items-start">{waitingButton(words.planButton)}</div>
      <div className="grid grid-cols-1 divide-y divide-line">
        {[0, 1].map((row) => (
          <div key={row} className="grid grid-cols-1 gap-8 py-16 first:pt-0 last:pb-0">
            <div className="flex items-center gap-12">
              {waitingBlock('size-32 shrink-0 rounded-control')}
              {waitingLine(words.withPerson(words.waitingPerson), 'text-body')}
            </div>
            {waitingLine(words.actionItemsCount(2))}
            {waitingLine(words.agendaHint)}
          </div>
        ))}
      </div>
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

export function OneOnOnesScreen() {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const showToast = useToast();
  const [planning, setPlanning] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const read = useCallback(
    (slug: string, expectedMember: string) => oneOnOnesApi.list(slug, expectedMember),
    [],
  );
  const { state, guard } = useTabMember(chapter.slug, member.id, read, undefined, true);
  const list = state.kind === 'ready' ? state.data : undefined;

  const closePlan = () => {
    setPlanning(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const refreshQuiet = useCallback(() => {
    const ticket = guard.ticket();
    if (!ticket) return;
    void read(chapter.slug, member.id).then(
      (answer) => {
        ticket.update(answer);
      },
      (error: unknown) => {
        if (ticket.current() && (memberChanged(error) || responseStatus(error) === 401)) {
          guard.deny(error);
        }
      },
    );
  }, [chapter.slug, member.id, guard, read]);

  const handlePlan = async (asked: {
    id: string;
    partnerId: string;
    date: string;
    agenda: string;
  }) => {
    const ticket = guard.ticket();
    if (!ticket || !list) return false;
    const partner = list.partners.find((p) => p.id === asked.partnerId);
    if (!partner) return false;
    const selfShown = { id: member.id, name: member.name, photo: member.photo };
    const optimisticRow: OneOnOneSummary = {
      id: asked.id,
      date: asked.date,
      lead: member.role === 'lead' ? selfShown : partner,
      member: member.role === 'lead' ? partner : selfShown,
      agendaPreview: agendaPreviewOf(asked.agenda),
      actionItemCount: 0,
      updatedAt: new Date().toISOString(),
    };
    const previous = list;
    ticket.update({
      memberId: previous.memberId,
      data: { ...list, oneOnOnes: [optimisticRow, ...list.oneOnOnes] },
    });
    try {
      const saved = await oneOnOnesApi.plan(chapter.slug, member.id, asked);
      if (!ticket.current()) return true;
      const confirmed: OneOnOneSummary = {
        id: saved.oneOnOne.id,
        date: saved.oneOnOne.date,
        lead: saved.oneOnOne.lead,
        member: saved.oneOnOne.member,
        agendaPreview: agendaPreviewOf(saved.oneOnOne.agenda),
        actionItemCount: saved.oneOnOne.actionItems.length,
        updatedAt: saved.oneOnOne.updatedAt,
      };
      const rest = previous.oneOnOnes.filter((row) => row.id !== confirmed.id);
      const sorted = [confirmed, ...rest].sort((a, b) => b.date.localeCompare(a.date));
      ticket.update({ memberId: saved.memberId, data: { ...previous, oneOnOnes: sorted } });
      showToast({ message: words.plannedToast });
      return true;
    } catch (error) {
      if (!ticket.current()) return false;
      ticket.update({ memberId: previous.memberId, data: previous });
      if (memberChanged(error) || responseStatus(error) === 401) {
        guard.deny(error);
        return false;
      }
      const status = responseStatus(error);
      if (status === 403 || status === 404) {
        ticket.report(error);
        showToast({ message: words.notSaved });
        refreshQuiet();
        return false;
      }
      const refused = await oneOnOnesApi.refused(error);
      if (refused === 'changed') {
        showToast({ message: words.plannedBefore });
        refreshQuiet();
        return true;
      }
      showToast({ message: refused === 'notLead' ? words.notLead : words.notSaved });
      return false;
    }
  };

  const fallback =
    state.kind === 'checking' ? (
      waiting
    ) : state.kind === 'changed' ? (
      <MemberChanged />
    ) : state.kind === 'refused' ? (
      refusalOf(state.error) === 'signed-out' ? (
        <MemberChanged error={state.error} />
      ) : (
        <NotLoaded says={words.failed} retry={guard.check} announce />
      )
    ) : null;

  return (
    <Card aria-busy={state.kind === 'checking' || undefined} className="grid grid-cols-1 gap-8">
      <BackToGrowth />
      <div className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...heading} className={titleType}>
            {words.title}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.subtitle}</p>
        </div>
        <VerifiedPanel
          key={member.id}
          data={list}
          ticket={guard.ticket}
          keepsSheets
          recovery={state.kind === 'changed' || state.kind === 'refused'}
          fallback={fallback}
        >
          {(loaded) => (
            <>
              {loaded.partners.length > 0 ? (
                <div className="grid justify-items-start">
                  <Button
                    ref={triggerRef}
                    onClick={() => {
                      setPlanning(true);
                    }}
                  >
                    {words.planButton}
                  </Button>
                </div>
              ) : (
                <p className="text-body-sm text-ink-soft">{words.noPartners}</p>
              )}
              {loaded.oneOnOnes.length === 0 ? (
                <EmptyState>{words.empty}</EmptyState>
              ) : (
                <ul aria-label={words.listLabel} className="grid grid-cols-1 divide-y divide-line">
                  {loaded.oneOnOnes.map((item) => (
                    <OneOnOneRow
                      key={item.id}
                      item={item}
                      timeZone={loaded.timeZone}
                      selfId={member.id}
                      chapterSlug={chapter.slug}
                    />
                  ))}
                </ul>
              )}
              <OneOnOnePlanSheet
                open={planning}
                list={loaded}
                onClose={closePlan}
                onPlan={handlePlan}
              />
            </>
          )}
        </VerifiedPanel>
      </div>
    </Card>
  );
}
