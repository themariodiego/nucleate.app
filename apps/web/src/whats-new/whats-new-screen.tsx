import { dayOf, timeZoneOrDevice } from '@nucleate/shared';
import type { ReleaseEmailPreview, ReleaseNoteItem, ReleasesList } from '@nucleate/shared/releases';
import { Link } from '@tanstack/react-router';
import { useCallback, useRef, useState } from 'react';
import { requiresAccessCheck, wasAnswered } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { whatsNewWords } from '../text/whats-new';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { giveKeyboardTo, keyboardIsOnPage, oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { Tag } from '../ui/tag';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { previewReleaseEmail, readReleases, sendReleaseEmail } from './releases-api';
export { default as UpdateBanner } from '../pwa/update-banner';

const words = whatsNewWords.screen;

function formatPublishedDay(isoDate: string): string {
  return dayOf(new Date(`${isoDate}T12:00:00Z`), 'UTC');
}

const waitingList = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-16">
      {[0, 1].map((key) => (
        <Card key={key} className="grid grid-cols-1 gap-12">
          <div className="flex flex-wrap items-center gap-8">
            <span className="inline-block rounded-control bg-line px-8 py-4 text-body-sm">
              <span className="invisible">{words.versionLabel('1.3.0')}</span>
            </span>
            {waitingLine('12 Dec 2026')}
          </div>
          {waitingLine('Updates without losing your place', 'text-title-sm')}
          {waitingBlock('h-48 rounded-field')}
        </Card>
      ))}
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

function ReleaseCard({
  release,
  canSend,
  timeZone,
  chapterSlug,
  memberId,
  guard,
  onSent,
}: {
  release: ReleaseNoteItem;
  canSend: boolean;
  timeZone: string;
  chapterSlug: string;
  memberId: string;
  guard: ReturnType<typeof useTabMember<ReleasesList>>['guard'];
  onSent: (version: string, sent: NonNullable<ReleaseNoteItem['sent']>) => void;
}) {
  const showToast = useToast();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [preview, setPreview] = useState<ReleaseEmailPreview>();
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
            setPreview(answer);
            if (answer.alreadySent) onSent(release.version, answer.alreadySent);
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
    setPreview(undefined);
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
                setPreview(undefined);
              } else {
                showToast({ message: words.noRecipientsToast });
              }
              return;
            }
            onSent(release.version, answer.sent);
            setPreview(undefined);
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

  return (
    <Card className="grid grid-cols-1 gap-16">
      <div className="grid w-fit max-w-form grid-cols-1 gap-8">
        <div className="flex flex-wrap items-center gap-8">
          <Tag>{words.versionLabel(release.version)}</Tag>
          <time dateTime={release.publishedAt} className="text-body-sm text-ink-soft">
            {formatPublishedDay(release.publishedAt)}
          </time>
        </div>
        <h2 ref={headingRef} tabIndex={-1} className="text-title-sm text-ink">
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
              <p role="status" className="w-fit max-w-form text-body-sm text-ink-soft">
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
                <div className="grid w-fit max-w-form grid-cols-1 gap-4">
                  <h3 className="text-body text-ink">{words.previewTitle}</h3>
                  <p className="text-body-sm text-ink">
                    {words.previewSubject}: {preview.subject}
                  </p>
                  <p className="text-body-sm text-ink-soft">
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
                    disabled={preview.recipientCount === 0}
                    {...oncePerGesture(onSend)}
                  >
                    {words.sendButton}
                  </Button>
                  <Button
                    variant="quiet"
                    dense
                    disabled={sending}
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

/**
 * `/<chapter>/whats-new` (story 12.3): lists each release in plain words, newest first.
 * Leads can preview the email (subject, body, and recipient count — never member emails) and send
 * it to opted-in chapter members after reading the preview.
 */
export function WhatsNewScreen() {
  const { chapter, member } = useMe();
  const titleProps = useTitleTakesKeyboard();
  const zone = timeZoneOrDevice(member.timeZone);
  const { state, guard } = useTabMember(chapter.slug, member.id, readReleases, undefined, true);

  const handleSent = useCallback(
    (version: string, sent: NonNullable<ReleaseNoteItem['sent']>) => {
      const snap = guard.snapshot();
      const ticket = guard.ticket();
      if (!ticket || snap.kind !== 'ready') return;
      ticket.update({
        memberId: member.id,
        data: {
          ...snap.data,
          releases: snap.data.releases.map((item) =>
            item.version === version ? { ...item, sent } : item,
          ),
        },
      });
    },
    [guard, member.id],
  );

  const fallback =
    state.kind === 'changed' ? (
      <Card>
        <MemberChanged heading />
      </Card>
    ) : state.kind === 'refused' ? (
      requiresAccessCheck(state.error) ? (
        <Card>
          <MemberChanged error={state.error} heading />
        </Card>
      ) : (
        <Card className="grid grid-cols-1 gap-16">
          <h1 {...titleProps} className="text-title sm:text-title-lg">
            {words.title}
          </h1>
          <NotLoaded says={words.loadFailed} retry={guard.check} announce />
        </Card>
      )
    ) : (
      <div className="grid grid-cols-1 gap-16">
        <Card className="grid grid-cols-1 gap-8">
          <h1 {...titleProps} className="text-title sm:text-title-lg">
            {words.title}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
        </Card>
        {waitingList}
      </div>
    );

  return (
    <VerifiedPanel
      data={state.kind === 'ready' ? state.data : undefined}
      fallback={fallback}
      recovery={state.kind === 'changed' || state.kind === 'refused'}
      ticket={guard.ticket}
    >
      {(data) => (
        <div className="grid grid-cols-1 gap-16">
          <Card className="grid grid-cols-1 gap-12">
            <div className="grid w-fit max-w-form grid-cols-1 gap-8">
              <h1 {...titleProps} className="text-title sm:text-title-lg">
                {words.title}
              </h1>
              <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
            </div>
            <div className="flex flex-wrap items-center gap-12 text-body-sm text-ink-soft">
              <span>{data.optedIn ? words.emailNoteOn : words.emailNoteOff}</span>
              <Link
                to="/$chapter/profile"
                params={{ chapter: chapter.slug }}
                state={{ pressed: true }}
                className="inline-flex min-h-control-dense items-center text-ink underline underline-offset-4 hover:no-underline"
              >
                {words.managePreference}
              </Link>
            </div>
          </Card>

          {data.releases.length === 0 ? (
            <Card>
              <EmptyState>{words.empty}</EmptyState>
            </Card>
          ) : (
            data.releases.map((release) => (
              <ReleaseCard
                key={release.version}
                release={release}
                canSend={data.canSend}
                timeZone={zone}
                chapterSlug={chapter.slug}
                memberId={member.id}
                guard={guard}
                onSent={handleSent}
              />
            ))
          )}
        </div>
      )}
    </VerifiedPanel>
  );
}
