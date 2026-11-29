import { taskLimits, type FeedItem } from '@nucleate/shared';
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
import { api, useAnswer } from '../api';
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

type PostState = 'idle' | 'saving' | 'failed';
const discussionLayout = 'grid grid-cols-1 gap-12 border-l border-line pl-12 text-body-sm';

function Comments({
  item,
  onCount,
  keptDraft: [draft, change, clearSubmitted],
  status,
  onStatus,
  toggle,
}: {
  item: string;
  onCount: (n: number) => void;
  keptDraft: ReturnType<typeof useKeptDraft>;
  status: PostState;
  onStatus: (status: PostState) => void;
  toggle: RefObject<HTMLButtonElement | null>;
}) {
  const { chapter, member } = useMe();
  const loaded = useAnswer(() => api.feedComments(chapter.slug, item));
  const [posted, setPosted] = useState<Discussion>();
  const entries = posted ?? (loaded.state === 'ready' ? loaded.data : undefined);
  const [pending, setPending] = useState<Discussion[number]>();
  const field = useRef<HTMLTextAreaElement>(null);
  const retrying = useRef(false);
  useLayoutEffect(() => {
    if (!retrying.current || loaded.state === 'loading') return;
    retrying.current = false;
    if (document.activeElement === toggle.current) field.current?.focus();
  }, [loaded.state, toggle]);
  useEffect(() => {
    if (entries) onCount(entries.length);
  }, [entries, onCount]);
  const post = async () => {
    if (!entries || pending || !draft?.text.trim()) return;
    const id = draft.submissionId ?? crypto.randomUUID();
    if (!draft.submissionId) change({ ...draft, submissionId: id });
    const entry = { id: `${member.id}:${id}`, by: member.name, body: draft.text.trim() };
    setPending(entry);
    onStatus('saving');
    onCount(including(entries, entry).length);
    field.current?.focus();
    try {
      const saved = await api.feedComments(chapter.slug, item, { id, body: entry.body });
      setPosted(saved);
      onCount(saved.length);
      clearSubmitted(id);
      onStatus('idle');
    } catch {
      onCount(entries.length);
      onStatus('failed');
    } finally {
      setPending(undefined);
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
  // Keep the submitted draft on disk until acknowledged. A new edit gets its own submission ID.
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
      <TextArea
        ref={field}
        label={words.addComment}
        value={writing}
        maxLength={taskLimits.text}
        error={status === 'failed' ? words.postFailed : undefined}
        onChange={(e) => {
          change({ text: e.target.value, mentions: [], submissionId: crypto.randomUUID() });
        }}
      />
      <div>
        <Button
          variant="secondary"
          dense
          loading={status === 'saving'}
          disabled={status !== 'saving' && !writing.trim()}
          onClick={() => void post()}
        >
          {words.post}
        </Button>
      </div>
    </div>
  );
}

export function FeedActions({ item }: { item: FeedItem }) {
  const { chapter, member } = useMe();
  const keptDraft = useKeptDraft(`feed-comment:${chapter.slug}:${member.id}:${item.id}`);
  const [cheer, setCheer] = useState(item.feedback ?? { cheers: 0, cheered: false });
  const [count, setCount] = useState(item.feedback?.comments ?? 0);
  const [open, setOpen] = useState(false);
  const [postState, setPostState] = useState<PostState>('idle');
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
    if (saving) return;
    const on = !cheer.cheered;
    setSaving(true);
    setFailed(false);
    setTouched(true);
    setCheer({ cheered: on, cheers: cheer.cheers + (on ? 1 : -1) });
    try {
      setCheer(await api.cheer(chapter.slug, item.id, on));
    } catch {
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
      {!open && postState === 'failed' && (
        <p role="alert" className="text-body-sm text-red-ink">
          {words.postFailed}
        </p>
      )}
      <div id={id} hidden={!open} onKeyDown={dismiss}>
        {(open || postState === 'saving') && (
          <Comments
            item={item.id}
            onCount={setCount}
            keptDraft={keptDraft}
            status={postState}
            onStatus={setPostState}
            toggle={toggle}
          />
        )}
      </div>
    </>
  );
}
