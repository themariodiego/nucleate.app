import { searchLimits, type SearchResults } from '@nucleate/shared/search';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { searchWords as words } from '../text/search';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { Field } from '../ui/field';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { searchApi } from './search-api';
import { SearchResultGroups } from './search-results';

const debounceMs = 150;

const emptyResults = (memberId: string, timeZone: string): SearchResults => ({
  memberId,
  timeZone,
  tasks: [],
  playbooks: [],
  events: [],
  people: [],
  more: { tasks: false, playbooks: false, events: false, people: false },
});

const searchingCard = (
  <Card aria-busy="true" className="grid grid-cols-1 gap-16">
    <div aria-hidden className="grid grid-cols-1 gap-16">
      {waitingLine(words.groups.tasks, 'text-title-sm')}
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.fieldLabel)}
        {waitingLine(words.placeholder, 'text-body-sm')}
      </div>
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.idle)}
        {waitingLine(words.searching, 'text-body-sm')}
      </div>
    </div>
    <span className="sr-only">{words.searching}</span>
  </Card>
);

const fieldWaiting = (
  <div aria-busy="true" className="grid grid-cols-1 gap-8">
    <div aria-hidden className="grid grid-cols-1 gap-8">
      {waitingLine(words.fieldLabel, 'text-body-sm')}
      {waitingBlock('h-control')}
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </div>
);

function countSummary(results: SearchResults): { total: number; groups: number } {
  const counts = [
    results.tasks.length,
    results.playbooks.length,
    results.events.length,
    results.people.length,
  ];
  return {
    total: counts.reduce((sum, n) => sum + n, 0),
    groups: counts.filter((n) => n > 0).length,
  };
}

/**
 * `/<chapter>/search`: chapter-wide search across tasks, playbooks, events and people from one
 * search box (story 4.5; N9). Uses `useTabMember` and `VerifiedPanel` so results stay off-document
 * while the tab is covered or unverified, and cancels stale requests as the member types.
 */
export function SearchScreen({ initialQuery = '' }: { initialQuery?: string }) {
  const { chapter, member } = useMe();
  const navigate = useNavigate();
  const heading = useTitleTakesKeyboard();

  const [query, setQuery] = useState(initialQuery);
  const queryRef = useRef(query);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    initialQuery.trim() ? 'ready' : 'idle',
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const abortRef = useRef<AbortController | undefined>(undefined);
  const orderRef = useRef(0);

  const read = useCallback(
    (slug: string, expected: string) => searchApi.search(slug, queryRef.current.trim(), expected),
    [],
  );
  const { state, guard } = useTabMember(chapter.slug, member.id, read, undefined, true);
  const readyData: SearchResults | undefined = state.kind === 'ready' ? state.data : undefined;

  const cancelPending = useCallback(() => {
    if (timerRef.current !== undefined) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = undefined;
    }
  }, []);

  useEffect(() => cancelPending, [cancelPending]);

  const syncUrl = useCallback(
    (trimmed: string) => {
      void navigate({
        to: '/$chapter/search',
        params: { chapter: chapter.slug },
        search: trimmed ? { q: trimmed } : {},
        replace: true,
        resetScroll: false,
      });
    },
    [chapter.slug, navigate],
  );

  const executeSearch = useCallback(
    (raw: string, immediate: boolean) => {
      cancelPending();
      const trimmed = raw.trim();
      const order = ++orderRef.current;

      if (!trimmed) {
        setStatus('idle');
        syncUrl('');
        const ticket = guard.ticket();
        if (ticket) {
          const zone = readyData?.timeZone ?? 'UTC';
          ticket.update({ memberId: member.id, data: emptyResults(member.id, zone) });
        }
        return;
      }

      setStatus('loading');

      const fire = () => {
        timerRef.current = undefined;
        syncUrl(trimmed);
        const controller = new AbortController();
        abortRef.current = controller;
        void searchApi.search(chapter.slug, trimmed, member.id, controller.signal).then(
          (answer) => {
            if (order !== orderRef.current || controller.signal.aborted) return;
            abortRef.current = undefined;
            const ticket = guard.ticket();
            if (ticket?.current()) {
              ticket.update(answer);
              setStatus('ready');
            }
          },
          (error: unknown) => {
            if (order !== orderRef.current || controller.signal.aborted) return;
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
    [cancelPending, chapter.slug, guard, member.id, readyData?.timeZone, syncUrl],
  );

  const handleChange = (next: string) => {
    queryRef.current = next;
    setQuery(next);
    executeSearch(next, false);
  };

  const handleClear = () => {
    queryRef.current = '';
    setQuery('');
    executeSearch('', true);
    inputRef.current?.focus();
  };

  const handleRetry = () => {
    executeSearch(queryRef.current, true);
  };

  const renderResults = (data: SearchResults) => {
    const trimmed = query.trim();
    if (!trimmed) {
      return (
        <Card>
          <EmptyState>{words.idle}</EmptyState>
        </Card>
      );
    }
    if (status === 'loading') return searchingCard;
    if (status === 'error') {
      return (
        <Card>
          <NotLoaded says={words.failed} retry={handleRetry} announce />
        </Card>
      );
    }
    const { total } = countSummary(data);
    if (total === 0) {
      return (
        <Card>
          <EmptyState
            action={
              <Button variant="secondary" onClick={handleClear}>
                {words.clearSearch}
              </Button>
            }
          >
            {words.noResults(trimmed)}
          </EmptyState>
        </Card>
      );
    }
    return <SearchResultGroups results={data} />;
  };

  const announcement = (data: SearchResults): string => {
    const trimmed = query.trim();
    if (!trimmed) return '';
    if (status === 'loading') return words.searching;
    if (status === 'error') return '';
    const { total, groups } = countSummary(data);
    if (total === 0) return words.noMatches;
    return words.summary(total, groups);
  };

  return (
    <div className="grid grid-cols-1 gap-16">
      <Card className="grid grid-cols-1 gap-16">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...heading} className="w-fit max-w-full text-title sm:text-title-lg">
            {words.title}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.whatFor(chapter.name)}</p>
        </div>

        <VerifiedPanel
          key={member.id}
          ticket={guard.ticket}
          data={readyData}
          fallback={state.kind === 'checking' ? fieldWaiting : null}
        >
          {(data) => (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                executeSearch(queryRef.current, true);
              }}
              className="grid grid-cols-1 gap-12"
            >
              <div className="flex flex-wrap items-end gap-8">
                <div className="min-w-0 flex-1">
                  <Field
                    ref={inputRef}
                    type="search"
                    label={words.fieldLabel}
                    placeholder={words.placeholder}
                    maxLength={searchLimits.maxQuery}
                    autoComplete="off"
                    value={query}
                    onChange={(event) => {
                      handleChange(event.target.value);
                    }}
                  />
                </div>
                {query.length > 0 && (
                  <Button variant="quiet" onClick={handleClear}>
                    {words.clear}
                  </Button>
                )}
              </div>
              <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                {announcement(data)}
              </p>
            </form>
          )}
        </VerifiedPanel>
      </Card>

      <VerifiedPanel
        key={`${member.id}:results`}
        ticket={guard.ticket}
        data={readyData}
        fallback={state.kind === 'checking' && query.trim() ? searchingCard : null}
      >
        {(data) => <div className="grid grid-cols-1 gap-16">{renderResults(data)}</div>}
      </VerifiedPanel>

      {state.kind === 'refused' && (
        <Card>
          <NotLoaded says={words.failed} retry={guard.check} announce />
        </Card>
      )}
    </div>
  );
}
