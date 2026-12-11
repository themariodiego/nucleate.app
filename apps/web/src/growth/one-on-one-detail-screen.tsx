import { can } from '@nucleate/shared';
import type {
  ActionItemToTask,
  OneOnOneActionItem,
  OneOnOneDetail,
} from '@nucleate/shared/one-on-ones';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { memberChanged, refusalOf, responseStatus } from '../api';
import { useMe } from '../shell/chapter';
import { oneOnOneWords as words, text } from '../text';
import { Card } from '../ui/card';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingButton, waitingLine } from '../ui/skeleton';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { OneOnOneActionItems } from './one-on-one-action-items';
import { BackToOneOnOnes, OneOnOneSharedCards } from './one-on-one-shared-cards';
import { oneOnOnesApi } from './one-on-ones-api';

const titleType = 'w-fit max-w-full text-title sm:text-title-lg wrap-anywhere';

const waiting: ReactNode = (
  <div aria-busy="true" className="grid grid-cols-1 gap-24">
    <Card aria-hidden className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-12">
        {waitingLine(words.backToList)}
        <div className="flex items-center gap-12">
          {waitingBlock('size-32 shrink-0 rounded-control')}
          {waitingLine(words.withPerson(words.waitingPerson), 'text-title sm:text-title-lg')}
        </div>
        {waitingLine(words.privateNotice(words.waitingPerson))}
      </div>
      <div className="grid grid-cols-1 gap-16">
        <div className="grid gap-8">
          {waitingLine(words.dateLabel)}
          {waitingBlock('h-control rounded-field')}
        </div>
        <div className="grid gap-8">
          {waitingLine(words.agendaLabel)}
          {waitingBlock('min-h-96 rounded-field')}
        </div>
        <div className="grid justify-items-start">{waitingButton(words.savePlan)}</div>
      </div>
    </Card>
    <Card aria-hidden className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.notesLabel, 'text-title-sm')}
        {waitingLine(words.notesHint(words.waitingPerson))}
      </div>
      <div className="grid grid-cols-1 gap-16">
        {waitingBlock('min-h-96 rounded-field')}
        <div className="grid justify-items-start">{waitingButton(words.saveNotes)}</div>
      </div>
    </Card>
    <Card aria-hidden className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.actionItemsSection, 'text-title-sm')}
        {waitingLine(words.actionItemsHint)}
      </div>
      <div className="grid grid-cols-1 gap-12">
        {waitingBlock('h-control rounded-field')}
        <div className="grid justify-items-start">{waitingButton(words.addActionItem)}</div>
      </div>
    </Card>
    <span className="sr-only">{text.load.waiting}</span>
  </div>
);

