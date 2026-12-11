import { can } from '@nucleate/shared';
import type {
  ActionItemToTask,
  OneOnOneActionItem,
  OneOnOneDetail,
} from '@nucleate/shared/one-on-ones';
import { useCallback, type ReactNode } from 'react';
import { memberChanged, refusalOf, responseStatus } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { oneOnOneWords as words, text } from '../text';
import { Card } from '../ui/card';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { OneOnOneActionItems } from './one-on-one-action-items';
import { BackToOneOnOnes, OneOnOneSharedCards } from './one-on-one-shared-cards';
import { oneOnOnesApi } from './one-on-ones-api';

const titleType = 'text-title sm:text-title-lg wrap-anywhere';

const waiting: ReactNode = (
  <Card aria-busy="true" className="grid grid-cols-1 gap-16">
    <div aria-hidden className="grid grid-cols-1 gap-12">
      {waitingLine(words.withPerson('Nora Example'), 'text-title')}
      {waitingLine(words.privateNotice('Nora Example'))}
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </Card>
);

export function OneOnOneDetailScreen({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const showToast = useToast();

  const read = useCallback(
    (slug: string, expectedMember: string) => oneOnOnesApi.read(slug, expectedMember, id),
    [id],
  );
  const { state, guard } = useTabMember(chapter.slug, member.id, read);
  const detail = state.kind === 'ready' ? state.data : undefined;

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

  const handleError = async (
    error: unknown,
    ticket: NonNullable<ReturnType<typeof guard.ticket>>,
    previous: OneOnOneDetail,
  ) => {
    ticket.update({ memberId: previous.memberId, data: previous });
    if (memberChanged(error) || responseStatus(error) === 401) {
      guard.deny(error);
      return;
    }
    const status = responseStatus(error);
    if (status === 403 || status === 404) {
      ticket.report(error);
      showToast({ message: words.notSaved });
      refreshQuiet();
      return;
    }
    const refused = await oneOnOnesApi.refused(error);
    const message =
      refused === 'alreadyTask'
        ? words.alreadyTask
        : refused === 'holdLimit'
          ? words.holdLimit
          : words.notSaved;
    showToast({ message });
  };

  const mutate = async (
    optimistic: OneOnOneDetail | undefined,
    send: () => Promise<OneOnOneDetail>,
    toastMessage: string,
  ) => {
    const ticket = guard.ticket();
    if (!ticket || !detail) return false;
    const previous = detail;
    if (optimistic) ticket.update({ memberId: previous.memberId, data: optimistic });
    try {
      const saved = await send();
      if (ticket.update({ memberId: saved.memberId, data: saved })) {
        showToast({ message: toastMessage });
      }
      return true;
    } catch (error) {
      if (ticket.current()) await handleError(error, ticket, previous);
      return false;
    }
  };

  const savePlan = (date: string, agenda: string) =>
    mutate(
      detail && { ...detail, oneOnOne: { ...detail.oneOnOne, date, agenda } },
      () => oneOnOnesApi.update(chapter.slug, member.id, id, { date, agenda }),
      words.planSavedToast,
    );

  const saveNotes = (notes: string) =>
    mutate(
      detail && { ...detail, oneOnOne: { ...detail.oneOnOne, notes } },
      () => oneOnOnesApi.update(chapter.slug, member.id, id, { notes }),
      words.notesSavedToast,
    );

  const addActionItem = (textValue: string) => {
    const itemId = crypto.randomUUID();
    const optimisticItem: OneOnOneActionItem = {
      id: itemId,
      text: textValue,
      createdAt: new Date().toISOString(),
      task: null,
    };
    return mutate(
      detail && {
        ...detail,
        oneOnOne: {
          ...detail.oneOnOne,
          actionItems: [...detail.oneOnOne.actionItems, optimisticItem],
        },
      },
      () =>
        oneOnOnesApi.addActionItem(chapter.slug, member.id, id, { id: itemId, text: textValue }),
      words.actionAddedToast,
    );
  };

  const removeActionItem = async (item: OneOnOneActionItem) => {
    await mutate(
      detail && {
        ...detail,
        oneOnOne: {
          ...detail.oneOnOne,
          actionItems: detail.oneOnOne.actionItems.filter((entry) => entry.id !== item.id),
        },
      },
      () => oneOnOnesApi.removeActionItem(chapter.slug, member.id, id, item.id),
      words.actionRemovedToast,
    );
  };

  const turnIntoTask = (item: OneOnOneActionItem, asked: ActionItemToTask) =>
    mutate(
      undefined,
      () => oneOnOnesApi.turnIntoTask(chapter.slug, member.id, id, item.id, asked),
      can(member, 'publish-tasks') ? words.taskCreatedToast : words.taskSuggestedToast,
    );

  const refusal = state.kind === 'refused' ? refusalOf(state.error) : undefined;

  return (
    <>
      <VerifiedPanel
        key={member.id}
        data={detail}
        ticket={guard.ticket}
        keepsSheets
        fallback={null}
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
      {state.kind === 'checking' && waiting}
      {state.kind === 'changed' && (
        <Card className="grid grid-cols-1 gap-16">
          <BackToOneOnOnes />
          <h1 {...heading} className={titleType}>
            {words.notFoundTitle}
          </h1>
          <MemberChanged />
        </Card>
      )}
      {state.kind === 'refused' && (
        <Card className="grid grid-cols-1 gap-16">
          <BackToOneOnOnes />
          <h1 {...heading} className={titleType}>
            {refusal === 'not-found' ? words.notFoundTitle : words.title}
          </h1>
          {refusal === 'not-found' ? (
            <p className="text-body-sm text-ink-soft">{words.notFoundSays}</p>
          ) : (
            <NotLoaded says={words.detailFailed} retry={guard.check} />
          )}
        </Card>
      )}
    </>
  );
}
