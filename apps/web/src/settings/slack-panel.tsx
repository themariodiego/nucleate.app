import {
  parseSlackWebhookUrl,
  slackUpdateKinds,
  type SlackConfigResponse,
  type SlackUpdateKind,
  type SlackUpdates,
} from '@nucleate/shared/slack';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { memberChanged, refusalOf } from '../api';
import type { MemberAnswer } from '../tab-member';
import { slackWords as words } from '../text';
import { AskSheet } from '../ui/ask-sheet';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { giveKeyboardTo, keyboardIsOnPage, oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { Tag } from '../ui/tag';
import { useToast } from '../ui/toast';
import { saveSlackConfigApi, sendSlackTestApi } from './slack-api';
import { SlackPostsList } from './slack-posts-list';

export interface SlackTicket {
  current(): boolean;
  report(error: unknown): void;
  update(answer: MemberAnswer<SlackConfigResponse>): boolean;
  resume(
    deliver: (sameVisit: boolean, data: SlackConfigResponse) => void,
    refreshOnReturn?: boolean,
  ): Promise<boolean>;
}

function updatesDiffer(a: SlackUpdates, b: SlackUpdates): boolean {
  return slackUpdateKinds.some((kind) => a[kind] !== b[kind]);
}

/** Interactive Slack webhook form, action bar, disconnect confirmation and recent posts list. */
export function SlackPanel({
  chapter,
  member,
  config,
  getTicket,
  recheck,
  onSaved,
  onDirtyChange,
}: {
  chapter: string;
  member: string;
  config: SlackConfigResponse;
  getTicket: () => SlackTicket | undefined;
  recheck: () => void;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const showToast = useToast();
  const [webhookInput, setWebhookInput] = useState('');
  const [draftUpdates, setDraftUpdates] = useState<SlackUpdates | null>(null);
  const [webhookError, setWebhookError] = useState<string>();
  const [errorNumber, setErrorNumber] = useState(0);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [askDisconnect, setAskDisconnect] = useState(false);
  const busyRef = useRef(false);
  const webhookFieldRef = useRef<HTMLInputElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const hadWebhookRef = useRef(config.hasWebhook);

  const updates = draftUpdates ?? config.updates;
  const busy = saving || testing || disconnecting;
  const dirty =
    webhookInput.trim() !== '' ||
    (draftUpdates !== null && updatesDiffer(draftUpdates, config.updates));

  useEffect(() => {
    onDirtyChange(dirty);
    return () => {
      onDirtyChange(false);
    };
  }, [dirty, onDirtyChange]);

  // After disconnecting removes the Disconnect button and closes the sheet, never drop focus to <body>.
  useEffect(() => {
    const justDisconnected = hadWebhookRef.current && !config.hasWebhook;
    hadWebhookRef.current = config.hasWebhook;
    if (justDisconnected && keyboardIsOnPage()) giveKeyboardTo(saveButtonRef.current);
  }, [config.hasWebhook]);

  const toggleUpdate = (kind: SlackUpdateKind, checked: boolean) => {
    const next = { ...updates, [kind]: checked };
    setDraftUpdates(updatesDiffer(next, config.updates) ? next : null);
  };

  const handleFailure = async (ticket: SlackTicket, error: unknown, fallbackMessage: string) => {
    ticket.report(error);
    const refusal = refusalOf(error);
    if (memberChanged(error) || refusal === 'signed-out' || refusal === 'not-allowed') {
      if (ticket.current()) recheck();
      return;
    }
    await ticket.resume(() => {
      showToast({ message: fallbackMessage });
    }, true);
  };

  const handleSave = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busyRef.current) return;
    const trimmed = webhookInput.trim();
    if (!config.hasWebhook && !trimmed) {
      setWebhookError(words.webhookNeeded);
      setErrorNumber((n) => n + 1);
      webhookFieldRef.current?.focus();
      return;
    }
    if (trimmed && !parseSlackWebhookUrl(trimmed)) {
      setWebhookError(words.webhookInvalid);
      setErrorNumber((n) => n + 1);
      webhookFieldRef.current?.focus();
      return;
    }
    const ticket = getTicket();
    if (!ticket) return;
    setWebhookError(undefined);
    busyRef.current = true;
    setSaving(true);
    void saveSlackConfigApi(chapter, member, {
      ...(trimmed ? { webhookUrl: trimmed } : {}),
      updates,
    })
      .then((answer) =>
        ticket.resume((sameVisit) => {
          if (sameVisit) ticket.update(answer);
          setWebhookInput('');
          setDraftUpdates(null);
          showToast({ message: words.saved });
          onSaved();
        }, true),
      )
      .catch((error: unknown) => handleFailure(ticket, error, words.notSaved))
      .finally(() => {
        busyRef.current = false;
        setSaving(false);
      });
  };

  const handleTest = () => {
    if (busyRef.current || !config.hasWebhook) return;
    const ticket = getTicket();
    if (!ticket) return;
    busyRef.current = true;
    setTesting(true);
    void sendSlackTestApi(chapter, member)
      .then((result) => {
        if ('refused' in result) {
          return ticket.resume(() => {
            showToast({ message: words.noWebhook });
          }, true);
        }
        return ticket.resume((sameVisit) => {
          if (sameVisit) ticket.update({ memberId: result.memberId, data: result.data.config });
          showToast({ message: words.testSent });
        }, true);
      })
      .catch((error: unknown) => handleFailure(ticket, error, words.testFailed))
      .finally(() => {
        busyRef.current = false;
        setTesting(false);
      });
  };

  const handleDisconnect = () => {
    setAskDisconnect(false);
    if (busyRef.current) return;
    const ticket = getTicket();
    if (!ticket) return;
    busyRef.current = true;
    setDisconnecting(true);
    void saveSlackConfigApi(chapter, member, { webhookUrl: null })
      .then((answer) =>
        ticket.resume((sameVisit) => {
          if (sameVisit) ticket.update(answer);
          setWebhookInput('');
          setDraftUpdates(null);
          showToast({ message: words.disconnected });
          onSaved();
          if (keyboardIsOnPage()) giveKeyboardTo(saveButtonRef.current);
        }, true),
      )
      .catch((error: unknown) => handleFailure(ticket, error, words.notSaved))
      .finally(() => {
        busyRef.current = false;
        setDisconnecting(false);
      });
  };

  return (
    <div className="grid grid-cols-1 gap-24">
      {config.hasWebhook && config.webhookHint && (
        <div className="grid w-fit max-w-form grid-cols-1 gap-8">
          <div className="flex flex-wrap items-center gap-8">
            <Tag>{words.connected}</Tag>
          </div>
          <p className="w-fit max-w-form text-body-sm text-ink-soft wrap-anywhere">
            {config.webhookHint}
          </p>
        </div>
      )}

      {/* Unnamed form so SettingsForm remains the page's unique role="form". */}
      <form noValidate onSubmit={handleSave} className="grid grid-cols-1 gap-24">
        <Field
          ref={webhookFieldRef}
          label={words.webhookLabel}
          type="url"
          autoComplete="off"
          spellCheck={false}
          hint={config.hasWebhook ? words.webhookHintSaved : words.webhookHintNew}
          error={webhookError}
          errorNumber={errorNumber}
          steady
          value={webhookInput}
          onChange={(event) => {
            setWebhookInput(event.target.value);
            if (webhookError) setWebhookError(undefined);
          }}
        />

        <fieldset className="grid grid-cols-1 gap-8">
          <legend className="text-body-sm">{words.updatesLegend}</legend>
          <div className="grid grid-cols-1 gap-4">
            {slackUpdateKinds.map((kind) => (
              <label
                key={kind}
                className="flex min-h-control-dense w-fit max-w-form cursor-pointer items-center gap-12 text-body"
              >
                <input
                  type="checkbox"
                  className="size-16 shrink-0 accent-ink"
                  checked={updates[kind]}
                  onChange={(event) => {
                    toggleUpdate(kind, event.target.checked);
                  }}
                />
                <span>{words.updates[kind]}</span>
              </label>
            ))}
          </div>
          <p className="w-fit max-w-form text-body-sm text-ink-soft">{words.privacyNote}</p>
        </fieldset>

        <KeyboardPlace elseTo={saveButtonRef}>
          <div className="flex flex-wrap items-center gap-12">
            <Button
              ref={saveButtonRef}
              type="submit"
              variant="secondary"
              loading={saving}
              aria-disabled={busy || undefined}
              {...oncePerGesture()}
            >
              {words.save}
            </Button>
            <Button
              variant="secondary"
              loading={testing}
              aria-disabled={!config.hasWebhook || busy || undefined}
              {...oncePerGesture(handleTest)}
            >
              {words.sendTest}
            </Button>
            {config.hasWebhook && (
              <Button
                variant="quiet"
                dense
                loading={disconnecting}
                aria-disabled={busy || undefined}
                {...oncePerGesture(() => {
                  if (!busyRef.current) setAskDisconnect(true);
                })}
              >
                {words.disconnect}
              </Button>
            )}
          </div>
        </KeyboardPlace>
      </form>

      <SlackPostsList posts={config.recentPosts} />

      <AskSheet
        open={askDisconnect}
        asked={words.disconnectSheet}
        onCancel={() => {
          setAskDisconnect(false);
        }}
        onConfirm={handleDisconnect}
      />
    </div>
  );
}
