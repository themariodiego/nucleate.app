import { dayOf, timeOfDay } from '@nucleate/shared';
import {
  feedbackLimits,
  type FeedbackStatus,
  type HandleFeedback,
  type LeadFeedbackItem,
} from '@nucleate/shared/feedback';
import { useEffect, useRef, useState } from 'react';
import { feedbackWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { EmptyState } from '../ui/empty-state';
import { TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { Tag } from '../ui/tag';

function FeedbackInboxItem({
  item,
  timeZone,
  saving,
  passing,
  onDirtyChange,
  onSave,
  onPass,
}: {
  item: LeadFeedbackItem;
  timeZone: string;
  saving: boolean;
  passing: boolean;
  onDirtyChange: (id: string, dirty: boolean) => void;
  onSave: (id: string, change: HandleFeedback) => Promise<boolean>;
  onPass: (id: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<FeedbackStatus>(item.status);
  const [reply, setReply] = useState(item.reply ?? '');
  const statusRef = useRef<HTMLSelectElement>(null);
  const updateButtonRef = useRef<HTMLButtonElement>(null);

  const dirty =
    editing && (saving || status !== item.status || reply.trim() !== (item.reply ?? ''));
  useEffect(() => {
    onDirtyChange(item.id, dirty);
    return () => {
      onDirtyChange(item.id, false);
    };
  }, [dirty, item.id, onDirtyChange]);

  const at = new Date(item.createdAt);
  const when = text.when(dayOf(at, timeZone), timeOfDay(at, timeZone));
  const sender = item.senderName ?? words.inbox.senderFallback;
  const passedDay = item.passedToMaintainersAt
    ? dayOf(new Date(item.passedToMaintainersAt), timeZone)
    : null;

  function startEditing() {
    setStatus(item.status);
    setReply(item.reply ?? '');
    setEditing(true);
    queueMicrotask(() => {
      statusRef.current?.focus();
    });
  }

  function cancelEditing() {
    if (saving) return;
    setEditing(false);
    queueMicrotask(() => {
      updateButtonRef.current?.focus();
    });
  }

  async function submit() {
    const ok = await onSave(item.id, { status, reply: reply.trim() || null });
    if (ok) setEditing(false);
  }

  return (
    <li className="grid grid-cols-1 gap-12 py-16 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-8">
        <Tag>{words.kinds[item.kind]}</Tag>
        <Tag>{words.statuses[item.status]}</Tag>
        <span className="text-body-sm text-ink-soft">
          {sender} · <time dateTime={item.createdAt}>{when}</time>
        </span>
      </div>
      <p className="w-fit max-w-full whitespace-pre-wrap wrap-anywhere text-body leading-reading">
        {item.body}
      </p>
      <p className="w-fit max-w-full wrap-anywhere text-body-sm text-ink-soft">
        {words.itemMeta(item.page, item.appVersion)}
      </p>
      {item.reply && !editing && (
        <div className="grid w-fit max-w-full grid-cols-1 gap-4 rounded-field border border-line bg-canvas px-16 py-12">
          <p className="text-caption text-ink-soft">
            {item.repliedByName ? words.inbox.repliedBy(item.repliedByName) : words.replyLabel}
          </p>
          <p className="w-fit max-w-full whitespace-pre-wrap wrap-anywhere text-body-sm leading-reading">
            {item.reply}
          </p>
        </div>
      )}
      <KeyboardPlace>
        {editing ? (
          <form
            noValidate
            className="grid grid-cols-1 gap-12 rounded-field border border-line bg-canvas p-16"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                cancelEditing();
              }
            }}
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <Choice
              ref={statusRef}
              label={words.inbox.status}
              name={`status-${item.id}`}
              value={status}
              options={words.statuses}
              onChange={setStatus}
            />
            <TextArea
              name={`reply-${item.id}`}
              label={words.inbox.reply}
              lines={3}
              value={reply}
              hint={words.inbox.replyHint(feedbackLimits.reply)}
              maxLength={feedbackLimits.reply}
              onChange={(event) => {
                setReply(event.target.value);
              }}
            />
            <div className="flex flex-wrap items-center gap-8">
              <Button
                type="submit"
                variant="secondary"
                dense
                loading={saving}
                {...oncePerGesture()}
              >
                {words.inbox.save}
              </Button>
              <Button
                type="button"
                variant="quiet"
                dense
                aria-disabled={saving || undefined}
                onClick={cancelEditing}
              >
                {words.inbox.cancel}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-8">
            <Button
              ref={updateButtonRef}
              type="button"
              variant="secondary"
              dense
              onClick={startEditing}
            >
              {words.inbox.update}
            </Button>
          </div>
        )}
      </KeyboardPlace>
      <KeyboardPlace>
        {passedDay ? (
          <p tabIndex={-1} className="w-fit max-w-full text-body-sm text-ink-soft">
            {item.shareNameWithMaintainers
              ? words.inbox.passedWithName(passedDay)
              : words.inbox.passedWithoutName(passedDay)}
          </p>
        ) : (
          <div className="grid justify-items-start gap-4">
            <Button
              type="button"
              variant="secondary"
              dense
              loading={passing}
              {...oncePerGesture(() => {
                void onPass(item.id);
              })}
            >
              {words.inbox.pass}
            </Button>
            <p className="w-fit max-w-full text-body-sm text-ink-soft">
              {item.shareNameWithMaintainers ? words.inbox.shareAgreed : words.inbox.shareOmitted}
            </p>
          </div>
        )}
      </KeyboardPlace>
    </li>
  );
}

/** Lead inbox list showing all chapter feedback newest first (story 10.2; R22). */
export function FeedbackInbox({
  items,
  timeZone,
  savingIds,
  passingIds,
  onDirtyChange,
  onSave,
  onPass,
}: {
  items: LeadFeedbackItem[];
  timeZone: string;
  savingIds: ReadonlySet<string>;
  passingIds: ReadonlySet<string>;
  onDirtyChange: (id: string, dirty: boolean) => void;
  onSave: (id: string, change: HandleFeedback) => Promise<boolean>;
  onPass: (id: string) => Promise<boolean>;
}) {
  if (items.length === 0) return <EmptyState>{words.inbox.empty}</EmptyState>;
  return (
    <ul aria-label={words.inbox.list} className="grid grid-cols-1 divide-y divide-line">
      {items.map((item) => (
        <FeedbackInboxItem
          key={item.id}
          item={item}
          timeZone={timeZone}
          saving={savingIds.has(item.id)}
          passing={passingIds.has(item.id)}
          onDirtyChange={onDirtyChange}
          onSave={onSave}
          onPass={onPass}
        />
      ))}
    </ul>
  );
}
