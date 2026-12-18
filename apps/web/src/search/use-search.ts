import { searchLimits, type SearchResults } from '@nucleate/shared/search';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { useTabMember } from '../use-tab-member';
import { searchApi } from './search-api';

const debounceMs = 150;

export type SearchStatus = 'idle' | 'loading' | 'ready' | 'error';

const clampQuery = (raw: string) => raw.slice(0, searchLimits.maxQuery);

const emptyResults = (memberId: string, timeZone: string): SearchResults => ({
  memberId,
  timeZone,
  tasks: [],
  playbooks: [],
  events: [],
  people: [],
  more: { tasks: false, playbooks: false, events: false, people: false },
});

/**
 * Coordinates chapter-wide search with `useTabMember` tab-return verification, abortable debounced
 * queries, pre-flight ticket binding, query length clamping, and external `?q=` route sync.
 */
export function useSearch(chapter: string, memberId: string, initialQuery: string) {
  const navigate = useNavigate();
  const [query, setQuery] = useState(() => clampQuery(initialQuery));
  const [status, setStatus] = useState<SearchStatus>(() =>
    clampQuery(initialQuery).trim() ? 'ready' : 'idle',
  );
  const queryRef = useRef(query);
  const lastUrlQueryRef = useRef(clampQuery(initialQuery).trim());
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const abortRef = useRef<AbortController | undefined>(undefined);
  const orderRef = useRef(0);

  const cancelPending = useCallback(() => {
    if (timerRef.current !== undefined) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = undefined;
    }
    orderRef.current += 1;
  }, []);

  const beforeCover = useCallback(() => {
    cancelPending();
    setStatus(queryRef.current.trim() ? 'ready' : 'idle');
  }, [cancelPending]);

  const read = useCallback(async (slug: string, expected: string, current: () => boolean) => {
    const trimmed = clampQuery(queryRef.current).trim();
    const answer = await searchApi.search(slug, trimmed, expected);
    if (current()) setStatus(trimmed ? 'ready' : 'idle');
    return answer;
  }, []);

  const { state, guard } = useTabMember(chapter, memberId, read, beforeCover, true);
  const readyData: SearchResults | undefined = state.kind === 'ready' ? state.data : undefined;

  useEffect(() => cancelPending, [cancelPending]);

  const syncUrl = useCallback(
    (trimmed: string) => {
      lastUrlQueryRef.current = trimmed;
      void navigate({
        to: '/$chapter/search',
        params: { chapter },
        search: trimmed ? { q: trimmed } : {},
        replace: true,
        resetScroll: false,
      });
    },
    [chapter, navigate],
  );

  const execute = useCallback(
    (raw: string, immediate: boolean, updateUrl = true) => {
      cancelPending();
      const trimmed = clampQuery(raw).trim();
      const order = orderRef.current;

      if (!trimmed) {
        setStatus('idle');
        if (updateUrl) syncUrl('');
        const ticket = guard.ticket();
        if (ticket?.current()) {
          const zone = readyData?.timeZone ?? 'UTC';
          ticket.update({ memberId, data: emptyResults(memberId, zone) });
        }
        return;
      }

      const ticket = guard.ticket();
      if (!ticket?.current()) return;

      setStatus('loading');

      const fire = () => {
        timerRef.current = undefined;
        if (order !== orderRef.current || !ticket.current()) return;
        if (updateUrl) syncUrl(trimmed);
        const controller = new AbortController();
        abortRef.current = controller;
        void searchApi.search(chapter, trimmed, memberId, controller.signal).then(
          (answer) => {
            if (order !== orderRef.current || controller.signal.aborted || !ticket.current()) {
              return;
            }
            abortRef.current = undefined;
            if (ticket.update(answer)) setStatus('ready');
          },
          (error: unknown) => {
            if (order !== orderRef.current || controller.signal.aborted || !ticket.current()) {
              return;
            }
            abortRef.current = undefined;
            if (requiresAccessCheck(error)) {
              guard.deny(error);
              return;
            }
            setStatus('error');
          },
        );
      };

      if (immediate) fire();
      else timerRef.current = setTimeout(fire, debounceMs);
    },
    [cancelPending, chapter, guard, memberId, readyData?.timeZone, syncUrl],
  );

  // Sync external route navigations (e.g. clicking Search in the top bar/palette or Back/Forward)
  // and normalize overly long `?q=` links cleanly to the clamped query.
  useEffect(() => {
    const clamped = clampQuery(initialQuery);
    const trimmed = clamped.trim();
    if (initialQuery.length > searchLimits.maxQuery && state.kind === 'ready') {
      syncUrl(trimmed);
    }
    if (trimmed === lastUrlQueryRef.current) return;
    lastUrlQueryRef.current = trimmed;
    queryRef.current = clamped;
    setQuery(clamped);
    if (state.kind === 'ready') execute(clamped, true, false);
    else setStatus(trimmed ? 'ready' : 'idle');
  }, [execute, initialQuery, state.kind, syncUrl]);

  const setSearchQuery = (next: string) => {
    const clamped = clampQuery(next);
    queryRef.current = clamped;
    setQuery(clamped);
    execute(clamped, false);
  };

  const submit = () => {
    execute(queryRef.current, true);
  };

  const clear = () => {
    queryRef.current = '';
    setQuery('');
    execute('', true);
  };

  return { query, status, state, readyData, guard, setSearchQuery, submit, clear };
}
