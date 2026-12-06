import { taskLimits, type CommentDraft, type FeedItem } from '@nucleate/shared';
import { Heart, MessageCircle } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type KeyboardEvent,
} from 'react';
import { denyRecipient } from '../notifications/recipient-check';
import { useVerifiedTickets } from '../ui/verified-panel';
import { api, responseStatus, useAnswer } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Chip, chipLook } from '../ui/chip';
import { TextArea } from '../ui/field';
import { Icon } from '../ui/icon';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { oncePerGesture } from '../ui/keyboard';
import { useKeptDraft } from '../use-comment-draft';

const words = text.feed;
type Discussion = Awaited<ReturnType<typeof api.feedComments>>;

// A retry may refer to a comment already saved before its earlier response was lost.
function including(entries: Discussion, pending?: Discussion[number]) {
  return pending && !entries.some((entry) => entry.id === pending.id)
    ? [...entries, pending]
    : entries;
}

type KeptDraft = ReturnType<typeof useKeptDraft>;
const discussionLayout = 'grid grid-cols-1 gap-12 border-l border-line pl-12 text-body-sm';

function Comments({
  item,
  onCount,
  keptDraft: [draft, change, clearSubmitted],
  submission: [submitted, remember, forget],
  saving,
  onSaving,
  toggle,
}: {
  item: string;
  onCount: (n: number) => void;
  keptDraft: KeptDraft;
  submission: KeptDraft;
  saving: boolean;
  onSaving: (value: boolean) => void;
  toggle: RefObject<HTMLButtonElement | null>;
}) {
  const { chapter, member } = useMe();
  const getTicket = useVerifiedTickets();
  const loaded = useAnswer(() => api.feedComments(chapter.slug, item, member.id));
  const [posted, setPosted] = useState<Discussion>();
  const entries = posted ?? (loaded.state === 'ready' ? loaded.data : undefined);
  const [pending, setPending] = useState<Discussion[number]>();
  const field = useRef<HTMLTextAreaElement>(null);
  const postButton = useRef<HTMLButtonElement>(null);
  const settledOnPost = useRef(false);
  const retrying = useRef(false);
  useLayoutEffect(() => {
    if (saving || !settledOnPost.current) return;
    settledOnPost.current = false;
    const button = postButton.current;
    const active = document.activeElement;
    if (button?.disabled && (active === document.body || active === button)) field.current?.focus();
  }, [saving]);
  useLayoutEffect(() => {
    if (!retrying.current || loaded.state === 'loading') return;
    retrying.current = false;
    if (document.activeElement === toggle.current) field.current?.focus();
  }, [loaded.state, toggle]);
  useEffect(() => {
    if (entries) onCount(entries.length);
  }, [entries, onCount]);
  // A reload can outlive the response. A fresh read containing the same server ID also
  // acknowledges the submission, including when a retry was never needed.
  useEffect(() => {
    const id = submitted?.submissionId;
    if (!saving && id && entries?.some((entry) => entry.id === `${member.id}:${id}`)) {
      forget(id);
      clearSubmitted(id);
    }
  }, [entries, saving, submitted, member.id, forget, clearSubmitted]);
  const post = async (original: CommentDraft | undefined) => {
    const ticket = getTicket();
    if (!ticket || !entries || saving || !original?.text.trim()) return;
    const id = original.submissionId ?? crypto.randomUUID();
    const submission = { ...original, submissionId: id };
    // Keep an independent copy before issuing the write. Typing the next comment may
    // replace the composer at any time, even before this request leaves the browser.
    remember(submission);
    if (!original.submissionId) change(submission);
    const entry = { id: `${member.id}:${id}`, by: member.name, body: original.text.trim() };
    setPending(entry);
    onSaving(true);
    onCount(including(entries, entry).length);
    field.current?.focus();
    try {
      const saved = await api.feedComments(chapter.slug, item, member.id, { id, body: entry.body });
      setPosted(saved);
      onCount(saved.length);
      clearSubmitted(id);
      forget(id);
    } catch (error) {
      if (ticket.current() && responseStatus(error) !== 404)
        denyRecipient(chapter.slug, member.id, error);
      onCount(entries.length);
    } finally {
      // A reader can Tab to or past Post while waiting. Remember who has focus before
      // the settled render can disable the button and move the keyboard to the body.
      settledOnPost.current = postButton.current === document.activeElement;
      setPending(undefined);
      onSaving(false);
    }
  };
  if (loaded.state === 'loading')
    return (
      <div className={discussionLayout} aria-busy>
        <div aria-hidden className="grid gap-12">
          {waitingLine(words.noComments)}
          <div className="grid gap-8">
            {waitingLine(words.addComment)}
            {waitingBlock('h-96 rounded-field')}
          </div>
          <div className="inline-flex h-control-dense items-center justify-self-start rounded-control bg-line px-24 text-body">
            <span className="invisible">{words.post}</span>
          </div>
        </div>
        <p className="sr-only">{text.load.waiting}</p>
      </div>
    );
  if (loaded.state === 'refused')
    return (
      <NotLoaded
        says={words.commentsFailed}
        returnFocus={toggle}
        retry={() => {
          retrying.current = true;
          loaded.retry();
        }}
      />
    );
  const comments = including(entries ?? loaded.data, pending);
  const unconfirmed = !saving && submitted;
  const separate = unconfirmed && unconfirmed.submissionId !== draft?.submissionId;
  const writing = pending?.id === `${member.id}:${draft?.submissionId}` ? '' : (draft?.text ?? '');
  return (
    <div className={discussionLayout}>
      {comments.length === 0 && <p className="text-ink-soft">{words.noComments}</p>}
      {comments.map(({ id, by, body }) => (
        <div key={id} className="grid justify-self-start gap-4 wrap-anywhere">
          <p className="text-ink-soft">{by}</p>
          <p className="whitespace-pre-wrap leading-reading">{body}</p>
        </div>
      ))}
      {unconfirmed && (
        <div className="grid justify-items-start gap-8">
          <p role="alert" className="text-body-sm text-red-ink">
            {words.postFailed}
          </p>
          {separate && (
            <blockquote className="leading-reading wrap-anywhere whitespace-pre-wrap">
              {submitted.text}
            </blockquote>
          )}
          <p className="text-ink-soft">{words.discardHint}</p>
          <div className="flex flex-wrap gap-8">
            {separate && (
              <Button variant="secondary" dense {...oncePerGesture(() => void post(submitted))}>
                {text.load.retry}
              </Button>
            )}
            <Button
              variant="quiet"
              dense
              {...oncePerGesture(() => {
                const id = submitted.submissionId;
                if (!id) return;
                forget(id);
                clearSubmitted(id);
                // The PUT may already have committed. Read it back without resending or deleting it.
                setPosted(undefined);
                toggle.current?.focus();
                retrying.current = true;
                loaded.retry();
              })}
            >
              {words.discardRetry}
            </Button>
          </div>
        </div>
      )}
      <TextArea
        ref={field}
        label={words.addComment}
        value={writing}
        maxLength={taskLimits.text}
        onChange={(e) => {
          change({ text: e.target.value, mentions: [], submissionId: crypto.randomUUID() });
        }}
      />
      <div>
        <Button
          ref={postButton}
          variant="secondary"
          dense
          loading={saving}
          disabled={Boolean(separate) || (!saving && !writing.trim())}
          {...oncePerGesture(() => void post(draft))}
        >
          {unconfirmed && !separate ? text.load.retry : words.post}
        </Button>
      </div>
    </div>
  );
}

