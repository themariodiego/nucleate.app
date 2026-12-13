import { Link } from '@tanstack/react-router';
import { useId, useRef, useState } from 'react';
import { requiresAccessCheck, wasAnswered } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { whatsNewWords } from '../text/whats-new';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { secondaryPillLink } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { useMemberRows } from '../use-member-rows';
import { readReleasePreference, saveReleasePreference } from '../whats-new/releases-api';

const words = whatsNewWords.profileCard;

const waiting = (
  <div aria-hidden className="grid grid-cols-1 justify-items-start gap-16">
    <div className="grid w-fit max-w-form grid-cols-1 gap-4">
      <div className="flex min-h-control-dense items-center gap-12">
        <span className="size-16 shrink-0 rounded-field bg-line" />
        {waitingLine(words.emailLabel, 'text-body')}
      </div>
      {waitingLine(words.emailHint, 'text-body-sm leading-reading')}
    </div>
    <div className="inline-flex min-h-control-dense items-center rounded-control border border-transparent bg-line px-24 py-8 text-body">
      <span className="invisible">{words.openWhatsNew}</span>
    </div>
  </div>
);

/**
 * Calm card on `/<chapter>/profile` (story 12.3): links to What's new and lets any member opt in
 * to release notes by email (default OFF) without crowding the compact `More` sheet.
 */
export function ReleasesCard() {
  const { chapter, member } = useMe();
  const showToast = useToast();
  const emailHintId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [saving, setSaving] = useState(false);
  const [optimistic, setOptimistic] = useState<boolean>();
  const busy = useRef(false);

  const loaded = useMemberRows(chapter.slug, member.id, readReleasePreference, true);
  const optedIn = optimistic ?? (loaded.state === 'ready' ? loaded.data.optedIn : false);

  const onToggle = (next: boolean) => {
    if (busy.current) return;
    const ticket = loaded.guard.ticket();
    if (!ticket) return;
    busy.current = true;
    setSaving(true);
    setOptimistic(next);
    void saveReleasePreference(chapter.slug, next, member.id)
      .then(
        (saved) =>
          ticket.resume((sameVisit) => {
            if (sameVisit) ticket.update({ memberId: member.id, data: saved });
            setOptimistic(undefined);
            showToast({ message: saved.optedIn ? words.optedInToast : words.optedOutToast });
          }, true),
        (error: unknown) => {
          if (requiresAccessCheck(error)) {
            if (ticket.current()) loaded.guard.deny(error);
            setOptimistic(undefined);
            return;
          }
          const answered = wasAnswered(error);
          return ticket.resume((sameVisit) => {
            setOptimistic(undefined);
            showToast({ message: words.saveFailedToast });
            if (sameVisit && !answered) loaded.refresh();
          }, !answered);
        },
      )
      .finally(() => {
        busy.current = false;
        setSaving(false);
      });
  };

  return (
    <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h2 ref={headingRef} tabIndex={-1} className="text-title-sm">
          {words.title}
        </h2>
        <p className="text-body-sm leading-reading text-ink-soft">{words.whatFor}</p>
      </div>

      {loaded.state === 'loading' && (
        <>
          <span className="sr-only">{text.load.waiting}</span>
          {waiting}
        </>
      )}

      {loaded.state === 'ready' && (
        <div className="grid grid-cols-1 justify-items-start gap-16">
          <div
            role="group"
            aria-label={words.statusLabel}
            className="grid w-fit max-w-form grid-cols-1 gap-4"
          >
            <label className="flex min-h-control-dense w-fit cursor-pointer items-center gap-12">
              <input
                type="checkbox"
                checked={optedIn}
                aria-disabled={saving || undefined}
                aria-busy={saving || undefined}
                aria-describedby={emailHintId}
                onChange={(event) => {
                  if (saving) return;
                  onToggle(event.currentTarget.checked);
                }}
                className="size-16 shrink-0 accent-ink"
              />
              <span className="text-body">{words.emailLabel}</span>
            </label>
            <p id={emailHintId} className="text-body-sm leading-reading text-ink-soft">
              {words.emailHint}
            </p>
          </div>

          <Link
            to="/$chapter/whats-new"
            params={{ chapter: chapter.slug }}
            state={{ pressed: true }}
            className={secondaryPillLink}
          >
            {words.openWhatsNew}
          </Link>
        </div>
      )}

      {loaded.state === 'refused' && (
        <NotLoaded says={words.loadFailed} retry={loaded.retry} returnFocus={headingRef} />
      )}
    </Card>
  );
}
