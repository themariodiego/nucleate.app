import { can, dayOf, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import { normalizeFeedbackPage } from '@nucleate/shared/feedback';
import { useLocation } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { refusalOf } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { feedbackWords as words } from '../text/feedback';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingButton, waitingLine } from '../ui/skeleton';
import { Tag } from '../ui/tag';
import { VerifiedPanel } from '../ui/verified-panel';
import { FeedbackForm } from './feedback-form';
import { useFeedback, type FeedbackRow } from './use-feedback';

const titleType = 'w-fit max-w-full text-title sm:text-title-lg';

const waiting: ReactNode = (
  <div aria-busy="true" className="grid grid-cols-1 gap-16">
    <Card aria-hidden className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.title, 'text-title sm:text-title-lg')}
        {waitingLine(words.whatFor)}
      </div>
      <div className="grid grid-cols-1 gap-16">
        {waitingBlock('h-control-dense rounded-control')}
        {waitingBlock('min-h-96 rounded-field')}
        <div className="grid justify-items-start">{waitingButton(words.form.submit)}</div>
      </div>
    </Card>
    <Card aria-hidden className="grid grid-cols-1 gap-16">
      {waitingLine(words.historyTitle, 'text-title-sm')}
      {waitingLine(words.none)}
    </Card>
    <span className="sr-only">{text.load.waiting}</span>
  </div>
);

function FeedbackHistoryItem({ item, timeZone }: { item: FeedbackRow; timeZone: string }) {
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
        <div className="grid grid-cols-1 gap-4 rounded-field bg-canvas px-16 py-12">
          <p className="text-caption text-ink-soft">{words.replyLabel}</p>
          <p className="w-fit max-w-full whitespace-pre-wrap wrap-anywhere text-body-sm leading-reading">
            {item.reply}
          </p>
        </div>
      )}
    </li>
  );
}

/**
 * `/<chapter>/feedback`: send problem, idea or praise with the current page and app version
 * attached automatically, and review the member's own past feedback and status (story 10.1; R22).
 */
export function FeedbackScreen({ from }: { from?: string | undefined }) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const pathname = useLocation({ select: (location) => location.pathname });
  const attachedPage = normalizeFeedbackPage(from, pathname);
  const { state, guard, sending, merge, send } = useFeedback(chapter.slug, member.id);
  const readyData = state.kind === 'ready' ? state.data : undefined;
  const refusal = state.kind === 'refused' ? refusalOf(state.error) : undefined;

  const fallback =
    state.kind === 'checking' ? (
      waiting
    ) : state.kind === 'changed' ? (
      <Card className="grid grid-cols-1 gap-16">
        <h1 {...heading} className={titleType}>
          {words.title}
        </h1>
        <MemberChanged />
      </Card>
    ) : state.kind === 'refused' ? (
      <Card className="grid grid-cols-1 gap-16">
        <h1 {...heading} className={titleType}>
          {words.title}
        </h1>
        {refusal === 'signed-out' ? (
          <MemberChanged error={state.error} />
        ) : (
          <NotLoaded says={words.failed} retry={guard.check} announce />
        )}
      </Card>
    ) : null;

  return (
    <VerifiedPanel
      key={member.id}
      ticket={guard.ticket}
      data={readyData}
      recovery={state.kind === 'changed' || state.kind === 'refused'}
      fallback={fallback}
    >
      {(data) => {
        const items = merge(data);
        const zone = timeZoneOrDevice(member.timeZone ?? data.timeZone);
        return (
          <div className="grid grid-cols-1 gap-16">
            <Card className="grid grid-cols-1 gap-24">
              <div className="grid grid-cols-1 gap-8">
                <h1 {...heading} className={titleType}>
                  {words.title}
                </h1>
                <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
              </div>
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
            </Card>
            <Card className="grid grid-cols-1 gap-16">
              <h2 className="text-title-sm">{words.historyTitle}</h2>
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
            </Card>
          </div>
        );
      }}
    </VerifiedPanel>
  );
}
