import { formatCvBullets, recordFilename, type OwnRecord } from '@nucleate/shared/record';
import { useEffect, useRef, type RefObject } from 'react';
import { growthWords as words } from '../text';
import { Button } from '../ui/button';
import { oncePerGesture } from '../ui/keyboard';
import { Sheet } from '../ui/sheet';
import { useToast } from '../ui/toast';

/**
 * Modal sheet showing the member's visible record formatted as ready-to-paste CV bullet points,
 * with Copy bullets, Download text, and Close last (per docs/DESIGN.md sheet button order).
 * Keeps the header and action buttons in view while scrolling only the bullet preview region,
 * marks Close as `data-sheet-start` for VerifiedPanel reopen, and restores focus to the trigger.
 */
export function CvBulletsSheet({
  record,
  open,
  onClose,
  returnFocus,
}: {
  record: OwnRecord;
  open: boolean;
  onClose: () => void;
  returnFocus?: RefObject<HTMLButtonElement | null>;
}) {
  const showToast = useToast();
  const closeButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const bullets = formatCvBullets(record, words.sections);

  useEffect(() => {
    if (open) {
      closeButton.current?.focus();
    } else if (wasOpen.current) {
      returnFocus?.current?.focus();
    }
    wasOpen.current = open;
  }, [open, returnFocus]);

  const copyBullets = async () => {
    try {
      await navigator.clipboard.writeText(bullets);
      showToast({ message: words.bulletsCopied });
    } catch {
      showToast({ message: words.bulletsCopyFailed });
    }
  };

  const downloadText = () => {
    const file = new Blob([bullets], { type: 'text/plain; charset=utf-8' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = recordFilename(record.memberName, record.chapterName, 'txt');
    link.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
    showToast({ message: words.bulletsDownloaded });
  };

  return (
    <Sheet label={words.cvSheetTitle} open={open} onClose={onClose}>
      <div className="grid grid-cols-1 gap-16">
        <div className="grid grid-cols-1 gap-8">
          <h2 className="text-title-sm">{words.cvSheetTitle}</h2>
          <p className="text-body-sm text-ink-soft">{words.cvSheetSubtitle}</p>
        </div>
        <div
          role="region"
          aria-label={words.cvTextLabel}
          tabIndex={0}
          className="grid max-h-sheet-preview grid-cols-1 gap-4 overflow-x-auto overflow-y-auto rounded-field border border-line bg-canvas p-16 text-body-sm leading-reading"
        >
          {bullets
            .trimEnd()
            .split('\n')
            .map((line, index) =>
              line === '' ? (
                <div key={index} aria-hidden className="h-8" />
              ) : (
                <p key={index} className="wrap-anywhere">
                  {line}
                </p>
              ),
            )}
        </div>
        <div className="grid grid-cols-1 gap-8">
          <Button variant="primary" {...oncePerGesture(() => void copyBullets())}>
            {words.copyBullets}
          </Button>
          <Button variant="secondary" {...oncePerGesture(downloadText)}>
            {words.downloadText}
          </Button>
          <Button ref={closeButton} data-sheet-start variant="quiet" onClick={onClose}>
            {words.close}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
