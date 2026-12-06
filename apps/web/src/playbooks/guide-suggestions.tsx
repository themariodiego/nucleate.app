import { reportMemberRefusal } from '../notifications/recipient-check';
import { useTabMember } from '../use-tab-member';
import { guideLimits, type CommentDraft, type Playbook } from '@nucleate/shared';
import { useCallback, useRef, useState } from 'react';
import { api, memberChanged } from '../api';
import { useMe } from '../shell/chapter';
import { useKeptDraft } from '../use-comment-draft';
import { text } from '../text';
import { Button } from '../ui/button';
import { TextArea } from '../ui/field';
import { NotLoaded } from '../ui/not-loaded';

const words = text.playbooks;

export function GuideSuggestions({ guide }: { guide: Playbook }) {
  const { chapter, member } = useMe();
  const key = `guide-suggestion:${chapter.slug}:${member.id}:${guide.id}`;
  const [draft, change, clear] = useKeptDraft(key);
  const [submitted, remember, forget] = useKeptDraft(key + ':submitted');
  const form = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const read = useCallback(
    async (slug: string, memberId: string) => ({
      memberId,
      data: await api.guideSuggestions(slug, guide.id, memberId),
    }),
    [guide.id],
  );
  const { state: entries, guard } = useTabMember(chapter.slug, member.id, read);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const submit = async (entry: CommentDraft | undefined) => {
    if (busy) return;
    if (!entry?.text.trim() || !entry.submissionId) {
      setError(words.emptySuggestion);
      return;
    }
    const current = guard.currentVisit();
    const id = entry.submissionId;
    remember(entry);
    setBusy(true);
    setError('');
    try {
      await api.suggestGuideChange(chapter.slug, guide.id, id, entry.text, member.id);
      forget(id);
      if (clear(id)) {
        if (form.current?.contains(document.activeElement)) trigger.current?.focus();
        setOpen(false);
      }
      setSent(true);
      if (current()) guard.check();
    } catch (error) {
      if (!current()) return;
      reportMemberRefusal(chapter.slug, member.id, error, current);
      setError(memberChanged(error) ? words.memberChanged : words.suggestFailed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="grid grid-cols-1 gap-16 border-t border-line pt-16">
      <div>
        <Button
          ref={trigger}
          variant="secondary"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setSent(false);
            setError('');
          }}
        >
          {words.suggest}
        </Button>
      </div>
      {open && (
        <form
          className="grid grid-cols-1 gap-12"
          ref={form}
          onSubmit={(event) => {
            event.preventDefault();
            void submit(submitted ?? draft);
          }}
        >
          <TextArea
            autoFocus
            ref={field}
            required={!submitted}
            label={words.suggestion}
            value={draft?.text ?? ''}
            maxLength={guideLimits.suggestion}
            onChange={(event) => {
              change({ text: event.target.value, mentions: [], submissionId: crypto.randomUUID() });
              setError('');
              setSent(false);
            }}
          />
          {submitted && submitted.submissionId !== draft?.submissionId && !busy && (
            <div className="grid gap-4">
              <p>{words.previousSuggestion}</p>
              <blockquote className="wrap-anywhere whitespace-pre-wrap">
                {submitted.text}
              </blockquote>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap gap-8">
            <Button type="submit" loading={busy}>
              {submitted && !busy ? text.load.retry : words.send}
            </Button>
            {submitted?.submissionId && !busy && (
              <Button
                variant="secondary"
                onClick={() => {
                  if (submitted.submissionId) forget(submitted.submissionId);
                  setError('');
                  field.current?.focus();
                }}
              >
                {words.dismissRetry}
              </Button>
            )}
          </div>
        </form>
      )}
      <div role="status">{sent && <p>{words.sent}</p>}</div>
      {(entries.kind === 'refused' || entries.kind === 'changed') && (
        <NotLoaded says={words.suggestionsFailed} retry={guard.check} />
      )}
      {guide.reviewDue && entries.kind === 'checking' && <p role="status">{text.load.waiting}</p>}
      {entries.kind === 'ready' && (guide.reviewDue !== null || entries.data.length > 0) && (
        <>
          <h2 className="text-title-sm">{words.suggestions}</h2>
          {entries.data.length ? (
            <ul className="grid gap-12">
              {entries.data.map((row) => (
                <li className="grid gap-4 wrap-anywhere" key={row.id}>
                  <p className="text-body-sm text-ink-soft">{row.by}</p>
                  <p className="whitespace-pre-line">{row.body}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-soft">{words.noSuggestions}</p>
          )}
        </>
      )}
    </section>
  );
}
