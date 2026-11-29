import { taskLimits, type FeedItem } from '@nucleate/shared';
import { Heart, MessageCircle } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { api, useAnswer } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Chip, chipLook } from '../ui/chip';
import { TextArea } from '../ui/field';
import { Icon } from '../ui/icon';
import { NotLoaded } from '../ui/not-loaded';
import { Bar } from '../ui/skeleton';
import { useKeptDraft } from '../use-comment-draft';

const words = text.feed;
type Discussion = Awaited<ReturnType<typeof api.feedComments>>;

function Comments({ item, onCount }: { item: string; onCount: (n: number) => void }) {
  const { chapter, member } = useMe();
  const loaded = useAnswer(() => api.feedComments(chapter.slug, item));
  const [posted, setPosted] = useState<Discussion>();
  const entries = posted ?? (loaded.state === 'ready' ? loaded.data : undefined);
  useEffect(() => {
    if (entries) onCount(entries.length);
  }, [entries, onCount]);
  const [draft, change] = useKeptDraft(`feed-comment:${chapter.slug}:${member.id}:${item}`);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const post = async () => {
    if (saving || !draft?.submissionId || !draft.text.trim()) return;
    setSaving(true);
    setError('');
    try {
      const entries = await api.feedComments(chapter.slug, item, {
        id: draft.submissionId,
        body: draft.text,
      });
      if (!field.current) return;
      setPosted(entries);
      change(undefined);
      if (document.activeElement === submit.current) field.current.focus();
    } catch {
      setError(text.tasks.activity.notKept);
    } finally {
      setSaving(false);
    }
  };
  if (loaded.state === 'loading')
    return (
      <p aria-busy>
        <Bar>{words.noComments}</Bar>
      </p>
    );
  if (loaded.state === 'refused')
    return <NotLoaded says={words.commentsFailed} retry={loaded.retry} />;
  const comments = posted ?? loaded.data;
  return (
    <div className="grid grid-cols-1 gap-12 border-l border-line pl-12 text-body-sm">
      {comments.length === 0 && <p className="text-ink-soft">{words.noComments}</p>}
      {comments.map(({ id, by, body }) => (
        <div key={id} className="grid gap-4 wrap-anywhere">
          <p className="text-ink-soft">{by}</p>
          <p className="whitespace-pre-wrap">{body}</p>
        </div>
      ))}
      <TextArea
        ref={field}
        label={words.addComment}
        value={draft?.text ?? ''}
        readOnly={saving}
        maxLength={taskLimits.text}
        error={error || undefined}
        onChange={(e) => {
          change({ text: e.target.value, mentions: [], submissionId: crypto.randomUUID() });
        }}
      />
      <div>
        <Button
          ref={submit}
          variant="secondary"
          dense
          loading={saving}
          aria-disabled={saving || !draft?.text.trim()}
          onClick={() => void post()}
        >
          {words.post}
        </Button>
      </div>
    </div>
  );
}

export function FeedActions({ item }: { item: FeedItem }) {
  const { chapter } = useMe();
  const [cheer, setCheer] = useState(item.feedback ?? { cheers: 0, cheered: false });
  const [count, setCount] = useState(item.feedback?.comments ?? 0);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [touched, setTouched] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();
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
          onClick={() => void change()}
        >
          {words.cheer(cheer.cheers)}
        </Chip>
        <button
          ref={toggle}
          type="button"
          className={chipLook(open)}
          aria-expanded={open}
          aria-controls={id}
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
      <div
        id={id}
        hidden={!open}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false);
            toggle.current?.focus();
          }
        }}
      >
        {open && <Comments item={item.id} onCount={setCount} />}
      </div>
    </>
  );
}
