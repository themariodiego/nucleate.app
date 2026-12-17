import { Link } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { privacyApi, saveDownload } from '../privacy/privacy-api';
import { clearLastPlace } from '../pwa/last-place';
import { announceSessionChange, setDeletingAccount } from '../session-change';
import { yourDataWords as words } from '../text/privacy';
import { AskSheet } from '../ui/ask-sheet';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { oncePerGesture } from '../ui/keyboard';
import { inSentence } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { useVerifiedTickets } from '../ui/verified-panel';

const privacyLinkClass = `inline-flex min-h-control-dense min-w-control-dense w-fit max-w-full items-center py-8 text-body-sm wrap-anywhere ${inSentence}`;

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
  const getTicket = useVerifiedTickets();
  const headingId = useId();
  const [downloading, setDownloading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const busy = useRef(false);

  // Close the confirmation sheet when the tab hides so <dialog> never loses modality across tab cover.
  useEffect(() => {
    if (!asking) return;
    const onHide = () => {
      if (document.hidden) setAsking(false);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [asking]);

  const handleDownload = () => {
    if (busy.current) return;
    const ticket = getTicket();
    if (!ticket) return;
    busy.current = true;
    setDownloading(true);
    void privacyApi
      .exportMyData(chapter, memberId)
      .then(
        ({ blob, filename }) =>
          ticket.resume(() => {
            saveDownload(blob, filename);
            showToast({ message: words.downloaded });
          }),
        (error: unknown) => {
          if (requiresAccessCheck(error)) {
            if (ticket.current()) onMemberChanged();
            return;
          }
          return ticket.resume(() => {
            showToast({ message: words.downloadFailed });
          });
        },
      )
      .finally(() => {
        busy.current = false;
        setDownloading(false);
      });
  };

  const handleDelete = () => {
    if (busy.current) return;
    const ticket = getTicket();
    if (!ticket) {
      setAsking(false);
      return;
    }
    busy.current = true;
    setDeletingAccount(true);
    setAsking(false);
    setRefusal(undefined);
    setDeleting(true);
    void privacyApi
      .deleteMyAccount(chapter, memberId)
      .then(
        (result) => {
          if ('refused' in result) {
            setDeletingAccount(false);
            return ticket.resume(() => {
              setRefusal(words.lastLead);
              showToast({ message: words.lastLeadToast });
            });
          }
          clearLastPlace({ forceWipeProposals: true });
          announceSessionChange('account-deleted');
          location.replace('/?deleted=1');
        },
        (error: unknown) => {
          setDeletingAccount(false);
          if (requiresAccessCheck(error)) {
            if (ticket.current()) onMemberChanged();
            return;
          }
          return ticket.resume(() => {
            showToast({ message: words.deleteFailed });
          });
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
        <div className="flex flex-wrap items-center gap-12">
          <Button
            variant="secondary"
            dense
            loading={downloading}
            {...oncePerGesture(handleDownload)}
          >
            {words.download}
          </Button>
          <Button
            variant="secondary"
            dense
            loading={deleting}
            {...oncePerGesture(() => {
              if (busy.current) return;
              setRefusal(undefined);
              setAsking(true);
            })}
          >
            {words.deleteButton}
          </Button>
        </div>
        {refusal && (
          <p role="alert" className="leading-reading text-body-sm text-red-ink">
            {refusal}
          </p>
        )}
        <Link to="/privacy" className={privacyLinkClass}>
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
