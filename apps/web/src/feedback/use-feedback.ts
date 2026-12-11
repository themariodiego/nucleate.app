import type { NewFeedback, OwnFeedbackItem, OwnFeedbackList } from '@nucleate/shared/feedback';
import { useCallback, useRef, useState } from 'react';
import { memberChanged, requiresAccessCheck, responseStatus, wasAnswered } from '../api';
import { feedbackWords as words } from '../text/feedback';
import { useToast } from '../ui/toast';
import { useTabMember } from '../use-tab-member';
import { feedbackApi } from './feedback-api';

export type FeedbackRow = OwnFeedbackItem & { pending: boolean };

/**
 * Loads the verified tab member's own past feedback and manages optimistic submission with
 * rollback (story 10.1; NF7). Collection GET 403/404 refusals go through `guard.deny`, while
 * write 403/404 refusals report through `ticket.report(error)`, roll back, and refresh.
 */
export function useFeedback(chapter: string, memberId: string) {
  const showToast = useToast();
  const read = useCallback(
    (slug: string, expected: string) => feedbackApi.read(slug, expected),
    [],
  );
  const { state, guard } = useTabMember(chapter, memberId, read, undefined, true);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [optimistic, setOptimistic] = useState<OwnFeedbackItem>();
  const latestRefresh = useRef(0);

  const refresh = () => {
    const ticket = guard.ticket();
    if (!ticket) {
      if (guard.snapshot().kind === 'checking') guard.check();
      return;
    }
    const order = ++latestRefresh.current;
    void read(chapter, memberId).then(
      (answer) => {
        if (order === latestRefresh.current) ticket.update(answer);
      },
      (error: unknown) => {
        if (order === latestRefresh.current && ticket.current() && requiresAccessCheck(error)) {
          guard.deny(error);
        }
      },
    );
  };

  const merge = (data: OwnFeedbackList): FeedbackRow[] => {
    const base = optimistic ? [optimistic, ...data.items] : data.items;
    return base.map((item) => ({ ...item, pending: optimistic?.id === item.id }));
  };

  async function send(asked: NewFeedback, clearDraft: (clientId: string) => void) {
    const ticket = guard.ticket();
    if (!ticket || sendingRef.current) return;
    sendingRef.current = true;
    const order = ++latestRefresh.current;
    setSending(true);
    setOptimistic({
      id: `pending:${asked.clientId}`,
      kind: asked.kind,
      body: asked.body,
      page: asked.page,
      appVersion: asked.appVersion,
      status: 'new',
      reply: null,
      repliedAt: null,
      shareNameWithMaintainers: asked.shareNameWithMaintainers,
      createdAt: new Date().toISOString(),
    });
    try {
      const answer = await feedbackApi.send(chapter, memberId, asked);
      clearDraft(asked.clientId);
      setOptimistic(undefined);
      if (order === latestRefresh.current) {
        if (ticket.update(answer)) showToast({ message: words.sent });
      } else if (ticket.current()) {
        showToast({ message: words.sent });
        refresh();
      }
    } catch (error) {
      setOptimistic(undefined);
      if (!ticket.current()) return;
      if (memberChanged(error) || responseStatus(error) === 401) {
        guard.deny(error);
        return;
      }
      if (responseStatus(error) === 403 || responseStatus(error) === 404) {
        ticket.report(error);
        showToast({ message: words.notSent });
        refresh();
        return;
      }
      const refused = await feedbackApi.refused(error);
      if (refused === 'changed') {
        clearDraft(asked.clientId);
        showToast({ message: words.sentBefore });
        refresh();
      } else {
        const answered = wasAnswered(error);
        showToast({ message: answered ? words.notSent : words.noAnswer });
        if (!answered) refresh();
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  return { state, guard, sending, merge, send };
}
