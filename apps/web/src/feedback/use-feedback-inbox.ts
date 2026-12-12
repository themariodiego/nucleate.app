import type { HandleFeedback, LeadFeedbackItem, LeadFeedbackList } from '@nucleate/shared/feedback';
import { useCallback, useRef, useState } from 'react';
import { memberChanged, requiresAccessCheck, responseStatus, wasAnswered } from '../api';
import { feedbackWords as words } from '../text';
import { useToast } from '../ui/toast';
import { useTabMember } from '../use-tab-member';
import { feedbackApi } from './feedback-api';

function withId(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  if (set.has(id)) return set;
  const next = new Set(set);
  next.add(id);
  return next;
}

function withoutId(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  if (!set.has(id)) return set;
  const next = new Set(set);
  next.delete(id);
  return next;
}

function withEntry<V>(map: ReadonlyMap<string, V>, id: string, value: V): ReadonlyMap<string, V> {
  const next = new Map(map);
  next.set(id, value);
  return next;
}

function withoutKey<V>(map: ReadonlyMap<string, V>, id: string): ReadonlyMap<string, V> {
  if (!map.has(id)) return map;
  const next = new Map(map);
  next.delete(id);
  return next;
}

/**
 * Loads the chapter's lead feedback inbox (story 10.2; R22) and manages status/reply updates and
 * one-click maintainer handoffs with per-item optimistic updates and rollback on failure.
 * Object-scoped 403/404 write refusals report through `ticket.report(error)`, never `guard.deny`,
 * then refresh cleanly.
 */
export function useFeedbackInbox(chapter: string, memberId: string) {
  const showToast = useToast();
  const read = useCallback(
    (slug: string, expected: string) => feedbackApi.readInbox(slug, expected),
    [],
  );
  const { state, guard } = useTabMember(chapter, memberId, read, undefined, true);
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [passingIds, setPassingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [pendingSaves, setPendingSaves] = useState<ReadonlyMap<string, HandleFeedback>>(
    () => new Map(),
  );
  const [pendingPasses, setPendingPasses] = useState<ReadonlyMap<string, string>>(() => new Map());
  const busy = useRef<Set<string>>(new Set());
  const latestRefresh = useRef(0);

  const refresh = useCallback(
    (onSettled?: () => void) => {
      const ticket = guard.ticket();
      if (!ticket) {
        onSettled?.();
        if (guard.snapshot().kind === 'checking') guard.check();
        return;
      }
      const order = ++latestRefresh.current;
      void read(chapter, memberId).then(
        (answer) => {
          onSettled?.();
          if (order === latestRefresh.current) ticket.update(answer);
        },
        (error: unknown) => {
          onSettled?.();
          if (order === latestRefresh.current && ticket.current() && requiresAccessCheck(error)) {
            guard.deny(error);
          }
        },
      );
    },
    [chapter, guard, memberId, read],
  );

  const merge = useCallback(
    (data: LeadFeedbackList): LeadFeedbackItem[] => {
      if (pendingSaves.size === 0 && pendingPasses.size === 0) return data.items;
      return data.items.map((item) => {
        const saved = pendingSaves.get(item.id);
        const passed = pendingPasses.get(item.id);
        if (!saved && !passed) return item;
        return {
          ...item,
          ...(saved ? { status: saved.status, reply: saved.reply } : {}),
          ...(passed && !item.passedToMaintainersAt ? { passedToMaintainersAt: passed } : {}),
        };
      });
    },
    [pendingSaves, pendingPasses],
  );

  async function save(id: string, change: HandleFeedback): Promise<boolean> {
    const ticket = guard.ticket();
    const key = `save:${id}`;
    if (!ticket || busy.current.has(key)) return false;
    busy.current.add(key);
    const order = ++latestRefresh.current;
    setSavingIds((current) => withId(current, id));
    setPendingSaves((current) => withEntry(current, id, change));
    const rollback = () => {
      setPendingSaves((current) => withoutKey(current, id));
    };
    try {
      const answer = await feedbackApi.update(chapter, memberId, id, change);
      if (order === latestRefresh.current) {
        rollback();
        if (ticket.update(answer)) showToast({ message: words.inbox.updated });
      } else if (ticket.current()) {
        showToast({ message: words.inbox.updated });
        refresh(rollback);
      } else {
        rollback();
      }
      return true;
    } catch (error) {
      rollback();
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
      setSavingIds((current) => withoutId(current, id));
    }
  }

  async function pass(id: string): Promise<boolean> {
    const ticket = guard.ticket();
    const key = `pass:${id}`;
    if (!ticket || busy.current.has(key)) return false;
    busy.current.add(key);
    const order = ++latestRefresh.current;
    setPassingIds((current) => withId(current, id));
    setPendingPasses((current) => withEntry(current, id, new Date().toISOString()));
    const rollback = () => {
      setPendingPasses((current) => withoutKey(current, id));
    };
    try {
      const answer = await feedbackApi.pass(chapter, memberId, id);
      if (order === latestRefresh.current) {
        rollback();
        if (ticket.update(answer)) showToast({ message: words.inbox.passed });
      } else if (ticket.current()) {
        showToast({ message: words.inbox.passed });
        refresh(rollback);
      } else {
        rollback();
      }
      return true;
    } catch (error) {
      rollback();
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
      setPassingIds((current) => withoutId(current, id));
    }
  }

  return { state, guard, savingIds, passingIds, merge, save, pass };
}
