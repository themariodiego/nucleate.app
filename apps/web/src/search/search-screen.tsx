import { searchLimits, type SearchResults } from '@nucleate/shared/search';
import { useRef } from 'react';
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
import { SearchResultGroups } from './search-results';
import { useSearch, type SearchStatus } from './use-search';

const fieldWaiting = (
  <div aria-busy="true" className="grid grid-cols-1 gap-8">
    <div aria-hidden className="grid grid-cols-1 gap-8">
      {waitingLine(words.fieldLabel, 'text-body-sm')}
      {waitingBlock('h-control rounded-field')}
      {waitingLine(words.fieldHint, 'text-body-sm')}
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </div>
);

const searchingCard = (
  <Card aria-busy="true" className="grid grid-cols-1 gap-16">
    <div aria-hidden className="grid grid-cols-1 gap-16">
      {waitingLine(words.groups.tasks, 'text-title-sm')}
      <div className="grid grid-cols-1 divide-y divide-line">
        <div className="grid grid-cols-1 gap-8 pb-12">
          {waitingLine(words.fieldHint)}
          {waitingLine(words.fieldLabel, 'text-body-sm')}
        </div>
        <div className="grid grid-cols-1 gap-8 pt-12">
          {waitingLine(words.noMatches)}
          {waitingLine(words.fieldHint, 'text-body-sm')}
        </div>
      </div>
    </div>
    <span className="sr-only">{words.searching}</span>
  </Card>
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

function statusAnnouncement(query: string, status: SearchStatus, data: SearchResults): string {
  const trimmed = query.trim();
  if (!trimmed) return '';
  if (status === 'loading') return words.searching;
  if (status === 'error') return '';
  const { total, groups } = countSummary(data);
  if (total === 0) return words.noMatches;
  return words.summary(total, groups);
}

function SearchBody({
  chapterName,
  query,
  status,
  data,
  onClear,
  onRetry,
}: {
  chapterName: string;
  query: string;
  status: SearchStatus;
  data: SearchResults;
  onClear: () => void;
  onRetry: () => void;
}) {
  const trimmed = query.trim();
  if (!trimmed) {
    return (
      <Card>
        <EmptyState>{words.idle(chapterName)}</EmptyState>
      </Card>
    );
  }
  if (status === 'loading') return searchingCard;
  if (status === 'error') {
    return (
      <Card>
        <NotLoaded says={words.failed} retry={onRetry} announce />
      </Card>
    );
  }
  if (countSummary(data).total === 0) {
    return (
      <Card>
        <EmptyState
          action={
            <Button variant="secondary" onClick={onClear}>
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
}

/**
 * `/<chapter>/search`: chapter-wide search across tasks, playbooks, events and people from one
 * search box (story 4.5; N9). Uses `useTabMember` and `VerifiedPanel` so results stay off-document
 * while the tab is covered or unverified, and cancels stale requests as the member types.
 */
export function SearchScreen({ initialQuery = '' }: { initialQuery?: string }) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const inputRef = useRef<HTMLInputElement>(null);
  const { query, status, state, readyData, guard, setSearchQuery, submit, clear } = useSearch(
    chapter.slug,
    member.id,
    initialQuery,
  );

  const handleClear = () => {
    clear();
    inputRef.current?.focus();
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
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
              className="grid grid-cols-1 gap-12"
            >
              <Field
                ref={inputRef}
                type="text"
                role="searchbox"
                label={words.fieldLabel}
                hint={words.fieldHint}
                maxLength={searchLimits.maxQuery}
                autoComplete="off"
                value={query}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                }}
              />
              <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                {statusAnnouncement(query, status, data)}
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
        {(data) => (
          <div className="grid grid-cols-1 gap-16">
            <SearchBody
              chapterName={chapter.name}
              query={query}
              status={status}
              data={data}
              onClear={handleClear}
              onRetry={submit}
            />
          </div>
        )}
      </VerifiedPanel>

      {state.kind === 'refused' && !requiresAccessCheck(state.error) && (
        <Card>
          <NotLoaded says={words.failed} retry={guard.check} announce />
        </Card>
      )}
    </div>
  );
}
