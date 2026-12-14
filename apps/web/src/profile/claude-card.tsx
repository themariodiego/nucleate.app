import { dayOf, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useCallback, useRef, useState } from 'react';
import { requiresAccessCheck, wasAnswered } from '../api';
import { disconnectConnector, readConnectorStatus } from '../connector/connector-api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { claudeSettingsWords as words } from '../text/connector';
import { AskSheet } from '../ui/ask-sheet';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { giveKeyboardTo, keyboardIsOnPage, oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { secondaryPillLink } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { useMemberRows } from '../use-member-rows';

/** The hint keeps two lines of room in every state so connecting or loading never shifts cards below. */
const statusHint = 'text-body-sm min-h-two-lines';
/** Inside max-w-form, Connect and Disconnect wrap to two rows; reserve that height across loading and ready states. */
const actionsRow = 'flex min-h-two-controls flex-wrap content-start items-center gap-12';

const waiting = (
  <div aria-hidden className="grid grid-cols-1 justify-items-start gap-16">
    <div className="grid w-fit max-w-form grid-cols-1 gap-4">
      {waitingLine(words.connected, 'text-body')}
      {waitingLine(words.notConnectedHint, statusHint)}
    </div>
    <div className={actionsRow}>
      <div className="inline-flex min-h-control-dense items-center rounded-control border border-transparent bg-line px-24 py-8 text-body">
        <span className="invisible">{words.connectPageLink}</span>
      </div>
    </div>
  </div>
);

/**
 * A member’s own Claude connector card on `/<chapter>/profile` (stories 11.2 and 11.3): shows
 * whether Claude is connected in this chapter, when it last worked, links to the Connect Claude
 * setup and check page, and lets the member disconnect it at once.
 */
export function ClaudeCard() {
  const { chapter, member } = useMe();
  const showToast = useToast();
  const title = useRef<HTMLHeadingElement>(null);
  const [asking, setAsking] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const busy = useRef(false);

  const beforeCover = useCallback(() => {
    setAsking(false);
  }, []);

  const loaded = useMemberRows(chapter.slug, member.id, readConnectorStatus, true, beforeCover);
  const zone = timeZoneOrDevice(member.timeZone);

  const disconnect = () => {
    if (busy.current) return;
    const ticket = loaded.guard.ticket();
    if (!ticket) {
      setAsking(false);
      return;
    }
    busy.current = true;
    setAsking(false);
    setDisconnecting(true);
    void disconnectConnector(chapter.slug, member.id)
      .then(
        () =>
          ticket.resume((sameVisit) => {
            if (sameVisit) {
              ticket.update({
                memberId: member.id,
                data: { connected: false, approvalCount: 0, lastUsedAt: null },
              });
            }
            showToast({ message: words.disconnected });
            // The Disconnect button unmounts once disconnected; place keyboard on the card heading
            // only if focus did not move to another control while the request was in flight.
            if (sameVisit && keyboardIsOnPage()) giveKeyboardTo(title.current);
          }, true),
        (error: unknown) => {
          if (requiresAccessCheck(error)) {
            if (ticket.current()) loaded.guard.deny(error);
            return;
          }
          const answered = wasAnswered(error);
          return ticket.resume((sameVisit) => {
            showToast({ message: words.disconnectFailed });
            if (sameVisit && !answered) loaded.refresh();
          }, !answered);
        },
      )
      .finally(() => {
        busy.current = false;
        setDisconnecting(false);
      });
  };

  return (
    <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h2 ref={title} tabIndex={-1} className="text-title-sm">
          {words.title}
        </h2>
        <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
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
            <p className="text-body">
              {loaded.data.connected ? words.connected : words.notConnected}
            </p>
            <p className={`${statusHint} text-ink-soft`}>
              {loaded.data.connected
                ? loaded.data.lastUsedAt
                  ? words.lastWorked(
                      dayOf(new Date(loaded.data.lastUsedAt), zone),
                      timeOfDay(new Date(loaded.data.lastUsedAt), zone),
                    )
                  : words.notUsedYet
                : words.notConnectedHint}
            </p>
          </div>
          <div className={actionsRow}>
            <Link
              to="/$chapter/profile/claude"
              params={{ chapter: chapter.slug }}
              state={{ pressed: true }}
              className={secondaryPillLink}
            >
              {words.connectPageLink}
            </Link>
            <KeyboardPlace elseTo={title}>
              {loaded.data.connected && (
                <Button
                  variant="secondary"
                  dense
                  loading={disconnecting}
                  {...oncePerGesture(() => {
                    setAsking(true);
                  })}
                >
                  {words.disconnect}
                </Button>
              )}
            </KeyboardPlace>
          </div>
        </div>
      )}
      {loaded.state === 'refused' && (
        <NotLoaded says={words.failed} retry={loaded.retry} returnFocus={title} />
      )}
      <AskSheet
        open={asking}
        asked={words.disconnectAsk}
        onCancel={() => {
          setAsking(false);
        }}
        onConfirm={disconnect}
      />
    </Card>
  );
}
