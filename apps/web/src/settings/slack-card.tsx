import { useCallback, useEffect, useId, useRef } from 'react';
import { refusalOf } from '../api';
import { ProposalMemberChanged } from '../events/proposal-sign-in';
import { slackWords as words, text } from '../text';
import { Card } from '../ui/card';
import { useLeaveGuard } from '../ui/leave-guard';
import { NotLoaded } from '../ui/not-loaded';
import { titleLink } from '../ui/title-link';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { fetchSlackConfig } from './slack-api';
import { SlackPanel } from './slack-panel';
import { slackWaiting } from './waiting';

/**
 * Lead-only Slack updates card on `/<chapter>/settings` (story 11.4).
 * Keeps webhook hints, choices and recent posts inside `VerifiedPanel` so private state stays off
 * the document while the tab is covered or the signed-in member changes.
 */
export function SlackCard({
  chapter,
  member,
  onSaved,
  onChanged,
}: {
  chapter: string;
  member: string;
  onSaved: () => void;
  onChanged?: () => void;
}) {
  const headingId = useId();
  const dirtyRef = useRef(false);
  const { state, guard } = useTabMember(chapter, member, fetchSlackConfig);
  const ready = state.kind === 'ready' ? state.data : undefined;
  const waiting = state.kind === 'checking';
  const leaveGuard = useLeaveGuard(() => Boolean(guard.ticket()) && dirtyRef.current);

  useEffect(() => {
    if (state.kind === 'changed') onChanged?.();
  }, [state.kind, onChanged]);

  const onDirtyChange = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

  const fallback = waiting ? (
    slackWaiting
  ) : state.kind === 'changed' ? (
    onChanged ? null : (
      <ProposalMemberChanged focus />
    )
  ) : state.kind === 'refused' ? (
    refusalOf(state.error) === 'signed-out' ? (
      <div className="grid gap-8">
        <p role="alert">{text.proposals.signInToRead}</p>
        <a className={titleLink} href="/">
          {text.events.signInAgain}
        </a>
      </div>
    ) : (
      <NotLoaded announce says={words.notLoaded} retry={guard.check} />
    )
  ) : null;

  return (
    <section aria-labelledby={headingId}>
      <Card aria-busy={waiting || undefined} className="grid grid-cols-1 gap-16">
        <div className="grid grid-cols-1 gap-8">
          <h2 id={headingId} className="text-title-sm">
            {words.title}
          </h2>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
          {waiting && <p className="sr-only">{text.load.waiting}</p>}
        </div>
        <VerifiedPanel data={ready} fallback={fallback} ticket={guard.ticket} keepsSheets>
          {(config) => (
            <SlackPanel
              chapter={chapter}
              member={member}
              config={config}
              getTicket={guard.ticket}
              recheck={guard.check}
              onSaved={onSaved}
              onDirtyChange={onDirtyChange}
            />
          )}
        </VerifiedPanel>
      </Card>
      {leaveGuard}
    </section>
  );
}
