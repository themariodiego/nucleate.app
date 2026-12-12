import { dayOf, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import { connectorStatusSchema, type ConnectorStatus } from '@nucleate/shared/connector';
import { useCallback, useRef, useState } from 'react';
import { ask, requiresAccessCheck, wasAnswered } from '../api';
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
import { useToast } from '../ui/toast';
import { useMemberRows } from '../use-member-rows';

/** Reads the signed-in member’s Claude connector status in this chapter. */
const readConnectorStatus = async (chapter: string, member: string): Promise<ConnectorStatus> =>
  connectorStatusSchema.parse(
    await (
      await ask(`/api/c/${chapter}/connector/approvals`, 'GET', undefined, {
        'X-Expected-Member': member,
      })
    ).json(),
  );

const waiting = (
  <div aria-hidden className="grid w-fit max-w-form grid-cols-1 gap-4">
    {waitingLine(words.connected, 'text-body')}
    {waitingLine(words.notConnectedHint)}
  </div>
);

/**
 * A member’s own Claude connector card on `/<chapter>/profile` (story 11.2): shows whether Claude
 * is connected in this chapter, when it last worked, and lets the member disconnect it at once.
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
    void ask(`/api/c/${chapter.slug}/connector/approvals`, 'DELETE', undefined, {
      'X-Expected-Member': member.id,
    })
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
        <div
          className={
            loaded.data.connected
              ? 'grid grid-cols-1 justify-items-start gap-16'
              : 'grid grid-cols-1 justify-items-start'
          }
        >
          <div
            role="group"
            aria-label={words.statusLabel}
            className="grid w-fit max-w-form grid-cols-1 gap-4"
          >
            <p className="text-body">
              {loaded.data.connected ? words.connected : words.notConnected}
            </p>
            <p className="text-body-sm text-ink-soft">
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
          <KeyboardPlace elseTo={title}>
            {loaded.data.connected && (
              <Button
                variant="secondary"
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
