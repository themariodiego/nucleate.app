import { dayOf, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import {
  parseSlackWebhookUrl,
  slackUpdateKinds,
  type SlackConfigResponse,
  type SlackUpdateKind,
  type SlackUpdates,
} from '@nucleate/shared/slack';
import { useId, useRef, useState, type SubmitEvent } from 'react';
import { memberChanged, refusalOf } from '../api';
import { ProposalMemberChanged } from '../events/proposal-sign-in';
import { useMe } from '../shell/chapter';
import { slackWords as words, text } from '../text';
import { AskSheet } from '../ui/ask-sheet';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field } from '../ui/field';
import { useLeaveGuard } from '../ui/leave-guard';
import { NotLoaded } from '../ui/not-loaded';
import { Tag } from '../ui/tag';
import { titleLink } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { fetchSlackConfig, saveSlackConfigApi, sendSlackTestApi } from './slack-api';

function updatesDiffer(a: SlackUpdates, b: SlackUpdates): boolean {
  return slackUpdateKinds.some((kind) => a[kind] !== b[kind]);
}

function SlackPanel({
  chapter,
  member,
  config,
  apply,
  recheck,
  onDirtyChange,
}: {
  chapter: string;
  member: string;
  config: SlackConfigResponse;
  apply: (next: SlackConfigResponse) => void;
  recheck: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const zone = timeZoneOrDevice(useMe().member.timeZone);
  const showToast = useToast();
  const [webhookInput, setWebhookInput] = useState('');
  const [draftUpdates, setDraftUpdates] = useState<SlackUpdates | null>(null);
  const [webhookError, setWebhookError] = useState<string>();
  const [errorNumber, setErrorNumber] = useState(0);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [askDisconnect, setAskDisconnect] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const webhookFieldRef = useRef<HTMLInputElement>(null);

  const updates = draftUpdates ?? config.updates;
  const dirty =
    webhookInput.trim() !== '' ||
    (draftUpdates !== null && updatesDiffer(draftUpdates, config.updates));
  onDirtyChange(dirty);

  const toggleUpdate = (kind: SlackUpdateKind, checked: boolean) => {
    const next = { ...updates, [kind]: checked };
    setDraftUpdates(updatesDiffer(next, config.updates) ? next : null);
    setStatusNote('');
  };

  const handleSave = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || testing) return;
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
    setWebhookError(undefined);
    setSaving(true);
    setStatusNote('');
    void saveSlackConfigApi(chapter, member, {
      ...(trimmed ? { webhookUrl: trimmed } : {}),
      updates,
    })
      .then((answer) => {
        apply(answer.data);
        setWebhookInput('');
        setDraftUpdates(null);
        onDirtyChange(false);
        setStatusNote(words.saved);
        showToast({ message: words.saved });
      })
      .catch((error: unknown) => {
        if (memberChanged(error) || refusalOf(error) === 'signed-out') {
          recheck();
          return;
        }
        showToast({ message: words.notSaved });
      })
      .finally(() => {
        setSaving(false);
      });
  };

  const handleTest = () => {
    if (saving || testing || !config.hasWebhook) return;
    setTesting(true);
    setStatusNote('');
    void sendSlackTestApi(chapter, member)
      .then((result) => {
        if ('refused' in result) {
          setStatusNote(words.noWebhook);
          showToast({ message: words.noWebhook });
          return;
        }
        apply(result.data.config);
        setStatusNote(words.testSent);
        showToast({ message: words.testSent });
      })
      .catch((error: unknown) => {
        if (memberChanged(error) || refusalOf(error) === 'signed-out') {
          recheck();
          return;
        }
        showToast({ message: words.testFailed });
      })
      .finally(() => {
        setTesting(false);
      });
  };

  const handleDisconnect = () => {
    setAskDisconnect(false);
    if (saving || testing) return;
    setSaving(true);
    setStatusNote('');
    void saveSlackConfigApi(chapter, member, { webhookUrl: null })
      .then((answer) => {
        apply(answer.data);
        setWebhookInput('');
        setDraftUpdates(null);
        onDirtyChange(false);
        setStatusNote(words.disconnected);
        showToast({ message: words.disconnected });
      })
      .catch((error: unknown) => {
        if (memberChanged(error) || refusalOf(error) === 'signed-out') {
          recheck();
          return;
        }
        showToast({ message: words.notSaved });
      })
      .finally(() => {
        setSaving(false);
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
            if (statusNote) setStatusNote('');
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

        <div className="flex flex-wrap items-center gap-12">
          <Button type="submit" variant="secondary" loading={saving}>
            {words.save}
          </Button>
          <Button
            variant="secondary"
            loading={testing}
            aria-disabled={!config.hasWebhook || saving || testing || undefined}
            onClick={handleTest}
          >
            {words.sendTest}
          </Button>
          {config.hasWebhook && (
            <Button
              variant="quiet"
              aria-disabled={saving || testing || undefined}
              onClick={() => {
                setAskDisconnect(true);
              }}
            >
              {words.disconnect}
            </Button>
          )}
        </div>

        {statusNote && (
          <p role="status" className="w-fit max-w-form text-body-sm text-ink-soft">
            {statusNote}
          </p>
        )}
      </form>

      <div className="grid grid-cols-1 gap-12 border-t border-line pt-16">
        <h3 className="text-body">{words.recentPosts}</h3>
        {config.recentPosts.length === 0 ? (
          <p className="w-fit max-w-form text-body-sm text-ink-soft">{words.noPosts}</p>
        ) : (
          <ul aria-label={words.recentPosts} className="grid grid-cols-1 divide-y divide-line">
            {config.recentPosts.map((post) => {
              const at = new Date(post.deliveredAt ?? post.createdAt);
              return (
                <li key={post.id} className="grid grid-cols-1 gap-4 py-12 first:pt-0 last:pb-0">
                  <p className="w-fit max-w-form text-body-sm wrap-anywhere">{post.text}</p>
                  <p className="text-caption text-ink-soft">
                    {words.statuses[post.status]} ·{' '}
                    <time dateTime={at.toISOString()}>
                      {text.when(dayOf(at, zone), timeOfDay(at, zone))}
                    </time>
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>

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

/**
 * Lead-only Slack updates card on `/<chapter>/settings` (story 11.4).
 * Keeps webhook hints, choices and recent posts inside `VerifiedPanel` so private state stays off
 * the document while the tab is covered or the signed-in member changes.
 */
export function SlackCard({
  chapter,
  member,
  hidden,
}: {
  chapter: string;
  member: string;
  hidden: boolean;
}) {
  const headingId = useId();
  const dirtyRef = useRef(false);
  const { state, guard } = useTabMember(chapter, member, fetchSlackConfig);
  const ready = state.kind === 'ready' ? state.data : undefined;
  const leaveGuard = useLeaveGuard(() => Boolean(guard.ticket()) && dirtyRef.current);

  const apply = (next: SlackConfigResponse) => {
    const ticket = guard.ticket();
    if (ticket) ticket.update({ memberId: next.memberId, data: next });
  };

  const fallback =
    state.kind === 'checking' ? (
      <p className="text-body-sm text-ink-soft">{text.load.waiting}</p>
    ) : state.kind === 'changed' ? (
      <ProposalMemberChanged focus />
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
    <section aria-labelledby={headingId} hidden={hidden}>
      <Card className="grid grid-cols-1 gap-16">
        <div className="grid grid-cols-1 gap-8">
          <h2 id={headingId} className="text-title-sm">
            {words.title}
          </h2>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>
        <VerifiedPanel data={ready} fallback={fallback} ticket={guard.ticket} keepsSheets>
          {(config) => (
            <SlackPanel
              chapter={chapter}
              member={member}
              config={config}
              apply={apply}
              recheck={guard.check}
              onDirtyChange={(dirty) => {
                dirtyRef.current = dirty;
              }}
            />
          )}
        </VerifiedPanel>
      </Card>
      {leaveGuard}
    </section>
  );
}
