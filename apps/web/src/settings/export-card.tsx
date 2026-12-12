import { useId, useRef, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { privacyApi, saveDownload } from '../privacy/privacy-api';
import { chapterExportWords as words } from '../text/privacy';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { oncePerGesture } from '../ui/keyboard';
import { useToast } from '../ui/toast';
import { useVerifiedTickets } from '../ui/verified-panel';

/**
 * Lead-only chapter content export card on `/<chapter>/settings` (story 12.4, AC3).
 * Downloads shared chapter content as JSON without exposing any private member data.
 */
export function ExportCard({
  chapter,
  member,
  onChanged,
}: {
  chapter: string;
  member: string;
  onChanged: () => void;
}) {
  const showToast = useToast();
  const getTicket = useVerifiedTickets();
  const headingId = useId();
  const [exporting, setExporting] = useState(false);
  const busy = useRef(false);

  const handleExport = () => {
    if (busy.current) return;
    const ticket = getTicket();
    if (!ticket) return;
    busy.current = true;
    setExporting(true);
    void privacyApi
      .exportChapterContent(chapter, member)
      .then(
        ({ blob, filename }) =>
          ticket.resume(() => {
            saveDownload(blob, filename);
            showToast({ message: words.exported });
          }),
        (error: unknown) => {
          if (requiresAccessCheck(error)) {
            if (ticket.current()) onChanged();
            return;
          }
          return ticket.resume(() => {
            showToast({ message: words.exportFailed });
          });
        },
      )
      .finally(() => {
        busy.current = false;
        setExporting(false);
      });
  };

  return (
    <section aria-labelledby={headingId}>
      <Card className="grid grid-cols-1 justify-items-start gap-16">
        <div className="grid grid-cols-1 gap-8">
          <h2 id={headingId} className="text-title-sm">
            {words.title}
          </h2>
          <p className="w-fit max-w-form leading-reading text-body-sm text-ink-soft">
            {words.whatFor}
          </p>
        </div>
        <Button variant="secondary" dense loading={exporting} {...oncePerGesture(handleExport)}>
          {words.exportButton}
        </Button>
      </Card>
    </section>
  );
}
