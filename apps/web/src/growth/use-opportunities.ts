import type { NewOpportunity, Opportunities, Opportunity } from '@nucleate/shared';
import { useCallback, useRef, useState } from 'react';
import { memberChanged, responseStatus, wasAnswered } from '../api';
import { opportunityWords as words } from '../text';
import { useToast } from '../ui/toast';
import { useTabMember } from '../use-tab-member';
import { opportunitiesApi } from './opportunities-api';

interface Actor {
  id: string;
  name: string;
  photo: string | null;
}

/**
 * Loads open opportunities for the verified tab member and manages optimistic post/save/unsave
 * mutations with rollback. Object-scoped 403/404 refusals report through `ticket.report(error)`
 * and refresh rather than calling `guard.deny(error)`.
 */
export function useOpportunities(chapter: string, member: Actor) {
  const showToast = useToast();
  const read = useCallback(
    (slug: string, expected: string) => opportunitiesApi.read(slug, expected),
    [],
  );
  const { state, guard } = useTabMember(chapter, member.id, read, undefined, true);
  const [posting, setPosting] = useState(false);
  const [optimisticPost, setOptimisticPost] = useState<Opportunity>();
  const [optimisticSaves, setOptimisticSaves] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [pendingSaves, setPendingSaves] = useState<ReadonlySet<string>>(new Set());
  const latestRefresh = useRef(0);

  const refresh = () => {
    const ticket = guard.ticket();
    if (!ticket) {
      if (guard.snapshot().kind === 'checking') guard.check();
      return;
    }
    const order = ++latestRefresh.current;
    void read(chapter, member.id).then(
      (answer) => {
        if (order === latestRefresh.current) ticket.update(answer);
      },
      (error: unknown) => {
        if (order !== latestRefresh.current || !ticket.current()) return;
        if (memberChanged(error) || responseStatus(error) === 401) guard.deny(error);
        else if (responseStatus(error) === 403 || responseStatus(error) === 404)
          ticket.report(error);
      },
    );
  };

  const handleWriteError = (
    error: unknown,
    ticket: NonNullable<ReturnType<typeof guard.ticket>>,
  ) => {
    if (memberChanged(error) || responseStatus(error) === 401) {
      guard.deny(error);
      return true;
    }
    if (responseStatus(error) === 403 || responseStatus(error) === 404) {
      ticket.report(error);
      showToast({ message: words.notSaved });
      refresh();
      return true;
    }
    return false;
  };

  const merge = (data: Opportunities): Opportunity[] => {
    const base =
      optimisticPost && !data.opportunities.some((one) => one.id === optimisticPost.id)
        ? [optimisticPost, ...data.opportunities]
        : data.opportunities;
    return base.map((item) => {
      const override = optimisticSaves.get(item.id);
      return override === undefined ? item : { ...item, saved: override };
    });
  };

  async function post(asked: NewOpportunity, clearDraft: (id: string) => void) {
    const ticket = guard.ticket();
    if (!ticket || posting) return;
    setPosting(true);
    setOptimisticPost({
      ...asked,
      postedBy: { id: member.id, name: member.name, photo: member.photo },
      createdAt: new Date().toISOString(),
      saved: false,
    });
    try {
      const answer = await opportunitiesApi.post(chapter, member.id, asked);
      clearDraft(asked.id);
      setOptimisticPost(undefined);
      if (ticket.update(answer)) showToast({ message: words.posted });
    } catch (error) {
      setOptimisticPost(undefined);
      if (!ticket.current() || handleWriteError(error, ticket)) return;
      const refused = await opportunitiesApi.refused(error);
      if (refused === 'changed') {
        clearDraft(asked.id);
        showToast({ message: words.postedBefore });
        refresh();
      } else if (refused === 'past') {
        showToast({ message: words.closingPast });
      } else {
        const answered = wasAnswered(error);
        showToast({ message: answered ? words.notSaved : words.noAnswer });
        if (!answered) refresh();
      }
    } finally {
      setPosting(false);
    }
  }

  async function toggleSave(item: Opportunity) {
    const ticket = guard.ticket();
    if (!ticket || pendingSaves.has(item.id)) return;
    const nextSaved = !item.saved;
    setOptimisticSaves((prev) => new Map(prev).set(item.id, nextSaved));
    setPendingSaves((prev) => new Set(prev).add(item.id));
    try {
      const answer = await opportunitiesApi.setSaved(chapter, member.id, item.id, nextSaved);
      setOptimisticSaves((prev) => {
        const next = new Map(prev);
        next.delete(item.id);
        return next;
      });
      if (ticket.update(answer)) {
        showToast({ message: nextSaved ? words.savedToast : words.unsavedToast });
      }
    } catch (error) {
      setOptimisticSaves((prev) => {
        const next = new Map(prev);
        next.delete(item.id);
        return next;
      });
      if (!ticket.current() || handleWriteError(error, ticket)) return;
      const answered = wasAnswered(error);
      showToast({ message: answered ? words.notSaved : words.noAnswer });
      if (!answered) refresh();
    } finally {
      setPendingSaves((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  }

  return { state, guard, posting, pendingSaves, merge, post, toggleSave };
}
