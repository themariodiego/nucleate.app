import { visibleRecordSections } from '@nucleate/shared/record';
import { Link } from '@tanstack/react-router';
import { useRef, useState, type ReactNode } from 'react';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { goalWords, growthWords as words, oneOnOneWords, opportunityWords, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { oncePerGesture } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { waitingButton, waitingLine } from '../ui/skeleton';
import { inSentence } from '../ui/title-link';
import { VerifiedPanel } from '../ui/verified-panel';
import { CvBulletsSheet } from './cv-bullets-sheet';
import { HiddenRow, RecordEntryRow } from './record-entry-row';
import { SharedWithMeCard, SharingCard } from './record-sharing';
import { useGrowthRecord } from './use-growth-record';

const titleType = 'text-title sm:text-title-lg';

/** Skeleton reserving the exact room of the Growth record card while loading. */
const waiting: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-12 sm:flex sm:flex-wrap">
        {waitingButton(words.downloadPdf)}
        {waitingButton(words.cvBullets)}
      </div>
      <div className="grid grid-cols-1 gap-12">
        {waitingLine(words.sections.task, 'text-title-sm')}
        <div className="grid grid-cols-1 gap-8">
          {waitingLine(words.subtitle, 'text-body')}
          {waitingLine(words.edited, 'text-body-sm')}
        </div>
      </div>
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

/** Quiet card leading from Growth to the member's season goals (story 9.2). */
function ToGoals() {
  const { chapter } = useMe();
  return (
    <Card className="grid grid-cols-1 gap-8">
      <h2 className="text-title-sm">{goalWords.title}</h2>
      <p className="text-body-sm text-ink-soft">{goalWords.forThisSeason}</p>
      <Link
        to="/$chapter/growth/goals"
        params={{ chapter: chapter.slug }}
        state={{ pressed: true }}
        className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
      >
        {goalWords.fromGrowth}
      </Link>
    </Card>
  );
}

/** Quiet card leading from Growth to the member's private 1:1s (story 9.3). */
function ToOneOnOnes() {
  const { chapter } = useMe();
  return (
    <Card className="grid grid-cols-1 gap-8">
      <h2 className="text-title-sm">{oneOnOneWords.title}</h2>
      <p className="text-body-sm text-ink-soft">{oneOnOneWords.subtitle}</p>
      <Link
        to="/$chapter/growth/one-on-ones"
        params={{ chapter: chapter.slug }}
        state={{ pressed: true }}
        className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
      >
        {oneOnOneWords.fromGrowth}
      </Link>
    </Card>
  );
}

/** Quiet card leading from Growth to chapter opportunities (story 9.4). */
function ToOpportunities() {
  const { chapter } = useMe();
  return (
    <Card className="grid grid-cols-1 gap-8">
      <h2 className="text-title-sm">{opportunityWords.title}</h2>
      <p className="text-body-sm text-ink-soft">{opportunityWords.whatFor}</p>
      <Link
        to="/$chapter/growth/opportunities"
        params={{ chapter: chapter.slug }}
        state={{ pressed: true }}
        className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
      >
        {opportunityWords.fromGrowth}
      </Link>
    </Card>
  );
}

/**
 * `/<chapter>/growth`: a member's own contribution record (story 9.1), with optimistic inline
 * rewriting and hiding, PDF and CV bullet point export, per-lead sharing controls, and (for leads)
 * links to records shared with them. Wrapped in `VerifiedPanel` so private data stays hidden on
 * tab return until identity is re-verified.
 */
export function GrowthScreen() {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const {
    loaded,
    record,
    pendingKeys,
    downloadingPdf,
    cardRef,
    hiddenToggleRef,
    saveEntry,
    resetEntry,
    hideEntry,
    showEntry,
    toggleShare,
    downloadPdf,
  } = useGrowthRecord(chapter.slug, member.id);

  const [showHidden, setShowHidden] = useState(false);
  const [cvSheetOpen, setCvSheetOpen] = useState(false);
  const cvTriggerRef = useRef<HTMLButtonElement>(null);
  const panel = { ticket: loaded.guard.ticket, data: record };

  return (
    <>
      <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-24">
        <div ref={cardRef} className="grid grid-cols-1 gap-24">
          <div className="grid grid-cols-1 gap-8">
            <h1 {...heading} className={titleType}>
              {words.title}
            </h1>
            <p className="text-body-sm text-ink-soft">{words.subtitle}</p>
          </div>

          <VerifiedPanel key={member.id} {...panel} keepsSheets fallback={null}>
            {(data) => {
              const sections = visibleRecordSections(data.entries);
              const hiddenEntries = data.entries.filter((entry) => entry.hidden);
              const hasVisible = sections.length > 0;
              const hasPendingEntry = [...pendingKeys].some((key) => !key.startsWith('share:'));
              return (
                <div className="grid grid-cols-1 gap-24">
                  {hasVisible && (
                    <div className="grid grid-cols-1 gap-12 sm:flex sm:flex-wrap">
                      <Button
                        variant="primary"
                        loading={downloadingPdf}
                        aria-disabled={hasPendingEntry || undefined}
                        {...oncePerGesture(() => void downloadPdf())}
                      >
                        {words.downloadPdf}
                      </Button>
                      <Button
                        ref={cvTriggerRef}
                        variant="secondary"
                        onClick={() => {
                          setCvSheetOpen(true);
                        }}
                      >
                        {words.cvBullets}
                      </Button>
                    </div>
                  )}

                  {data.entries.length === 0 ? (
                    <EmptyState>{words.emptyAll}</EmptyState>
                  ) : !hasVisible ? (
                    <EmptyState>{words.emptyVisible}</EmptyState>
                  ) : (
                    <div className="grid grid-cols-1 gap-24">
                      {sections.map(({ kind, items }) => (
                        <section key={kind} className="grid grid-cols-1 gap-8">
                          <h2 className="text-title-sm">{words.sections[kind]}</h2>
                          <ul
                            aria-label={words.sections[kind]}
                            className="grid grid-cols-1 divide-y divide-line"
                          >
                            {items.map((entry) => (
                              <RecordEntryRow
                                key={entry.key}
                                entry={entry}
                                timeZone={data.timeZone}
                                pending={pendingKeys.has(entry.key)}
                                onSave={saveEntry}
                                onReset={resetEntry}
                                onHide={hideEntry}
                              />
                            ))}
                          </ul>
                        </section>
                      ))}
                    </div>
                  )}

                  {hiddenEntries.length > 0 && (
                    <div className="grid grid-cols-1 gap-12 border-t border-line pt-16">
                      <div className="-ml-16 grid justify-items-start sm:-ml-24 *:focus-visible:-outline-offset-2">
                        <Button
                          ref={hiddenToggleRef}
                          variant="quiet"
                          dense
                          aria-expanded={showHidden}
                          onClick={() => {
                            setShowHidden((open) => !open);
                          }}
                        >
                          {words.hiddenToggle(hiddenEntries.length)}
                        </Button>
                      </div>
                      {showHidden && (
                        <ul
                          aria-label={words.hiddenList}
                          className="grid grid-cols-1 divide-y divide-line"
                        >
                          {hiddenEntries.map((entry) => (
                            <HiddenRow
                              key={entry.key}
                              entry={entry}
                              timeZone={data.timeZone}
                              pending={pendingKeys.has(entry.key)}
                              onShow={showEntry}
                            />
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <CvBulletsSheet
                    record={data}
                    open={cvSheetOpen}
                    returnFocus={cvTriggerRef}
                    onClose={() => {
                      setCvSheetOpen(false);
                    }}
                  />
                </div>
              );
            }}
          </VerifiedPanel>

          {loaded.state === 'loading' && waiting}
          {loaded.state === 'refused' && <NotLoaded says={words.failed} retry={loaded.retry} />}
        </div>
      </Card>

      <VerifiedPanel key={member.id} {...panel} fallback={null}>
        {(data) => (
          <>
            <SharingCard
              chapter={chapter.slug}
              chapterName={data.chapterName}
              leads={data.leads}
              pendingKeys={pendingKeys}
              onToggle={toggleShare}
            />
            {data.sharedWithMe.length > 0 && (
              <SharedWithMeCard
                chapter={chapter.slug}
                timeZone={data.timeZone}
                members={data.sharedWithMe}
              />
            )}
            <ToGoals />
            <ToOneOnOnes />
            <ToOpportunities />
          </>
        )}
      </VerifiedPanel>
    </>
  );
}
