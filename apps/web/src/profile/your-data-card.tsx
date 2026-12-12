import { Link } from '@tanstack/react-router';
import { useId, useRef, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { privacyApi, saveDownload } from '../privacy/privacy-api';
import { yourDataWords as words } from '../text/privacy';
import { AskSheet } from '../ui/ask-sheet';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { oncePerGesture } from '../ui/keyboard';
import { titleLink } from '../ui/title-link';
import { useToast } from '../ui/toast';

/**
 * A member's own data controls on `/<chapter>/profile` (story 12.4, AC1, AC2, AC4):
 * download everything held about them as JSON, read the plain-English Privacy page,
 * or delete their account with explicit confirmation.
 */
export function YourDataCard({
  chapter,
  memberId,
  onMemberChanged,
}: {
  chapter: string;
  memberId: string;
  onMemberChanged: () => void;
}) {
  const showToast = useToast();
  const headingId = useId();
  const [downloading, setDownloading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const busy = useRef(false);

  const handleDownload = async () => {
    if (downloading || deleting) return;
    setDownloading(true);
    try {
      const { blob, filename } = await privacyApi.exportMyData(chapter, memberId);
      saveDownload(blob, filename);
      showToast({ message: words.downloaded });
    } catch (error) {
      if (requiresAccessCheck(error)) {
        onMemberChanged();
        return;
      }
      showToast({ message: words.downloadFailed });
    } finally {
      setDownloading(false);
    }
  };

  const handleDelete = () => {
    if (busy.current) return;
    busy.current = true;
    setAsking(false);
    setRefusal(undefined);
    setDeleting(true);
    void privacyApi
      .deleteMyAccount(chapter, memberId)
      .then(
        (result) => {
          if ('refused' in result) {
            setRefusal(words.lastLead);
            showToast({ message: words.lastLead });
            return;
          }
          location.replace('/?deleted=1');
        },
        (error: unknown) => {
          if (requiresAccessCheck(error)) {
            onMemberChanged();
            return;
          }
          showToast({ message: words.deleteFailed });
        },
      )
      .finally(() => {
        busy.current = false;
        setDeleting(false);
      });
  };

  return (
    <section aria-labelledby={headingId}>
      <Card className="grid grid-cols-1 justify-items-start gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h2 id={headingId} className="text-title-sm">
            {words.title}
          </h2>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>
        {refusal && (
          <p role="alert" className="text-body-sm text-red-ink">
            {refusal}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-12">
          <Button
            variant="secondary"
            dense
            loading={downloading}
            onClick={() => void handleDownload()}
          >
            {words.download}
          </Button>
          <Button
            variant="secondary"
            dense
            loading={deleting}
            {...oncePerGesture(() => {
              setRefusal(undefined);
              setAsking(true);
            })}
          >
            {words.deleteButton}
          </Button>
        </div>
        <Link to="/privacy" className={`${titleLink} text-body-sm`}>
          {words.privacyLink}
        </Link>
        <AskSheet
          open={asking}
          asked={words.deleteAsk}
          onCancel={() => {
            setAsking(false);
          }}
          onConfirm={handleDelete}
        />
      </Card>
    </section>
  );
}
