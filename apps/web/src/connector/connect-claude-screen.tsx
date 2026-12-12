import { dayOf, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import { connectorAddressFor, type ConnectorStatus } from '@nucleate/shared/connector';
import { Link } from '@tanstack/react-router';
import { Check, Copy } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { refusalOf, requiresAccessCheck } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { claudeSettingsWords, connectClaudeWords as words } from '../text/connector';
import { AskSheet } from '../ui/ask-sheet';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { giveKeyboardTo, oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { inSentence } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { disconnectConnector, readConnectorStatus } from './connector-api';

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
  const { ref: titleRef, tabIndex: titleTabIndex } = useTitleTakesKeyboard();
  const checkHeading = useRef<HTMLHeadingElement>(null);
  const stepsId = useId();
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [asking, setAsking] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const copiedTimer = useRef<number | undefined>(undefined);
  const checkBusy = useRef(false);
  const disconnectBusy = useRef(false);

  const address = connectorAddressFor(window.location.origin);
  const zone = timeZoneOrDevice(member.timeZone);

  useEffect(
    () => () => {
      if (copiedTimer.current !== undefined) window.clearTimeout(copiedTimer.current);
    },
    [],
  );

  const beforeCover = useCallback(() => {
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

  const copyAddress = () => {
    void (async () => {
      try {
        await navigator.clipboard.writeText(address);
        setCopied(true);
        if (copiedTimer.current !== undefined) window.clearTimeout(copiedTimer.current);
        copiedTimer.current = window.setTimeout(() => {
          setCopied(false);
        }, 2000);
        showToast({ message: words.copiedAddress });
      } catch {
        showToast({ message: words.copyFailed });
      }
    })();
  };

  const checkConnection = () => {
    if (checkBusy.current) return;
    const ticket = guard.ticket();
    if (!ticket) return;
    checkBusy.current = true;
    setChecking(true);
    void readConnectorStatus(chapter.slug, member.id)
      .then(
        async (next) => {
          await ticket.resume((sameVisit, fresh) => {
            if (sameVisit) ticket.update({ memberId: member.id, data: next });
            const resolved = sameVisit ? next : fresh;
            showToast({
              message: resolved.connected ? words.checkedConnected : words.checkedNotConnected,
            });
          }, true);
        },
        async (error: unknown) => {
          if (requiresAccessCheck(error)) {
            if (ticket.current()) guard.deny(error);
            return;
          }
          await ticket.resume(() => {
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
    disconnectBusy.current = true;
    setAsking(false);
    setDisconnecting(true);
    void disconnectConnector(chapter.slug, member.id)
      .then(
        async () => {
          await ticket.resume((sameVisit) => {
            if (sameVisit) {
              ticket.update({
                memberId: member.id,
                data: { connected: false, approvalCount: 0, lastUsedAt: null },
              });
            }
            showToast({ message: claudeSettingsWords.disconnected });
            giveKeyboardTo(checkHeading.current);
          }, true);
        },
        async (error: unknown) => {
          if (requiresAccessCheck(error)) {
            if (ticket.current()) guard.deny(error);
            return;
          }
          await ticket.resume(() => {
            showToast({ message: claudeSettingsWords.disconnectFailed });
          });
        },
      )
      .finally(() => {
        disconnectBusy.current = false;
        setDisconnecting(false);
      });
  };

  const refused = state.kind === 'refused' ? refusalOf(state.error) : undefined;
  const recovery = state.kind === 'changed' || state.kind === 'refused';
  const fallback =
    state.kind === 'changed' || refused === 'signed-out' ? (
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
      <Card className="grid grid-cols-1 gap-8">
        <Link
          to="/$chapter/profile"
          params={{ chapter: chapter.slug }}
          state={{ pressed: true }}
          className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
        >
          {words.back}
        </Link>
        <div className="grid grid-cols-1 gap-24">
          <div className="grid grid-cols-1 gap-8">
            <h1
              ref={titleRef}
              tabIndex={titleTabIndex}
              className="text-title break-words sm:text-title-lg"
            >
              {words.title}
            </h1>
            <p className="text-body-sm leading-reading text-ink-soft">
              {words.whatFor(chapter.name)}
            </p>
          </div>
          <section aria-labelledby={stepsId} className="grid grid-cols-1 gap-16">
            <h2 id={stepsId} className="text-title-sm">
              {words.stepsHeading}
            </h2>
            <ol className="grid grid-cols-1 gap-16">
              <li className="grid grid-cols-1 justify-items-start gap-12">
                <div className="grid grid-cols-1 gap-4">
                  <p className="text-body">{words.step1Title}</p>
                  <p className="text-body-sm leading-reading text-ink-soft">{words.step1Body}</p>
                </div>
                <div className="grid w-full grid-cols-1 gap-4 rounded-field border border-line bg-canvas px-16 py-12">
                  <p className="text-caption text-ink-soft">{words.addressLabel}</p>
                  <code
                    data-testid="connector-address"
                    className="block w-fit max-w-full text-body-sm wrap-anywhere select-all"
                  >
                    {address}
                  </code>
                </div>
                <Button variant="primary" dense {...oncePerGesture(copyAddress)}>
                  <Icon icon={copied ? Check : Copy} />
                  {words.copyAddress}
                </Button>
              </li>
              <li className="grid grid-cols-1 gap-4">
                <p className="text-body">{words.step2Title}</p>
                <p className="text-body-sm leading-reading text-ink-soft">{words.step2Body}</p>
              </li>
              <li className="grid grid-cols-1 gap-4">
                <p className="text-body">{words.step3Title}</p>
                <p className="text-body-sm leading-reading text-ink-soft">
                  {words.step3Body(chapter.name)}
                </p>
              </li>
            </ol>
          </section>
          <p className="border-t border-line pt-16 text-body-sm leading-reading text-ink-soft">
            {words.planNote}
          </p>
        </div>
      </Card>
      <Card aria-busy={state.kind === 'checking' || undefined} className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h2 ref={checkHeading} tabIndex={-1} className="text-title-sm">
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
                data-testid="claude-check-status"
                role="status"
                aria-live="polite"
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
