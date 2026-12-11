import {
  dayOfDate,
  isSafeOpportunityLink,
  opportunityKinds,
  type Opportunities,
  type Opportunity,
  type OpportunityKind,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { opportunityWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Chip } from '../ui/chip';
import { EmptyState } from '../ui/empty-state';
import { oncePerGesture } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { Segmented, tabId } from '../ui/segmented';
import { waitingLine } from '../ui/skeleton';
import { Tag } from '../ui/tag';
import { inSentence, titleLink } from '../ui/title-link';
import { VerifiedPanel } from '../ui/verified-panel';
import { OpportunitySheet } from './opportunity-sheet';
import { useOpportunities } from './use-opportunities';

type KindFilter = 'all' | OpportunityKind;
const kindChoices = (['all', ...opportunityKinds] as const).map((id) => ({
  id,
  name: words.kindTabs[id],
}));

const waiting: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-12">
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.share, 'text-title-sm')}
        {waitingLine(words.whatFor)}
      </div>
      {waitingLine(words.save)}
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

function OpportunityRow({
  item,
  timeZone,
  pending,
  onToggleSave,
}: {
  item: Opportunity;
  timeZone: string;
  pending: boolean;
  onToggleSave: () => void;
}) {
  const safeHref = isSafeOpportunityLink(item.link) ? item.link : undefined;
  const Icon = item.saved ? BookmarkCheck : Bookmark;
  return (
    <li className="grid grid-cols-1 gap-8 py-16 first:pt-0 last:pb-0">
      <div className="grid grid-cols-1 gap-4">
        {safeHref ? (
          <a href={safeHref} target="_blank" rel="noopener noreferrer" className={titleLink}>
            {item.title}
          </a>
        ) : (
          <span className="text-title-sm wrap-anywhere">{item.title}</span>
        )}
        <div className="flex flex-wrap items-center gap-x-12 gap-y-8">
          <Tag>{words.kinds[item.kind]}</Tag>
          <span className="text-body-sm text-ink-soft">
            {words.closes(dayOfDate(item.closingDate, timeZone))}
          </span>
          {item.postedBy.name && (
            <span className="text-body-sm text-ink-soft">{words.sharedBy(item.postedBy.name)}</span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-12">
        <Button
          variant="secondary"
          dense
          loading={pending}
          aria-pressed={item.saved}
          aria-label={item.saved ? words.unsaveNamed(item.title) : words.saveNamed(item.title)}
          {...oncePerGesture(onToggleSave)}
        >
          <Icon aria-hidden className="size-16 shrink-0" strokeWidth={1.5} />
          {item.saved ? words.saved : words.save}
        </Button>
      </div>
    </li>
  );
}

/**
 * `/<chapter>/growth/opportunities`: jobs, internships, grants and courses shared in the chapter
 * (story 9.4; R21). Filterable by kind and by the member's own private Saved bookmarks.
 */
export function OpportunitiesScreen() {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const { state, guard, posting, pendingSaves, merge, post, toggleSave } = useOpportunities(
    chapter.slug,
    member,
  );
  const [kind, setKind] = useState<KindFilter>('all');
  const [savedOnly, setSavedOnly] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const shareButton = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const emptyRef = useRef<HTMLDivElement>(null);
  const focusAfterUnsave = useRef<number | null>(null);

  const readyData: Opportunities | undefined = state.kind === 'ready' ? state.data : undefined;
  const visible = readyData
    ? merge(readyData).filter(
        (item) => (kind === 'all' || item.kind === kind) && (!savedOnly || item.saved),
      )
    : [];

  useLayoutEffect(() => {
    const removedAt = focusAfterUnsave.current;
    if (removedAt === null) return;
    focusAfterUnsave.current = null;
    if (document.activeElement !== document.body) return;
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('li button');
    if (buttons && buttons.length > 0) buttons[Math.min(removedAt, buttons.length - 1)]?.focus();
    else emptyRef.current?.focus();
  }, [visible.length, savedOnly]);

  const closeSheet = () => {
    setSheetOpen(false);
    queueMicrotask(() => {
      shareButton.current?.focus();
    });
  };

  const filtered = kind !== 'all' || savedOnly;
  const emptyMessage = savedOnly
    ? words.noneSaved
    : kind !== 'all'
      ? words.noneForKind
      : words.none;

  return (
    <Card aria-busy={state.kind === 'checking' || undefined} className="grid grid-cols-1 gap-8">
      <Link
        to="/$chapter/$place"
        params={{ chapter: chapter.slug, place: 'growth' }}
        state={{ pressed: true }}
        className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
      >
        {words.back}
      </Link>
      <div className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...heading} className="text-title sm:text-title-lg">
            {words.title}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>
        <div className="grid justify-items-start">
          <Button
            ref={shareButton}
            loading={posting}
            onClick={() => {
              setSheetOpen(true);
            }}
          >
            {words.share}
          </Button>
        </div>
        <VerifiedPanel
          key={member.id}
          ticket={guard.ticket}
          data={readyData}
          keepsSheets
          fallback={null}
        >
          {(data) => {
            const items = merge(data).filter(
              (item) => (kind === 'all' || item.kind === kind) && (!savedOnly || item.saved),
            );
            return (
              <div className="grid grid-cols-1 gap-24">
                <div className="grid grid-cols-1 gap-12">
                  <Segmented
                    id="opportunity-kind"
                    label={words.filterByKind}
                    choices={kindChoices}
                    chosen={kind}
                    onChoose={setKind}
                  />
                  <div className="flex flex-wrap items-center gap-12">
                    <Chip
                      icon={Bookmark}
                      selected={savedOnly}
                      onClick={() => {
                        setSavedOnly((was) => !was);
                      }}
                    >
                      {words.savedFilter}
                    </Chip>
                    {filtered && (
                      <Button
                        variant="quiet"
                        dense
                        onClick={() => {
                          setKind('all');
                          setSavedOnly(false);
                        }}
                      >
                        {words.clearFilters}
                      </Button>
                    )}
                  </div>
                </div>
                <div role="tabpanel" aria-labelledby={tabId('opportunity-kind', kind)}>
                  {items.length === 0 ? (
                    <div ref={emptyRef} tabIndex={-1}>
                      <EmptyState>{emptyMessage}</EmptyState>
                    </div>
                  ) : (
                    <ul
                      ref={listRef}
                      aria-label={words.list}
                      className="grid grid-cols-1 divide-y divide-line"
                    >
                      {items.map((item, index) => (
                        <OpportunityRow
                          key={item.id}
                          item={item}
                          timeZone={data.timeZone}
                          pending={pendingSaves.has(item.id)}
                          onToggleSave={() => {
                            if (savedOnly && item.saved) focusAfterUnsave.current = index;
                            void toggleSave(item);
                          }}
                        />
                      ))}
                    </ul>
                  )}
                </div>
                <OpportunitySheet
                  chapter={chapter.slug}
                  memberId={member.id}
                  today={data.today}
                  open={sheetOpen}
                  posting={posting}
                  onClose={closeSheet}
                  onPost={(asked, clearDraft) => {
                    setKind('all');
                    setSavedOnly(false);
                    closeSheet();
                    void post(asked, clearDraft);
                  }}
                />
              </div>
            );
          }}
        </VerifiedPanel>
        {state.kind === 'checking' && waiting}
        {state.kind === 'refused' && <NotLoaded says={words.failed} retry={guard.check} />}
      </div>
    </Card>
  );
}
