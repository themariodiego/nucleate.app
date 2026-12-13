import { dayOf } from '@nucleate/shared';
import type { ReleaseEmailPreview, ReleaseNoteItem, ReleasesList } from '@nucleate/shared/releases';
import { useId, useRef, useState } from 'react';
import { requiresAccessCheck, wasAnswered } from '../api';
import { whatsNewWords } from '../text/whats-new';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { giveKeyboardTo, keyboardIsOnPage, oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { Tag } from '../ui/tag';
import { useToast } from '../ui/toast';
import type { useTabMember } from '../use-tab-member';
import { previewReleaseEmail, sendReleaseEmail } from './releases-api';

const words = whatsNewWords.screen;

function formatPublishedDay(isoDate: string): string {
  return dayOf(new Date(`${isoDate}T12:00:00Z`), 'UTC');
}

/**
 * One release card on `/<chapter>/whats-new` (story 12.3): plain-English summary, bullet points,
 * and (for leads) a single-preview email confirmation flow that never exposes member emails.
 */
export function ReleaseCard({
  release,
  canSend,
  timeZone,
  chapterSlug,
  memberId,
  guard,
  preview,
  onPreviewLoaded,
  onPreviewClosed,
  onNoRecipients,
  onAlreadySent,
  onSent,
}: {
  release: ReleaseNoteItem;
  canSend: boolean;
  timeZone: string;
  chapterSlug: string;
  memberId: string;
  guard: ReturnType<typeof useTabMember<ReleasesList>>['guard'];
  preview: ReleaseEmailPreview | undefined;
  onPreviewLoaded: (preview: ReleaseEmailPreview) => void;
  onPreviewClosed: () => void;
  onNoRecipients: () => void;
  onAlreadySent: () => void;
  onSent: (version: string, sent: NonNullable<ReleaseNoteItem['sent']>) => void;
}) {
  const showToast = useToast();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const recipientNoteId = useId();
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);

  const onPreview = () => {
    if (busy.current) return;
    const ticket = guard.ticket();
    if (!ticket) return;
    busy.current = true;
    setLoadingPreview(true);
    setPreviewError(false);
    void previewReleaseEmail(chapterSlug, release.version, memberId)
      .then(
        (answer) =>
          ticket.resume((sameVisit) => {
            if (!sameVisit) return;
            if (answer.alreadySent) {
              onSent(release.version, answer.alreadySent);
              onPreviewClosed();
              return;
            }
            onPreviewLoaded(answer);
          }, true),
        (error: unknown) => {
          if (requiresAccessCheck(error)) {
            if (ticket.current()) guard.deny(error);
            return;
          }
          return ticket.resume((sameVisit) => {
            if (sameVisit) setPreviewError(true);
          }, true);
        },
      )
      .finally(() => {
        busy.current = false;
        setLoadingPreview(false);
      });
  };

  const onClosePreview = () => {
    if (busy.current) return;
    onPreviewClosed();
    setPreviewError(false);
  };

  const onSend = () => {
    if (busy.current || !preview || preview.recipientCount === 0) return;
    const ticket = guard.ticket();
    if (!ticket) return;
    busy.current = true;
    setSending(true);
    void sendReleaseEmail(chapterSlug, release.version, memberId)
      .then(
        (answer) =>
          ticket.resume((sameVisit) => {
            if (!sameVisit) return;
            if ('refused' in answer) {
              if (answer.refused === 'alreadySent') {
                showToast({ message: words.alreadySentToast });
                onAlreadySent();
              } else {
                showToast({ message: words.noRecipientsToast });
                onNoRecipients();
              }
              return;
            }
            onSent(release.version, answer.sent);
            onPreviewClosed();
            showToast({ message: words.sentToast });
            if (keyboardIsOnPage()) giveKeyboardTo(headingRef.current);
          }, true),
        (error: unknown) => {
          if (requiresAccessCheck(error)) {
            if (ticket.current()) guard.deny(error);
            return;
          }
          const answered = wasAnswered(error);
          return ticket.resume(() => {
            showToast({ message: words.sendFailedToast });
          }, !answered);
        },
      )
      .finally(() => {
        busy.current = false;
        setSending(false);
      });
  };

  const noRecipients = preview?.recipientCount === 0;

  return (
    <Card className="grid grid-cols-1 gap-16">
      <div className="grid grid-cols-1 gap-8">
        <div className="flex flex-wrap items-center gap-8">
          <Tag>{words.versionLabel(release.version)}</Tag>
          <time dateTime={release.publishedAt} className="text-body-sm text-ink-soft">
            {formatPublishedDay(release.publishedAt)}
          </time>
        </div>
        <h2 ref={headingRef} tabIndex={-1} className="w-fit max-w-full text-title-sm text-ink">
          {release.title}
        </h2>
        <p className="text-body leading-reading text-ink-soft">{release.summary}</p>
      </div>

      <ul className="grid list-disc grid-cols-1 gap-8 pl-24 text-body leading-reading text-ink">
        {release.changes.map((line) => (
          <li key={line} className="wrap-anywhere">
            {line}
          </li>
        ))}
      </ul>

      {canSend && (
        <div className="grid grid-cols-1 gap-16 border-t border-line pt-16">
          <KeyboardPlace elseTo={headingRef}>
            {release.sent ? (
              <p role="status" className="w-fit max-w-full text-body-sm text-ink-soft">
                {words.sentStatus(
                  dayOf(new Date(release.sent.sentAt), timeZone),
                  release.sent.recipientCount,
                )}
              </p>
            ) : !preview ? (
              <div className="grid justify-items-start gap-8">
                <Button
                  variant="secondary"
                  dense
                  loading={loadingPreview}
                  {...oncePerGesture(onPreview)}
                >
                  {words.previewButton}
                </Button>
                {previewError && (
                  <p role="alert" className="text-body-sm text-red-ink">
                    {words.previewFailed}
                  </p>
                )}
              </div>
            ) : (
              <div
                role="region"
                aria-label={words.previewTitle}
                className="grid grid-cols-1 gap-16 rounded-field border border-line bg-canvas p-16"
              >
                <div className="grid grid-cols-1 gap-4">
                  <h3 className="text-body text-ink">{words.previewTitle}</h3>
                  <p className="text-body-sm text-ink">
                    {words.previewSubject}: {preview.subject}
                  </p>
                  <p id={recipientNoteId} className="w-fit max-w-full text-body-sm text-ink-soft">
                    {preview.recipientCount > 0
                      ? words.previewRecipients(preview.recipientCount)
                      : words.previewNoRecipients}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-8 rounded-field bg-surface p-16 text-body-sm leading-reading text-ink">
                  <p className="whitespace-pre-wrap wrap-anywhere">{preview.bodyText}</p>
                </div>

                <div className="flex flex-wrap items-center gap-12">
                  <Button
                    variant="primary"
                    dense
                    loading={sending}
                    aria-disabled={noRecipients || undefined}
                    aria-describedby={noRecipients ? recipientNoteId : undefined}
                    {...oncePerGesture(onSend)}
                  >
                    {words.sendButton}
                  </Button>
                  <Button
                    variant="quiet"
                    dense
                    aria-disabled={sending || undefined}
                    {...oncePerGesture(onClosePreview)}
                  >
                    {words.hidePreview}
                  </Button>
                </div>
              </div>
            )}
          </KeyboardPlace>
        </div>
      )}
    </Card>
  );
}
