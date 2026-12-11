import { dayWithYear, timeZoneOrDevice } from '@nucleate/shared';
import {
  visibleRecordSections,
  type OwnRecord,
  type RecordEntry,
  type RecordLead,
  type SharedRecordLink,
} from '@nucleate/shared/record';
import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { photoAt, requiresAccessCheck, wasAnswered } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { growthWords as words, text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { NotLoaded } from '../ui/not-loaded';
import { waitingButton, waitingLine } from '../ui/skeleton';
import { inSentence } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useMemberRows } from '../use-member-rows';
import { CvBulletsSheet } from './cv-bullets-sheet';
import { recordApi } from './record-api';
import { RecordEntryRow } from './record-entry-row';

const titleType = 'text-title sm:text-title-lg';

/** Skeleton reserving the exact room of the Growth record card while loading. */
const waiting: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-24">
      <div className="flex flex-wrap gap-12">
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

/** One hidden line under the collapsed disclosure, with a Show control to restore it. */
function HiddenRow({
  entry,
  timeZone,
  busy,
  onShow,
}: {
  entry: RecordEntry;
  timeZone: string;
  busy: boolean;
  onShow: (key: string) => Promise<void>;
}) {
  const date = dayWithYear(new Date(entry.at), timeZoneOrDevice(timeZone));
  return (
    <li className="grid grid-cols-1 gap-8 py-16 first:pt-0 last:pb-0">
      <p className="text-body leading-reading wrap-anywhere text-ink-soft">{entry.text}</p>
      <div className="flex flex-wrap items-center justify-between gap-x-16 gap-y-8">
        <p className="text-body-sm text-ink-soft">{date}</p>
        <Button
          variant="secondary"
          dense
          disabled={busy}
          {...oncePerGesture(() => void onShow(entry.key))}
        >
          {words.show}
        </Button>
      </div>
    </li>
  );
}

/** One active chapter lead row inside the Sharing card. */
function LeadShareRow({
  chapter,
  lead,
  busy,
  onToggle,
}: {
  chapter: string;
  lead: RecordLead;
  busy: boolean;
  onToggle: (leadId: string, shared: boolean) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const toggle = async () => {
    setSaving(true);
    await onToggle(lead.id, !lead.shared);
    setSaving(false);
  };
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-16 gap-y-8 py-16 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-1 items-center gap-12">
        <Avatar size="small" name={lead.name} src={photoAt(chapter, lead.photo)} alt="" />
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <p className="text-body wrap-anywhere">{lead.name}</p>
          <p className="text-body-sm text-ink-soft">
            {lead.shared ? words.canSee : words.cannotSee}
          </p>
        </div>
      </div>
      <KeyboardPlace>
        <Button
          variant="secondary"
          dense
          loading={saving}
          disabled={busy && !saving}
          aria-label={
            lead.shared ? words.stopSharingNamed(lead.name) : words.shareWithNamed(lead.name)
          }
          {...oncePerGesture(() => void toggle())}
        >
          {lead.shared ? words.stopSharing : words.share}
        </Button>
      </KeyboardPlace>
    </li>
  );
}

