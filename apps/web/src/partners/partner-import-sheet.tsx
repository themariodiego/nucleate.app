import { dayWithYear, type ShownMember } from '@nucleate/shared';
import { hasFormulaPrefix, partnerLimits, type ImportPartners } from '@nucleate/shared/partners';
import {
  parsePartnersSpreadsheet,
  type ParsedPartnersSpreadsheet,
} from '@nucleate/shared/partners-csv';
import { useEffect, useId, useRef, useState, type ChangeEvent, type SubmitEvent } from 'react';
import { partnerWords } from '../text';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { Sheet } from '../ui/sheet';

const words = partnerWords.import;

/**
 * Spreadsheet import sheet with full client-side CSV/TSV preview before anything is saved (AC3).
 * Records provenance (`defaultSource`) for every imported contact that lacks a Source cell.
 */
export function PartnerImportSheet({
  open,
  owners,
  timeZone,
  onClose,
  onImport,
}: {
  open: boolean;
  owners: ShownMember[];
  timeZone: string;
  onClose: () => void;
  onImport: (asked: ImportPartners) => Promise<boolean>;
}) {
  const fileId = useId();
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState<ParsedPartnersSpreadsheet | null>(null);
  const [defaultSource, setDefaultSource] = useState('');
  const [sourceError, setSourceError] = useState<string>();
  const [tries, setTries] = useState(0);
  const [importing, setImporting] = useState(false);
  const importingRef = useRef(false);
  const wasOpen = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sourceRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setRequestId(crypto.randomUUID());
      setPreview(null);
      setDefaultSource('');
      setSourceError(undefined);
      setTries(0);
      if (fileRef.current) fileRef.current.value = '';
      const resetScroll = () => {
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
        const dialog = scrollRef.current?.closest('dialog');
        if (dialog) dialog.scrollTop = 0;
      };
      resetScroll();
      fileRef.current?.focus({ preventScroll: true });
      requestAnimationFrame(resetScroll);
    }
    wasOpen.current = open;
  }, [open]);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      setPreview(null);
      return;
    }
    setRequestId(crypto.randomUUID());
    const todayLabel = dayWithYear(new Date(), timeZone);
    setDefaultSource(
      words.defaultSourceFor(file.name, todayLabel).slice(0, partnerLimits.contactSource),
    );
    setSourceError(undefined);
    if (file.size > partnerLimits.importBytes) {
      setPreview({
        ok: false,
        fileError: 'tooLarge',
        rows: [],
        validCount: 0,
        errorCount: 0,
        organisationCount: 0,
        contactCount: 0,
      });
      return;
    }
    const content = await file.text();
    setPreview(parsePartnersSpreadsheet(content, file.size));
  };

  const matchOwnerId = (ownerName: string): string | null => {
    if (!ownerName) return null;
    const key = ownerName.trim().toLowerCase();
    return owners.find((o) => o.name.trim().toLowerCase() === key)?.id ?? null;
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (importing || importingRef.current || !preview?.ok) return;
    const trimmedSource = defaultSource.trim();
    if (!trimmedSource) {
      setTries((n) => n + 1);
      setSourceError(words.defaultSourceMissing);
      sourceRef.current?.focus();
      sourceRef.current?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (hasFormulaPrefix(defaultSource)) {
      setTries((n) => n + 1);
      setSourceError(partnerWords.form.formulaNotAllowed);
      sourceRef.current?.focus();
      sourceRef.current?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const validRows = preview.rows
      .filter((row) => row.errors.length === 0)
      .map((row) => ({
        organisation: row.organisation,
        ask: row.ask,
        stage: row.stage,
        ownerId: matchOwnerId(row.ownerName),
        contactName: row.contactName,
        contactRole: row.contactRole,
        contactEmail: row.contactEmail,
        contactSource: row.contactSource,
        lastContactedAt: row.lastContactedAt,
      }));
    if (validRows.length === 0) return;

    restOfGestureGoesNowhere();
    importingRef.current = true;
    setImporting(true);
    try {
      const ok = await onImport({
        requestId,
        defaultSource: trimmedSource,
        rows: validRows,
      });
      if (ok) onClose();
    } finally {
      importingRef.current = false;
      setImporting(false);
    }
  };

  return (
    <Sheet
      label={words.title}
      open={open}
      onClose={() => {
        restOfGestureGoesNowhere();
        onClose();
      }}
    >
      <form
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex max-h-sheet flex-col gap-16"
      >
        <div className="grid shrink-0 grid-cols-1 gap-8 bg-surface">
          <h2 className="text-title-sm">{words.title}</h2>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>
        <div
          ref={scrollRef}
          className="-mx-4 flex min-h-0 flex-1 flex-col gap-16 overflow-y-auto bg-surface px-4 py-4"
        >
          <div className="grid grid-cols-1 gap-8">
            <label htmlFor={fileId} className="text-body-sm">
              {words.fileLabel}
            </label>
            <input
              ref={fileRef}
              id={fileId}
              data-sheet-start
              type="file"
              accept=".csv,.tsv,text/csv,text/tab-separated-values"
              onChange={(event) => void handleFile(event)}
              className="block w-full cursor-pointer rounded-field border border-line-strong bg-surface p-12 text-body-sm text-ink file:mr-12 file:rounded-control file:border-0 file:bg-line file:px-12 file:py-8 file:text-body-sm file:text-ink"
            />
            <p className="text-body-sm text-ink-soft">{words.fileHint}</p>
          </div>
          {preview?.fileError && (
            <p role="alert" className="text-body-sm text-red-ink">
              {words.fileErrors[preview.fileError]}
            </p>
          )}
          {preview && !preview.fileError && (
            <>
              <Field
                ref={sourceRef}
                name="defaultSource"
                label={words.defaultSourceLabel}
                hint={words.defaultSourceHint}
                value={defaultSource}
                maxLength={partnerLimits.contactSource}
                error={sourceError}
                errorNumber={tries}
                onChange={(event) => {
                  setDefaultSource(event.target.value);
                  setSourceError(undefined);
                }}
              />
              <div className="grid grid-cols-1 gap-8 rounded-field bg-canvas p-12">
                <p className="w-fit max-w-full text-body-sm">
                  {words.summary(preview.organisationCount, preview.contactCount)}
                </p>
                {preview.errorCount > 0 && (
                  <p role="alert" className="text-body-sm text-red-ink">
                    {words.skipped(preview.errorCount)}
                  </p>
                )}
              </div>
              {(() => {
                const shownRows = preview.rows.filter(
                  (row, index) => index < 50 || row.errors.length > 0,
                );
                const hiddenCount = preview.rows.length - shownRows.length;
                return (
                  <>
                    <ul
                      aria-label={words.previewLabel}
                      className="grid grid-cols-1 divide-y divide-line rounded-field border border-line px-12"
                    >
                      {shownRows.map((row) => (
                        <li key={row.rowNumber} className="grid grid-cols-1 gap-4 py-12">
                          <div className="flex flex-wrap items-baseline justify-between gap-8">
                            <span className="text-body-sm wrap-anywhere">
                              {row.organisation || words.rowLabel(row.rowNumber)}
                            </span>
                            <span className="text-caption text-ink-soft">
                              {partnerWords.stages[row.stage]}
                            </span>
                          </div>
                          {row.contactName && (
                            <p className="text-body-sm text-ink-soft wrap-anywhere">
                              {row.contactName}
                              {row.contactEmail ? ` · ${row.contactEmail}` : ''}
                            </p>
                          )}
                          {row.contactName && (
                            <p className="text-caption text-ink-soft wrap-anywhere">
                              {partnerWords.detail.sourcePrefix(row.contactSource || defaultSource)}
                            </p>
                          )}
                          {row.errors.length > 0 && (
                            <p className="text-caption text-red-ink">
                              {row.errors.map(words.rowError).join(' ')}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                    {hiddenCount > 0 && (
                      <p className="text-body-sm text-ink-soft">{words.moreRows(hiddenCount)}</p>
                    )}
                  </>
                );
              })()}
            </>
          )}
        </div>
        <div className="grid shrink-0 grid-cols-1 gap-12 border-t border-line bg-surface pt-16">
          <Button
            type="submit"
            loading={importing}
            aria-disabled={!preview?.ok}
            {...oncePerGesture()}
          >
            {words.submit}
          </Button>
          <Button
            type="button"
            variant="secondary"
            {...oncePerGesture(() => {
              restOfGestureGoesNowhere();
              onClose();
            })}
          >
            {words.cancel}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
