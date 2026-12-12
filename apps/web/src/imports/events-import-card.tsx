import { dayOfDate } from '@nucleate/shared';
import {
  importLimits,
  parsePastEventsSpreadsheet,
  type ParsedPastEventsSpreadsheet,
} from '@nucleate/shared/imports';
import { Link } from '@tanstack/react-router';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { requiresAccessCheck } from '../api';
import { importWords } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { inSentence } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { useVerifiedTickets } from '../ui/verified-panel';
import { importsApi } from './imports-api';

const words = importWords.events;

interface Props {
  chapterSlug: string;
  memberId: string;
  today: string;
  timeZone: string;
  onAccessDenied: (error: unknown) => void;
  onDirtyChange: (dirty: boolean) => void;
}

/**
 * Lead-only past events CSV/TSV import card (story 11.5; AC2).
 * Validates calendar dates against the chapter's `today`, validates non-negative integer
 * attendance (and optional sign-ups), marks problems in plain text, and commits on confirm.
 */
export function EventsImportCard({
  chapterSlug,
  memberId,
  today,
  timeZone,
  onAccessDenied,
  onDirtyChange,
}: Props) {
  const headingId = useId();
  const fileId = useId();
  const showToast = useToast();
  const getTicket = useVerifiedTickets();
  const fileRef = useRef<HTMLInputElement>(null);
  const doneLinkRef = useRef<HTMLAnchorElement>(null);
  const readSeq = useRef(0);
  const importingRef = useRef(false);

  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [parsed, setParsed] = useState<ParsedPastEventsSpreadsheet | null>(null);
  const [importing, setImporting] = useState(false);
  const [doneCount, setDoneCount] = useState<number | null>(null);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const seq = (readSeq.current += 1);
    setDoneCount(null);
    if (!file) {
      setParsed(null);
      onDirtyChange(false);
      return;
    }

    setRequestId(crypto.randomUUID());
    if (file.size > importLimits.bytes) {
      setParsed({ ok: false, fileError: 'tooLarge', rows: [], validCount: 0, errorCount: 0 });
      onDirtyChange(false);
      return;
    }

    const content = await file.text();
    if (readSeq.current !== seq) return;
    const next = parsePastEventsSpreadsheet(content, today, file.size);
    setParsed(next);
    onDirtyChange(!next.fileError && next.validCount > 0);
  };

  const validRows =
    parsed && !parsed.fileError
      ? parsed.rows
          .filter((row) => row.errors.length === 0 && row.attendance !== null)
          .map((row) => ({
            title: row.title,
            date: row.date,
            attendance: row.attendance ?? 0,
            signups: row.signups,
            location: row.location,
            description: row.description,
          }))
      : [];
  const canConfirm = validRows.length > 0 && !importing;

  const confirm = async () => {
    if (!canConfirm || importingRef.current) return;
    const ticket = getTicket();
    if (!ticket) return;
    restOfGestureGoesNowhere();
    importingRef.current = true;
    setImporting(true);
    try {
      const result = await importsApi.importEvents(chapterSlug, memberId, {
        requestId,
        events: validRows,
      });
      await ticket.resume(() => {
        setDoneCount(result.importedCount);
        setParsed(null);
        setRequestId(crypto.randomUUID());
        if (fileRef.current) fileRef.current.value = '';
        onDirtyChange(false);
        showToast({ message: words.importedToast });
      });
    } catch (error) {
      const refused = requiresAccessCheck(error)
        ? undefined
        : await importsApi.refusedEvents(error);
      await ticket.resume(() => {
        if (requiresAccessCheck(error)) {
          onAccessDenied(error);
          return;
        }
        showToast({
          message: refused === 'futureDate' ? words.futureDateToast : words.notImportedToast,
        });
      });
    } finally {
      importingRef.current = false;
      setImporting(false);
    }
  };

  const shownRows =
    parsed && !parsed.fileError
      ? parsed.rows.filter((row, index) => index < 50 || row.errors.length > 0)
      : [];
  const hiddenCount = parsed && !parsed.fileError ? parsed.rows.length - shownRows.length : 0;

  return (
    <section aria-labelledby={headingId}>
      <Card className="grid grid-cols-1 gap-16">
        <div className="grid grid-cols-1 gap-8">
          <h2 id={headingId} className="text-title-sm">
            {words.heading}
          </h2>
          <p className="w-fit max-w-form text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>

        <div className="grid max-w-form grid-cols-1 gap-8">
          <label htmlFor={fileId} className="text-body-sm">
            {words.fileLabel}
          </label>
          <input
            ref={fileRef}
            id={fileId}
            type="file"
            accept=".csv,.tsv,text/csv,text/tab-separated-values"
            onChange={(event) => void handleFile(event)}
            className="block w-full cursor-pointer rounded-field border border-line-strong bg-surface p-12 text-body-sm text-ink file:mr-12 file:rounded-control file:border-0 file:bg-line file:px-12 file:py-8 file:text-body-sm file:text-ink"
          />
          <p className="text-body-sm text-ink-soft">{words.fileHint}</p>
        </div>

        {parsed?.fileError && (
          <p role="alert" className="w-fit max-w-form text-body-sm text-red-ink">
            {parsed.fileError === 'missingRequiredColumns' && parsed.missingColumns?.length
              ? words.missingColumnsList(parsed.missingColumns)
              : words.fileErrors[parsed.fileError]}
          </p>
        )}

        {(doneCount !== null || (parsed && !parsed.fileError)) && (
          <KeyboardPlace elseTo={doneLinkRef}>
            {doneCount !== null && (
              <div
                role="status"
                className="grid grid-cols-1 justify-items-start gap-8 rounded-field bg-canvas p-12"
              >
                <p className="w-fit max-w-form text-body-sm">{words.doneSummary(doneCount)}</p>
                <Link
                  ref={doneLinkRef}
                  to="/$chapter/$place"
                  params={{ chapter: chapterSlug, place: 'events' }}
                  state={{ pressed: 'ifUnclaimed' }}
                  className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
                >
                  {words.viewPastEvents}
                </Link>
              </div>
            )}

            {parsed && !parsed.fileError && (
              <div className="grid grid-cols-1 gap-16">
                <div className="grid grid-cols-1 gap-8 rounded-field bg-canvas p-12">
                  <p className="w-fit max-w-form text-body-sm">
                    {parsed.validCount > 0 ? words.summary(parsed.validCount) : words.noneReady}
                  </p>
                  {parsed.errorCount > 0 && (
                    <p role="alert" className="w-fit max-w-form text-body-sm text-red-ink">
                      {words.skipped(parsed.errorCount)}
                    </p>
                  )}
                </div>

                <ul
                  aria-label={words.previewLabel}
                  className="grid grid-cols-1 divide-y divide-line rounded-field border border-line px-12"
                >
                  {shownRows.map((row) => {
                    const dateLabel = row.date ? dayOfDate(row.date, timeZone) : undefined;
                    const statusLabel =
                      row.errors.length === 0
                        ? importWords.readyBadge
                        : row.title
                          ? importWords.rowLabel(row.rowNumber)
                          : undefined;
                    const meta = [dateLabel, statusLabel].filter(Boolean).join(' · ');
                    return (
                      <li key={row.rowNumber} className="grid grid-cols-1 gap-4 py-12">
                        <div className="flex flex-wrap items-baseline justify-between gap-8">
                          <span className="text-body-sm wrap-anywhere">
                            {row.title || importWords.rowLabel(row.rowNumber)}
                          </span>
                          {meta && <span className="text-caption text-ink-soft">{meta}</span>}
                        </div>
                        {row.attendance !== null && (
                          <p className="w-fit max-w-form text-body-sm text-ink-soft">
                            {importWords.eventAttendanceWithSignups(
                              row.attendance,
                              row.signups ?? undefined,
                            )}
                            {row.location ? ` · ${row.location}` : ''}
                          </p>
                        )}
                        {row.errors.length > 0 && (
                          <p className="w-fit max-w-form text-caption text-red-ink">
                            {importWords.problemPrefix(row.errors.map(words.rowError).join(' '))}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>

                {hiddenCount > 0 && (
                  <p className="text-body-sm text-ink-soft">{importWords.moreRows(hiddenCount)}</p>
                )}

                <div className="grid justify-items-start">
                  <Button
                    type="button"
                    loading={importing}
                    aria-disabled={!canConfirm}
                    {...oncePerGesture(() => void confirm())}
                  >
                    {words.confirm}
                  </Button>
                </div>
              </div>
            )}
          </KeyboardPlace>
        )}
      </Card>
    </section>
  );
}
