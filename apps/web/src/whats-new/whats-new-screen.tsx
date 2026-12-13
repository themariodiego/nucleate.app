import { timeZoneOrDevice } from '@nucleate/shared';
import type { ReleaseEmailPreview, ReleaseNoteItem } from '@nucleate/shared/releases';
import { Link } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { whatsNewWords } from '../text/whats-new';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { ReleaseCard } from './release-card';
import { readReleases } from './releases-api';

const words = whatsNewWords.screen;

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

/**
 * `/<chapter>/whats-new` (story 12.3): lists each release in plain words, newest first.
 * Leads can preview one release email at a time (subject, body, and recipient count — never
 * member emails) and send it to opted-in chapter members after reading the preview.
 */
export function WhatsNewScreen() {
  const { chapter, member } = useMe();
  const titleProps = useTitleTakesKeyboard();
  const zone = timeZoneOrDevice(member.timeZone);
  const [activePreview, setActivePreview] = useState<
    { version: string; preview: ReleaseEmailPreview } | undefined
  >();
  const clearPreview = useCallback(() => {
    setActivePreview(undefined);
  }, []);
  const { state, guard } = useTabMember(chapter.slug, member.id, readReleases, clearPreview, true);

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
          <h1 {...titleProps} className="w-fit max-w-full text-title sm:text-title-lg">
            {words.title}
          </h1>
          <NotLoaded says={words.loadFailed} retry={guard.check} announce />
        </Card>
      )
    ) : (
      <div className="grid grid-cols-1 gap-16">
        <Card className="grid grid-cols-1 gap-12">
          <div className="grid grid-cols-1 gap-8">
            <h1 {...titleProps} className="w-fit max-w-full text-title sm:text-title-lg">
              {words.title}
            </h1>
            <p className="text-body-sm leading-reading text-ink-soft">{words.whatFor}</p>
          </div>
          <div aria-hidden className="flex flex-wrap items-center gap-12">
            {waitingLine(words.emailNoteOff)}
            <span className="inline-flex min-h-control-dense items-center">
              {waitingLine(words.managePreference)}
            </span>
          </div>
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
            <div className="grid grid-cols-1 gap-8">
              <h1 {...titleProps} className="w-fit max-w-full text-title sm:text-title-lg">
                {words.title}
              </h1>
              <p className="text-body-sm leading-reading text-ink-soft">{words.whatFor}</p>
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
                preview={
                  activePreview?.version === release.version ? activePreview.preview : undefined
                }
                onPreviewLoaded={(preview) => {
                  setActivePreview({ version: release.version, preview });
                }}
                onPreviewClosed={() => {
                  setActivePreview((curr) =>
                    curr?.version === release.version ? undefined : curr,
                  );
                }}
                onNoRecipients={() => {
                  setActivePreview((curr) =>
                    curr?.version === release.version
                      ? { ...curr, preview: { ...curr.preview, recipientCount: 0 } }
                      : curr,
                  );
                }}
                onAlreadySent={() => {
                  setActivePreview((curr) =>
                    curr?.version === release.version ? undefined : curr,
                  );
                  guard.check();
                }}
                onSent={handleSent}
              />
            ))
          )}
        </div>
      )}
    </VerifiedPanel>
  );
}