/** Records that other chapter members have shared with this lead. */
function SharedWithMeCard({
  chapter,
  timeZone,
  members,
}: {
  chapter: string;
  timeZone: string;
  members: SharedRecordLink[];
}) {
  const zone = timeZoneOrDevice(timeZone);
  return (
    <Card className="grid grid-cols-1 gap-16">
      <div className="grid grid-cols-1 gap-8">
        <h2 className="text-title-sm">{words.sharedWithYouTitle}</h2>
        <p className="text-body-sm text-ink-soft">{words.sharedWithYouSubtitle}</p>
      </div>
      <ul aria-label={words.sharedRecordsList} className="grid grid-cols-1 divide-y divide-line">
        {members.map((person) => (
          <li
            key={person.id}
            className="flex flex-wrap items-center gap-x-12 gap-y-4 py-16 first:pt-0 last:pb-0"
          >
            <Avatar size="small" name={person.name} src={photoAt(chapter, person.photo)} alt="" />
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-4">
              <Link
                to="/$chapter/growth/shared/$id"
                params={{ chapter, id: person.id }}
                state={{ pressed: true }}
                className={`inline-flex min-h-control-dense w-fit max-w-full items-center text-body wrap-anywhere ${inSentence}`}
              >
                {person.name}
              </Link>
              <p className="text-body-sm text-ink-soft">
                {words.sharedOn(dayWithYear(new Date(person.sharedAt), zone))}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * `/<chapter>/growth`: a member's own contribution record (story 9.1), with inline rewriting and
 * hiding, PDF and CV bullet point export, per-lead sharing controls, and (for leads) links to
 * records shared with them. Wrapped in `VerifiedPanel` so private data stays hidden on tab return
 * until identity is re-verified.
 */
export function GrowthScreen() {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const showToast = useToast();
  const loaded = useMemberRows(chapter.slug, member.id, recordApi.read);
  const record = loaded.state === 'ready' ? loaded.data : undefined;
  const panel = { ticket: loaded.guard.ticket, data: record };

  const [busy, setBusy] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [cvSheetOpen, setCvSheetOpen] = useState(false);

  const mutate = async (
    send: () => Promise<OwnRecord>,
    done: string,
    undo?: () => Promise<void>,
  ): Promise<boolean> => {
    const ticket = loaded.guard.ticket();
    if (!ticket) return false;
    setBusy(true);
    try {
      const data = await send();
      if (ticket.update({ memberId: data.memberId, data })) {
        showToast(undo ? { message: done, onUndo: () => void undo() } : { message: done });
      }
      return true;
    } catch (error) {
      if (!ticket.current()) return false;
      if (requiresAccessCheck(error)) {
        loaded.guard.deny(error);
        return false;
      }
      const answered = wasAnswered(error);
      showToast({ message: answered ? words.notSaved : words.noAnswer });
      if (!answered) loaded.refresh();
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveEntry = (key: string, customText: string) =>
    mutate(
      () => recordApi.editEntry(chapter.slug, member.id, { key, text: customText }),
      words.lineUpdated,
    );

  const resetEntry = (key: string) =>
    mutate(
      () => recordApi.editEntry(chapter.slug, member.id, { key, text: null }),
      words.lineReset,
    );

  const showEntry = async (key: string) => {
    await mutate(
      () => recordApi.editEntry(chapter.slug, member.id, { key, hidden: false }),
      words.lineShown,
    );
  };

  const hideEntry = async (key: string) => {
    await mutate(
      () => recordApi.editEntry(chapter.slug, member.id, { key, hidden: true }),
      words.lineHidden,
      () => showEntry(key),
    );
  };

  const toggleShare = async (leadId: string, shared: boolean) => {
    await mutate(
      () => recordApi.setShare(chapter.slug, member.id, leadId, shared),
      shared ? words.recordShared : words.sharingStopped,
    );
  };

  const downloadPdf = async () => {
    const ticket = loaded.guard.ticket();
    if (!ticket) return;
    setDownloadingPdf(true);
    try {
      const { blob, filename } = await recordApi.pdf(chapter.slug, member.id);
      if (!ticket.current()) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
      showToast({ message: words.pdfDownloaded });
    } catch (error) {
      if (!ticket.current()) return;
      if (requiresAccessCheck(error)) {
        loaded.guard.deny(error);
        return;
      }
      const refused = await recordApi.refused(error);
      showToast({ message: refused === 'empty' ? words.pdfEmpty : words.pdfFailed });
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <>
      <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-24">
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
            return (
              <div className="grid grid-cols-1 gap-24">
                {hasVisible && (
                  <div className="flex flex-wrap gap-12">
                    <Button
                      variant="primary"
                      loading={downloadingPdf}
                      disabled={busy}
                      {...oncePerGesture(() => void downloadPdf())}
                    >
                      {words.downloadPdf}
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy}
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
                              busy={busy}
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
                    <div className="grid justify-items-start">
                      <Button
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
                            busy={busy}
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
      </Card>

      <VerifiedPanel key={member.id} {...panel} fallback={null}>
        {(data) => (
          <>
            <Card className="grid grid-cols-1 gap-16">
              <div className="grid grid-cols-1 gap-8">
                <h2 className="text-title-sm">{words.sharingTitle}</h2>
                <p className="text-body-sm text-ink-soft">{words.sharingPrivacy}</p>
              </div>
              {data.leads.length === 0 ? (
                <p className="text-body-sm text-ink-soft">{words.noOtherLeads(data.chapterName)}</p>
              ) : (
                <ul
                  aria-label={words.chapterLeads}
                  className="grid grid-cols-1 divide-y divide-line"
                >
                  {data.leads.map((lead) => (
                    <LeadShareRow
                      key={lead.id}
                      chapter={chapter.slug}
                      lead={lead}
                      busy={busy}
                      onToggle={toggleShare}
                    />
                  ))}
                </ul>
              )}
            </Card>
            {data.sharedWithMe.length > 0 && (
              <SharedWithMeCard
                chapter={chapter.slug}
                timeZone={data.timeZone}
                members={data.sharedWithMe}
              />
            )}
          </>
        )}
      </VerifiedPanel>
    </>
  );
}
