import { useId, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { privacyApi, saveDownload } from '../privacy/privacy-api';
import { chapterExportWords as words } from '../text/privacy';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { useToast } from '../ui/toast';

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
  const headingId = useId();
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { blob, filename } = await privacyApi.exportChapterContent(chapter, member);
      saveDownload(blob, filename);
      showToast({ message: words.exported });
    } catch (error) {
      if (requiresAccessCheck(error)) {
        onChanged();
        return;
      }
      showToast({ message: words.exportFailed });
    } finally {
      setExporting(false);
    }
  };

  return (
    <section aria-labelledby={headingId}>
      <Card className="grid grid-cols-1 justify-items-start gap-16">
        <div className="grid grid-cols-1 gap-8">
          <h2 id={headingId} className="text-title-sm">
            {words.title}
          </h2>
          <p className="w-fit max-w-form text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>
        <Button variant="secondary" dense loading={exporting} onClick={() => void handleExport()}>
          {words.exportButton}
        </Button>
      </Card>
    </section>
  );
}
