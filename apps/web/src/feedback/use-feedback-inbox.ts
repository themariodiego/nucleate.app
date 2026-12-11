import type { HandleFeedback } from '@nucleate/shared/feedback';
import { useCallback, useRef, useState } from 'react';
import { memberChanged, requiresAccessCheck, responseStatus, wasAnswered } from '../api';
import { feedbackWords as words } from '../text';
import { useToast } from '../ui/toast';
import { useTabMember } from '../use-tab-member';
import { feedbackApi } from './feedback-api';

/**
 * Loads the chapter's lead feedback inbox (story 10.2; R22) and manages status/reply updates and
 * one-click maintainer handoffs. Object-scoped 403/404 write refusals report through
 * `ticket.report(error)`, never `guard.deny`, then refresh cleanly.
 */
export function useFeedbackInbox(chapter: string, memberId: string) {
  const showToast = useToast();
  const read = useCallback(
    (slug: string, expected: string) => feedbackApi.readInbox(slug, expected),
    [],
  );
  const { state, guard } = useTabMember(chapter, memberId, read, undefined, true);
  const [savingId, setSavingId] = useState<string>();
  const [passingId, setPassingId] = useState<string>();
  const busy = useRef<Set<string>>(new Set());
  const latestRefresh = useRef(0);

  const refresh = useCallback(() => {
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
  }, [chapter, guard, memberId, read]);

  async function save(id: string, change: HandleFeedback): Promise<boolean> {
    const ticket = guard.ticket();
    const key = `save:${id}`;
    if (!ticket || busy.current.has(key)) return false;
    busy.current.add(key);
    const order = ++latestRefresh.current;
    setSavingId(id);
    try {
      const answer = await feedbackApi.update(chapter, memberId, id, change);
      if (order === latestRefresh.current) {
        if (ticket.update(answer)) showToast({ message: words.inbox.updated });
      } else if (ticket.current()) {
        showToast({ message: words.inbox.updated });
        refresh();
      }
      return true;
    } catch (error) {
      if (!ticket.current()) return false;
      if (memberChanged(error) || responseStatus(error) === 401) {
        guard.deny(error);
        return false;
      }
      if (responseStatus(error) === 403 || responseStatus(error) === 404) {
        ticket.report(error);
        showToast({ message: words.inbox.notSaved });
        refresh();
        return false;
      }
      const answered = wasAnswered(error);
      showToast({ message: answered ? words.inbox.notSaved : words.inbox.noAnswer });
      if (!answered) refresh();
      return false;
    } finally {
      busy.current.delete(key);
      setSavingId((current) => (current === id ? undefined : current));
    }
  }

  async function pass(id: string): Promise<boolean> {
    const ticket = guard.ticket();
    const key = `pass:${id}`;
    if (!ticket || busy.current.has(key)) return false;
    busy.current.add(key);
    const order = ++latestRefresh.current;
    setPassingId(id);
    try {
      const answer = await feedbackApi.pass(chapter, memberId, id);
      if (order === latestRefresh.current) {
        if (ticket.update(answer)) showToast({ message: words.inbox.passed });
      } else if (ticket.current()) {
        showToast({ message: words.inbox.passed });
        refresh();
      }
      return true;
    } catch (error) {
      if (!ticket.current()) return false;
      if (memberChanged(error) || responseStatus(error) === 401) {
        guard.deny(error);
        return false;
      }
      if (responseStatus(error) === 403 || responseStatus(error) === 404) {
        ticket.report(error);
        showToast({ message: words.inbox.notPassed });
        refresh();
        return false;
      }
      const answered = wasAnswered(error);
      showToast({ message: answered ? words.inbox.notPassed : words.inbox.passNoAnswer });
      if (!answered) refresh();
      return false;
    } finally {
      busy.current.delete(key);
      setPassingId((current) => (current === id ? undefined : current));
    }
  }

  return { state, guard, savingId, passingId, save, pass };
}