export function OneOnOneDetailScreen({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const showToast = useToast();

  const read = useCallback(
    (slug: string, expectedMember: string) => oneOnOnesApi.read(slug, expectedMember, id),
    [id],
  );
  const { state, guard } = useTabMember(chapter.slug, member.id, read);
  const detail = state.kind === 'ready' ? state.data : undefined;
  const latestDetail = useRef<OneOnOneDetail | undefined>(detail);
  useEffect(() => {
    latestDetail.current = detail;
  }, [detail]);

  const refreshQuiet = useCallback(() => {
    const ticket = guard.ticket();
    if (!ticket) return;
    void read(chapter.slug, member.id).then(
      (answer) => {
        if (ticket.update(answer)) latestDetail.current = answer.data;
      },
      (error: unknown) => {
        const status = responseStatus(error);
        if (
          ticket.current() &&
          (memberChanged(error) || status === 401 || status === 403 || status === 404)
        ) {
          guard.deny(error);
        }
      },
    );
  }, [chapter.slug, member.id, guard, read]);

  const handleError = async (
    error: unknown,
    ticket: NonNullable<ReturnType<typeof guard.ticket>>,
    rollback?: (current: OneOnOneDetail) => OneOnOneDetail,
  ) => {
    if (rollback && latestDetail.current) {
      const reverted = rollback(latestDetail.current);
      if (ticket.update({ memberId: reverted.memberId, data: reverted })) {
        latestDetail.current = reverted;
      }
    }
    if (memberChanged(error) || responseStatus(error) === 401) {
      guard.deny(error);
      return undefined;
    }
    const status = responseStatus(error);
    if (status === 403 || status === 404) {
      ticket.report(error);
      showToast({ message: words.notSaved });
      refreshQuiet();
      return undefined;
    }
    const refused = await oneOnOnesApi.refused(error);
    if (refused === 'alreadyTask') {
      showToast({ message: words.alreadyTask });
      refreshQuiet();
      return refused;
    }
    showToast({ message: refused === 'holdLimit' ? words.holdLimit : words.notSaved });
    return refused;
  };

  const mutate = async (
    apply: ((current: OneOnOneDetail) => OneOnOneDetail) | undefined,
    rollback: ((current: OneOnOneDetail) => OneOnOneDetail) | undefined,
    send: () => Promise<OneOnOneDetail>,
    toastMessage: string,
  ) => {
    const ticket = guard.ticket();
    const current = latestDetail.current;
    if (!ticket || !current) return false;
    if (apply) {
      const optimistic = apply(current);
      if (ticket.update({ memberId: optimistic.memberId, data: optimistic })) {
        latestDetail.current = optimistic;
      }
    }
    try {
      const saved = await send();
      if (ticket.update({ memberId: saved.memberId, data: saved })) {
        latestDetail.current = saved;
        showToast({ message: toastMessage });
      }
      return true;
    } catch (error) {
      if (ticket.current()) {
        const refused = await handleError(error, ticket, rollback);
        if (refused === 'alreadyTask') return true;
      }
      return false;
    }
  };

  const savePlan = (date: string, agenda: string) => {
    const prevDate = latestDetail.current?.oneOnOne.date ?? date;
    const prevAgenda = latestDetail.current?.oneOnOne.agenda ?? agenda;
    return mutate(
      (cur) => ({ ...cur, oneOnOne: { ...cur.oneOnOne, date, agenda } }),
      (cur) => ({ ...cur, oneOnOne: { ...cur.oneOnOne, date: prevDate, agenda: prevAgenda } }),
      () => oneOnOnesApi.update(chapter.slug, member.id, id, { date, agenda }),
      words.planSavedToast,
    );
  };

  const saveNotes = (notes: string) => {
    const prevNotes = latestDetail.current?.oneOnOne.notes ?? notes;
    return mutate(
      (cur) => ({ ...cur, oneOnOne: { ...cur.oneOnOne, notes } }),
      (cur) => ({ ...cur, oneOnOne: { ...cur.oneOnOne, notes: prevNotes } }),
      () => oneOnOnesApi.update(chapter.slug, member.id, id, { notes }),
      words.notesSavedToast,
    );
  };

  const addActionItem = (itemId: string, textValue: string) => {
    const optimisticItem: OneOnOneActionItem = {
      id: itemId,
      text: textValue,
      createdAt: new Date().toISOString(),
      task: null,
    };
    return mutate(
      (cur) => ({
        ...cur,
        oneOnOne: {
          ...cur.oneOnOne,
          actionItems: [...cur.oneOnOne.actionItems, optimisticItem],
        },
      }),
      (cur) => ({
        ...cur,
        oneOnOne: {
          ...cur.oneOnOne,
          actionItems: cur.oneOnOne.actionItems.filter((entry) => entry.id !== itemId),
        },
      }),
      () =>
        oneOnOnesApi.addActionItem(chapter.slug, member.id, id, { id: itemId, text: textValue }),
      words.actionAddedToast,
    );
  };

  const removeActionItem = async (item: OneOnOneActionItem) => {
    const index =
      latestDetail.current?.oneOnOne.actionItems.findIndex((entry) => entry.id === item.id) ?? -1;
    await mutate(
      (cur) => ({
        ...cur,
        oneOnOne: {
          ...cur.oneOnOne,
          actionItems: cur.oneOnOne.actionItems.filter((entry) => entry.id !== item.id),
        },
      }),
      (cur) => {
        if (cur.oneOnOne.actionItems.some((entry) => entry.id === item.id)) return cur;
        const restored = [...cur.oneOnOne.actionItems];
        const at = index >= 0 ? Math.min(index, restored.length) : restored.length;
        restored.splice(at, 0, item);
        return { ...cur, oneOnOne: { ...cur.oneOnOne, actionItems: restored } };
      },
      () => oneOnOnesApi.removeActionItem(chapter.slug, member.id, id, item.id),
      words.actionRemovedToast,
    );
  };

  const turnIntoTask = (item: OneOnOneActionItem, asked: ActionItemToTask) =>
    mutate(
      undefined,
      undefined,
      () => oneOnOnesApi.turnIntoTask(chapter.slug, member.id, id, item.id, asked),
      can(member, 'publish-tasks') ? words.taskCreatedToast : words.taskSuggestedToast,
    );

  const refusal = state.kind === 'refused' ? refusalOf(state.error) : undefined;
  const fallback =
    state.kind === 'checking' ? (
      waiting
    ) : state.kind === 'changed' ? (
      <Card className="grid grid-cols-1 gap-16">
        <BackToOneOnOnes />
        <h1 className={titleType}>{words.title}</h1>
        <MemberChanged />
      </Card>
    ) : state.kind === 'refused' ? (
      <Card className="grid grid-cols-1 gap-16">
        <BackToOneOnOnes />
        <h1 className={titleType}>{refusal === 'not-found' ? words.notFoundTitle : words.title}</h1>
        {refusal === 'signed-out' ? (
          <MemberChanged error={state.error} />
        ) : refusal === 'not-found' ? (
          <p className="text-body-sm text-ink-soft">{words.notFoundSays}</p>
        ) : (
          <NotLoaded says={words.detailFailed} retry={guard.check} announce />
        )}
      </Card>
    ) : null;

  return (
    <VerifiedPanel
      key={member.id}
      data={detail}
      ticket={guard.ticket}
      keepsSheets
      recovery={state.kind === 'changed' || state.kind === 'refused'}
      fallback={fallback}
    >
      {(loaded) => (
        <div className="grid grid-cols-1 gap-24">
          <OneOnOneSharedCards loaded={loaded} onSavePlan={savePlan} onSaveNotes={saveNotes} />
          <OneOnOneActionItems
            chapterSlug={chapter.slug}
            oneOnOne={loaded.oneOnOne}
            onAdd={addActionItem}
            onRemove={removeActionItem}
            onTurnIntoTask={turnIntoTask}
          />
        </div>
      )}
    </VerifiedPanel>
  );
}
