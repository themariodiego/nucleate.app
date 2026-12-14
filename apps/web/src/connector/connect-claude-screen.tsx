import { dayOf, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import { connectorAddressFor, type ConnectorStatus } from '@nucleate/shared/connector';
import { useCallback, useId, useRef, useState } from 'react';
import { requiresAccessCheck, wasAnswered } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { claudeSettingsWords, connectClaudeWords as words } from '../text/connector';
import { AskSheet } from '../ui/ask-sheet';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { giveKeyboardTo, keyboardIsOnPage, oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { disconnectConnector, readConnectorStatus } from './connector-api';
import { ConnectClaudeSteps } from './setup-steps';

const waiting = (
  <>
    <span className="sr-only">{text.load.waiting}</span>
    <div aria-hidden className="grid grid-cols-1 justify-items-start gap-16">
      <div className="grid grid-cols-1 gap-4">
        {waitingLine(words.connected, 'text-body')}
        {waitingLine(words.notConnectedHint)}
      </div>
      <div className="inline-flex h-control-dense items-center rounded-control bg-line px-24 text-body">
        <span className="invisible">{words.checkButton}</span>
      </div>
    </div>
  </>
);

function statusDetail(status: ConnectorStatus, zone: string): string {
  if (!status.connected) return words.notConnectedHint;
  if (!status.lastUsedAt) return words.connectedNotUsedYet;
  const at = new Date(status.lastUsedAt);
  return words.lastWorked(dayOf(at, zone), timeOfDay(at, zone));
}

/**
 * `/<chapter>/profile/claude` (story 11.3): plain-English steps to connect Claude to the member’s
 * chapter, a one-click address copy button, a live connection check showing when Claude last
 * worked, and immediate disconnect.
 */
export function ConnectClaudeScreen() {
  const { chapter, member } = useMe();
  const showToast = useToast();
  const checkHeading = useRef<HTMLHeadingElement>(null);
  const checkHeadingId = useId();
  const [checking, setChecking] = useState(false);
  const [asking, setAsking] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const checkBusy = useRef(false);
  const disconnectBusy = useRef(false);
  const statusSeq = useRef(0);

  const address = connectorAddressFor(window.location.origin);
  const zone = timeZoneOrDevice(member.timeZone);

  const beforeCover = useCallback(() => {
    statusSeq.current += 1;
    setAsking(false);
  }, []);

  const read = useCallback(
    async (slug: string, expected: string) => ({
      memberId: expected,
      data: await readConnectorStatus(slug, expected),
    }),
    [],
  );

  const { state, guard } = useTabMember(chapter.slug, member.id, read, beforeCover, true);

  const checkConnection = () => {
    if (checkBusy.current || disconnectBusy.current) return;
    const ticket = guard.ticket();
    if (!ticket) return;
    const seq = ++statusSeq.current;
    checkBusy.current = true;
    setChecking(true);
    void readConnectorStatus(chapter.slug, member.id)
      .then(
        async (next) => {
          if (seq !== statusSeq.current) return;
          await ticket.resume((sameVisit, fresh) => {
            if (seq !== statusSeq.current) return;
            if (sameVisit) ticket.update({ memberId: member.id, data: next });
            const resolved = sameVisit ? next : fresh;
            showToast({
              message: resolved.connected ? words.checkedConnected : words.checkedNotConnected,
            });
          }, true);
        },
        async (error: unknown) => {
          if (seq !== statusSeq.current) return;
          if (requiresAccessCheck(error)) {
            if (ticket.current()) guard.deny(error);
            return;
          }
          await ticket.resume(() => {
            if (seq !== statusSeq.current) return;
            showToast({ message: words.checkFailed });
          });
        },
      )
      .finally(() => {
        checkBusy.current = false;
        setChecking(false);
      });
  };

  const disconnect = () => {
    if (disconnectBusy.current) return;
    const ticket = guard.ticket();
    if (!ticket) {
      setAsking(false);
      return;
    }
    const seq = ++statusSeq.current;
    disconnectBusy.current = true;
    setAsking(false);
    setDisconnecting(true);
    void disconnectConnector(chapter.slug, member.id)
      .then(
        async () => {
          await ticket.resume((sameVisit) => {
            if (sameVisit && seq === statusSeq.current) {
              ticket.update({
                memberId: member.id,
                data: { connected: false, approvalCount: 0, lastUsedAt: null },
              });
            }
            showToast({ message: claudeSettingsWords.disconnected });
            if (sameVisit && keyboardIsOnPage()) giveKeyboardTo(checkHeading.current);
          }, true);
        },
        async (error: unknown) => {
          if (requiresAccessCheck(error)) {
            if (ticket.current()) guard.deny(error);
            return;
          }
          const answered = wasAnswered(error);
          await ticket.resume((sameVisit) => {
            showToast({ message: claudeSettingsWords.disconnectFailed });
            if (sameVisit && !answered) guard.check();
          }, !answered);
        },
      )
      .finally(() => {
        disconnectBusy.current = false;
        setDisconnecting(false);
      });
  };

  const recovery = state.kind === 'changed' || state.kind === 'refused';
  const fallback =
    state.kind === 'changed' || (state.kind === 'refused' && requiresAccessCheck(state.error)) ? (
      <MemberChanged error={state.kind === 'refused' ? state.error : undefined} />
    ) : state.kind === 'refused' ? (
      <NotLoaded
        says={claudeSettingsWords.failed}
        retry={guard.check}
        returnFocus={checkHeading}
        announce
      />
    ) : (
      waiting
    );

  return (
    <>
      <ConnectClaudeSteps address={address} chapterName={chapter.name} chapterSlug={chapter.slug} />
      <Card aria-busy={state.kind === 'checking' || undefined} className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h2 ref={checkHeading} id={checkHeadingId} tabIndex={-1} className="text-title-sm">
            {words.checkHeading}
          </h2>
          <p className="text-body-sm text-ink-soft">{words.checkWhatFor}</p>
        </div>
        <VerifiedPanel
          key={member.id}
          data={state.kind === 'ready' ? state.data : undefined}
          ticket={guard.ticket}
          fallback={fallback}
          recovery={recovery}
        >
          {(status) => (
            <div className="grid grid-cols-1 justify-items-start gap-16">
              <div
                role="status"
                aria-live="polite"
                aria-labelledby={checkHeadingId}
                className="grid w-fit max-w-form grid-cols-1 gap-4"
              >
                <p className="text-body">
                  {status.connected ? words.connected : words.notConnectedYet}
                </p>
                <p className="text-body-sm text-ink-soft">{statusDetail(status, zone)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-12">
                <Button
                  variant="secondary"
                  dense
                  loading={checking}
                  {...oncePerGesture(checkConnection)}
                >
                  {words.checkButton}
                </Button>
                <KeyboardPlace elseTo={checkHeading}>
                  {status.connected && (
                    <Button
                      variant="secondary"
                      dense
                      loading={disconnecting}
                      {...oncePerGesture(() => {
                        setAsking(true);
                      })}
                    >
                      {claudeSettingsWords.disconnect}
                    </Button>
                  )}
                </KeyboardPlace>
              </div>
            </div>
          )}
        </VerifiedPanel>
        <AskSheet
          open={asking}
          asked={claudeSettingsWords.disconnectAsk}
          onCancel={() => {
            setAsking(false);
          }}
          onConfirm={disconnect}
        />
      </Card>
    </>
  );
}
