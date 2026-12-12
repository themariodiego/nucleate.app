import { can, dayOf, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import {
  feedbackLimits,
  normalizeFeedbackPage,
  type OwnFeedbackItem,
} from '@nucleate/shared/feedback';
import { useLocation } from '@tanstack/react-router';
import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { refusalOf } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { feedbackWords as words, text } from '../text';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { keyboardIsOnPage } from '../ui/keyboard';
import { useLeaveGuard } from '../ui/leave-guard';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { Segmented, tabId } from '../ui/segmented';
import { waitingBlock, waitingButton, waitingLine } from '../ui/skeleton';
import { Tag } from '../ui/tag';
import { VerifiedPanel } from '../ui/verified-panel';
import { FeedbackForm } from './feedback-form';
import { FeedbackInbox } from './feedback-inbox';
import { useFeedback } from './use-feedback';
import { useFeedbackInbox } from './use-feedback-inbox';

const titleType = 'w-fit max-w-full text-title sm:text-title-lg';

const waitingPill = (said: string) => (
  <span className="inline-flex h-control-dense items-center rounded-control bg-line px-16 text-body-sm">
    <span className="invisible">{said}</span>
  </span>
);

const waitingOwn: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-16">
        <div className="grid grid-cols-1 gap-8">
          {waitingLine(words.form.kind, 'text-body-sm')}
          <div className="flex flex-wrap gap-8">
            {waitingPill(words.form.kinds.problem.name)}
            {waitingPill(words.form.kinds.idea.name)}
            {waitingPill(words.form.kinds.praise.name)}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-8">
          {waitingLine(words.form.message, 'text-body-sm')}
          {waitingBlock('min-h-96 rounded-field')}
          {waitingLine(words.form.messageHint(feedbackLimits.body), 'text-body-sm')}
        </div>
        <div className="grid w-fit max-w-full grid-cols-1 gap-4 rounded-field border border-line bg-canvas px-16 py-12 text-body-sm">
          {waitingLine(words.attachedTitle, 'text-caption')}
          {waitingLine(`${words.pageLabel} /chapter/feedback  ${words.versionLabel} 0.1.0`)}
        </div>
        <div className="grid grid-cols-1 gap-4">
          {waitingLine(words.form.shareName)}
          {waitingLine(words.form.shareNameHint)}
        </div>
        <div className="grid justify-items-start pt-4">{waitingButton(words.form.submit)}</div>
      </div>
      <div className="grid grid-cols-1 gap-16 border-t border-line pt-24">
        {waitingLine(words.historyTitle, 'text-title-sm')}
        {waitingLine(words.none)}
      </div>
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

const waitingTag = (said: string) => (
  <span className="inline-block rounded-control bg-line px-8 py-4 text-body-sm">
    <span className="invisible">{said}</span>
  </span>
);

const waitingDenseButton = (said: string) => (
  <span className="inline-flex h-control-dense items-center rounded-control bg-line px-24 text-body">
    <span className="invisible">{said}</span>
  </span>
);

const waitingInbox: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-12">
      <div className="flex flex-wrap items-center gap-8">
        {waitingTag(words.kinds.idea)}
        {waitingTag(words.statuses.new)}
        {waitingLine(`${words.inbox.senderFallback} · 12 Dec 12:00`)}
      </div>
      {waitingLine(words.inbox.empty, 'text-body leading-reading')}
      {waitingLine(words.itemMeta('/chapter/feedback', '0.1.0'))}
      <div className="flex flex-wrap items-center gap-8">
        {waitingDenseButton(words.inbox.update)}
      </div>
      <div className="grid justify-items-start gap-4">
        {waitingDenseButton(words.inbox.pass)}
        {waitingLine(words.inbox.shareOmitted)}
      </div>
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

function FeedbackHistoryItem({ item, timeZone }: { item: OwnFeedbackItem; timeZone: string }) {
  const at = new Date(item.createdAt);
  const when = text.when(dayOf(at, timeZone), timeOfDay(at, timeZone));
  return (
    <li className="grid grid-cols-1 gap-8 py-16 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-8">
        <Tag>{words.kinds[item.kind]}</Tag>
        <Tag>{words.statuses[item.status]}</Tag>
        <time dateTime={item.createdAt} className="text-body-sm text-ink-soft">
          {when}
        </time>
      </div>
      <p className="w-fit max-w-full whitespace-pre-wrap wrap-anywhere text-body leading-reading">
        {item.body}
      </p>
      <p className="w-fit max-w-full wrap-anywhere text-body-sm text-ink-soft">
        {words.itemMeta(item.page, item.appVersion)}
      </p>
      {item.reply && (
        <div className="grid grid-cols-1 gap-4 rounded-field border border-line bg-canvas px-16 py-12">
          <p className="text-caption text-ink-soft">{words.replyLabel}</p>
          <p className="w-fit max-w-full whitespace-pre-wrap wrap-anywhere text-body-sm leading-reading">
            {item.reply}
          </p>
        </div>
      )}
    </li>
  );
}

function MemberFeedbackPanel({
  attachedPage,
  onBusyChange,
  headingNode,
}: {
  attachedPage: string;
  onBusyChange: (busy: boolean) => void;
  headingNode: React.RefObject<HTMLHeadingElement | null>;
}) {
  const { chapter, member } = useMe();
  const pendingRetry = useRef(false);
  const historyHeadingId = useId();
  const { state, guard, sending, merge, send } = useFeedback(chapter.slug, member.id);
  const readyData = state.kind === 'ready' ? state.data : undefined;
  const refusal = state.kind === 'refused' ? refusalOf(state.error) : undefined;
  const recovery = state.kind === 'changed' || state.kind === 'refused';

  useLayoutEffect(() => {
    onBusyChange(state.kind === 'checking');
  }, [onBusyChange, state.kind]);

  useLayoutEffect(() => {
    if (recovery && pendingRetry.current) pendingRetry.current = false;
  }, [recovery]);

  const retry = useCallback(() => {
    pendingRetry.current = true;
    guard.check();
  }, [guard]);

  const onAttach = useCallback(() => {
    if (!pendingRetry.current) return;
    pendingRetry.current = false;
    if (keyboardIsOnPage() && !document.hidden) {
      headingNode.current?.focus({ preventScroll: true });
    }
  }, [headingNode]);

  const fallback =
    state.kind === 'checking' ? (
      waitingOwn
    ) : state.kind === 'changed' ? (
      <MemberChanged />
    ) : state.kind === 'refused' ? (
      refusal === 'signed-out' ? (
        <MemberChanged error={state.error} />
      ) : (
        <NotLoaded says={words.failed} retry={retry} announce />
      )
    ) : null;

  return (
    <VerifiedPanel
      key={`own:${member.id}`}
      ticket={guard.ticket}
      data={readyData}
      recovery={recovery}
      onAttach={onAttach}
      fallback={fallback}
    >
      {(data) => {
        const items = merge(data);
        const zone = timeZoneOrDevice(member.timeZone ?? data.timeZone);
        return (
          <div className="grid grid-cols-1 gap-24">
            {can(member, 'send-feedback') && (
              <FeedbackForm
                chapter={chapter.slug}
                memberId={member.id}
                attachedPage={attachedPage}
                appVersion={__APP_VERSION__}
                sending={sending}
                onSend={(asked, clearDraft) => {
                  void send(asked, clearDraft);
                }}
              />
            )}
            <section
              aria-labelledby={historyHeadingId}
              className="grid grid-cols-1 gap-16 border-t border-line pt-24"
            >
              <h2 id={historyHeadingId} className="text-title-sm">
                {words.historyTitle}
              </h2>
              {items.length === 0 ? (
                <EmptyState>{words.none}</EmptyState>
              ) : (
                <ul
                  aria-label={words.historyList}
                  className="grid grid-cols-1 divide-y divide-line"
                >
                  {items.map((item) => (
                    <FeedbackHistoryItem key={item.id} item={item} timeZone={zone} />
                  ))}
                </ul>
              )}
            </section>
          </div>
        );
      }}
    </VerifiedPanel>
  );
}

function LeadFeedbackInboxPanel({
  onBusyChange,
  headingNode,
}: {
  onBusyChange: (busy: boolean) => void;
  headingNode: React.RefObject<HTMLHeadingElement | null>;
}) {
  const { chapter, member } = useMe();
  const pendingRetry = useRef(false);
  const dirtyIds = useRef<Set<string>>(new Set());
  const { state, guard, savingIds, passingIds, merge, save, pass } = useFeedbackInbox(
    chapter.slug,
    member.id,
  );
  const readyData = state.kind === 'ready' ? state.data : undefined;
  const refusal = state.kind === 'refused' ? refusalOf(state.error) : undefined;
  const recovery = state.kind === 'changed' || state.kind === 'refused';

  const onDirtyChange = useCallback((id: string, dirty: boolean) => {
    if (dirty) dirtyIds.current.add(id);
    else dirtyIds.current.delete(id);
  }, []);

  const leaveGuard = useLeaveGuard(() => Boolean(guard.ticket()) && dirtyIds.current.size > 0);

  useLayoutEffect(() => {
    onBusyChange(state.kind === 'checking');
  }, [onBusyChange, state.kind]);

  useLayoutEffect(() => {
    if (recovery && pendingRetry.current) pendingRetry.current = false;
  }, [recovery]);

  const retry = useCallback(() => {
    pendingRetry.current = true;
    guard.check();
  }, [guard]);

  const onAttach = useCallback(() => {
    if (!pendingRetry.current) return;
    pendingRetry.current = false;
    if (keyboardIsOnPage() && !document.hidden) {
      headingNode.current?.focus({ preventScroll: true });
    }
  }, [headingNode]);

  const fallback =
    state.kind === 'checking' ? (
      waitingInbox
    ) : state.kind === 'changed' ? (
      <MemberChanged />
    ) : state.kind === 'refused' ? (
      refusal === 'signed-out' ? (
        <MemberChanged error={state.error} />
      ) : (
        <NotLoaded says={words.failed} retry={retry} announce />
      )
    ) : null;

  return (
    <>
      <VerifiedPanel
        key={`inbox:${member.id}`}
        ticket={guard.ticket}
        data={readyData}
        recovery={recovery}
        onAttach={onAttach}
        fallback={fallback}
      >
        {(data) => (
          <FeedbackInbox
            items={merge(data)}
            timeZone={timeZoneOrDevice(member.timeZone ?? data.timeZone)}
            savingIds={savingIds}
            passingIds={passingIds}
            onDirtyChange={onDirtyChange}
            onSave={save}
            onPass={pass}
          />
        )}
      </VerifiedPanel>
      {leaveGuard}
    </>
  );
}

const tabChoices = [
  { id: 'inbox', name: words.tabs.inbox },
  { id: 'mine', name: words.tabs.mine },
] as const;
type FeedbackTab = (typeof tabChoices)[number]['id'];

/**
 * `/<chapter>/feedback`: send problem, idea or praise with the current page and app version
 * attached automatically, review own past feedback (story 10.1), and for leads triage the
 * chapter's feedback inbox and pass items to maintainers (story 10.2; R22).
 */
export function FeedbackScreen({ from }: { from?: string | undefined }) {
  const { member } = useMe();
  const { ref: titleRef, tabIndex: titleTabIndex } = useTitleTakesKeyboard();
  const headingNode = useRef<HTMLHeadingElement | null>(null);
  const tabsId = useId();
  const pathname = useLocation({ select: (location) => location.pathname });
  const attachedPage = normalizeFeedbackPage(from, pathname);
  const isLead = can(member, 'handle-feedback');
  const [tab, setTab] = useState<FeedbackTab>('inbox');
  const [mineOpened, setMineOpened] = useState(false);
  const [inboxBusy, setInboxBusy] = useState(true);
  const [mineBusy, setMineBusy] = useState(true);
  const activeTab: FeedbackTab = isLead ? tab : 'mine';
  const busy = activeTab === 'inbox' ? inboxBusy : mineBusy;

  const chooseTab = useCallback((next: FeedbackTab) => {
    setTab(next);
    if (next === 'mine') setMineOpened(true);
  }, []);

  const headingRef = useCallback(
    (node: HTMLHeadingElement | null) => {
      headingNode.current = node;
      titleRef(node);
    },
    [titleRef],
  );

  return (
    <Card aria-busy={busy || undefined} className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h1 ref={headingRef} tabIndex={titleTabIndex ?? -1} className={titleType}>
          {words.title}
        </h1>
        <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
      </div>
      {isLead && (
        <Segmented
          label={words.tabs.label}
          id={tabsId}
          choices={tabChoices}
          chosen={activeTab}
          onChoose={chooseTab}
        />
      )}
      {isLead ? (
        <>
          <div
            role="tabpanel"
            aria-labelledby={tabId(tabsId, 'inbox')}
            hidden={activeTab !== 'inbox'}
          >
            <LeadFeedbackInboxPanel onBusyChange={setInboxBusy} headingNode={headingNode} />
          </div>
          {mineOpened && (
            <div
              role="tabpanel"
              aria-labelledby={tabId(tabsId, 'mine')}
              hidden={activeTab !== 'mine'}
            >
              <MemberFeedbackPanel
                attachedPage={attachedPage}
                onBusyChange={setMineBusy}
                headingNode={headingNode}
              />
            </div>
          )}
        </>
      ) : (
        <MemberFeedbackPanel
          attachedPage={attachedPage}
          onBusyChange={setMineBusy}
          headingNode={headingNode}
        />
      )}
    </Card>
  );
}