export function FeedActions({ item }: { item: FeedItem }) {
  const { chapter, member } = useMe();
  const getTicket = useVerifiedTickets();
  const key = `feed-comment:${chapter.slug}:${member.id}:${item.id}`;
  const keptDraft = useKeptDraft(key);
  const submission = useKeptDraft(`${key}:submitted`);
  const [cheer, setCheer] = useState(item.feedback ?? { cheers: 0, cheered: false });
  const [count, setCount] = useState(item.feedback?.comments ?? 0);
  const [open, setOpen] = useState(false);
  const [posting, setPosting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [touched, setTouched] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();
  const dismiss = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      toggle.current?.focus();
    }
  };
  const change = async () => {
    const ticket = getTicket();
    if (!ticket || saving) return;
    const on = !cheer.cheered;
    setSaving(true);
    setFailed(false);
    setTouched(true);
    setCheer({ cheered: on, cheers: cheer.cheers + (on ? 1 : -1) });
    try {
      setCheer(await api.cheer(chapter.slug, item.id, on, member.id));
    } catch (error) {
      if (ticket.current() && responseStatus(error) !== 404)
        denyRecipient(chapter.slug, member.id, error);
      setCheer(cheer);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <div
        className="feed-actions flex flex-wrap items-center gap-4"
        data-touched={touched || undefined}
      >
        <Chip
          icon={Heart}
          selected={cheer.cheered}
          aria-disabled={saving}
          {...oncePerGesture(() => void change())}
        >
          {words.cheer(cheer.cheers)}
        </Chip>
        <button
          ref={toggle}
          type="button"
          className={chipLook(open)}
          aria-expanded={open}
          aria-controls={id}
          onKeyDown={dismiss}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <Icon icon={MessageCircle} />
          {words.comments(count)}
        </button>
      </div>
      {failed && (
        <p role="alert" className="text-body-sm text-red-ink">
          {words.cheerFailed}
        </p>
      )}
      {!open && !posting && submission[0] && (
        <p role="alert" className="text-body-sm text-red-ink">
          {words.closedPostFailed}
        </p>
      )}
      <div id={id} hidden={!open} onKeyDown={dismiss}>
        {(open || posting) && (
          <Comments
            item={item.id}
            onCount={setCount}
            keptDraft={keptDraft}
            submission={submission}
            saving={posting}
            onSaving={setPosting}
            toggle={toggle}
          />
        )}
      </div>
    </>
  );
}
