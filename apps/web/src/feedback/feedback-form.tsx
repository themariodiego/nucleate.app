import {
  feedbackDraftSchema,
  feedbackLimits,
  newFeedbackSchema,
  type FeedbackDraft,
  type NewFeedback,
} from '@nucleate/shared/feedback';
import { useId, useRef, useState } from 'react';
import { feedbackWords as words } from '../text';
import { Button } from '../ui/button';
import { TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { PillChoice } from '../ui/pill-choice';
import { useStoredDraft } from '../use-comment-draft';

const blank: FeedbackDraft = {
  submissionId: '',
  kind: 'problem',
  body: '',
  shareNameWithMaintainers: false,
};

/**
 * Feedback composer: choose problem, idea or praise, write a message, see the attached page and
 * app version, and optionally allow sharing name with maintainers. Persists drafts in browser
 * storage per member and chapter so reloads never lose what was typed, reusing the same
 * `clientId` until the submission commits while preserving any edits typed while sending.
 */
export function FeedbackForm({
  chapter,
  memberId,
  attachedPage,
  appVersion,
  sending,
  onSend,
}: {
  chapter: string;
  memberId: string;
  attachedPage: string;
  appVersion: string;
  sending: boolean;
  onSend: (item: NewFeedback, clearDraft: () => void) => void;
}) {
  const [draft, keep, , clearRevision] = useStoredDraft<FeedbackDraft>(
    `feedback:${chapter}:${memberId}`,
    feedbackDraftSchema,
  );
  const [wrong, setWrong] = useState<{ message: string; count: number }>();
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const inFlightId = useRef<string | undefined>(undefined);
  const attachedHeadingId = useId();
  const shareHintId = useId();
  const said = draft ?? blank;

  const say = (more: Partial<FeedbackDraft>) => {
    const submissionId =
      sending && (!said.submissionId || said.submissionId === inFlightId.current)
        ? crypto.randomUUID()
        : said.submissionId || crypto.randomUUID();
    keep({ ...said, ...more, submissionId });
    setWrong(undefined);
  };

  function submit() {
    if (sending) return;
    const count = (wrong?.count ?? 0) + 1;
    const clientId = said.submissionId || crypto.randomUUID();
    const parsed = newFeedbackSchema.safeParse({
      clientId,
      kind: said.kind,
      body: said.body,
      page: attachedPage,
      appVersion,
      shareNameWithMaintainers: said.shareNameWithMaintainers,
    });
    if (!parsed.success) {
      setWrong({ message: words.form.messageMissing, count });
      messageRef.current?.focus();
      return;
    }
    const sentDraft: FeedbackDraft = { ...said, submissionId: clientId };
    inFlightId.current = clientId;
    keep(sentDraft);
    setWrong(undefined);
    onSend(parsed.data, () => {
      clearRevision(sentDraft);
    });
  }

  return (
    <form
      noValidate
      className="grid grid-cols-1 gap-16"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <PillChoice
        name="kind"
        label={words.form.kind}
        value={said.kind}
        options={words.form.kinds}
        onChange={(kind) => {
          say({ kind });
        }}
      />
      <TextArea
        ref={messageRef}
        name="body"
        label={words.form.message}
        lines={3}
        value={said.body}
        error={wrong?.message}
        errorNumber={wrong?.count}
        hint={words.form.messageHint(feedbackLimits.body)}
        maxLength={feedbackLimits.body}
        steady
        onChange={(event) => {
          say({ body: event.target.value });
        }}
      />
      <section
        aria-labelledby={attachedHeadingId}
        className="grid w-fit max-w-full grid-cols-1 gap-4 rounded-field border border-line bg-canvas px-16 py-12 text-body-sm"
      >
        <p id={attachedHeadingId} className="text-caption text-ink-soft">
          {words.attachedTitle}
        </p>
        <dl className="flex flex-wrap gap-x-16 gap-y-4">
          <div className="flex flex-wrap items-baseline gap-4">
            <dt className="text-ink-soft">{words.pageLabel}</dt>
            <dd className="wrap-anywhere text-ink">{attachedPage}</dd>
          </div>
          <div className="flex flex-wrap items-baseline gap-4">
            <dt className="text-ink-soft">{words.versionLabel}</dt>
            <dd className="text-ink">{appVersion}</dd>
          </div>
        </dl>
      </section>
      <div className="grid grid-cols-1">
        <label className="flex min-h-control w-fit items-center gap-12 text-body-sm">
          <input
            type="checkbox"
            name="shareNameWithMaintainers"
            className="size-16 shrink-0 accent-ink"
            checked={said.shareNameWithMaintainers}
            aria-describedby={shareHintId}
            onChange={(event) => {
              say({ shareNameWithMaintainers: event.target.checked });
            }}
          />
          {words.form.shareName}
        </label>
        <p id={shareHintId} className="text-body-sm text-ink-soft">
          {words.form.shareNameHint}
        </p>
      </div>
      <div className="grid justify-items-start pt-4">
        <Button type="submit" loading={sending} {...oncePerGesture()}>
          {words.form.submit}
        </Button>
      </div>
    </form>
  );
}
