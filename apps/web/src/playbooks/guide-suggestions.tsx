import { guideLimits, type Playbook } from '@nucleate/shared';
import { useRef, useState } from 'react';
import { api, useAnswer } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { TextArea } from '../ui/field';
import { NotLoaded } from '../ui/not-loaded';

const words = text.playbooks;

export function GuideSuggestions({ guide }: { guide: Playbook }) {
  const { chapter } = useMe();
  const entries = useAnswer(() => api.guideSuggestions(chapter.slug, guide.id));
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [id, setId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const submit = async () => {
    if (busy) return;
    if (!draft.trim()) {
      setError(words.emptySuggestion);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.suggestGuideChange(chapter.slug, guide.id, id, draft);
      setDraft('');
      setId(crypto.randomUUID());
      setOpen(false);
      setSent(true);
      entries.refresh();
      trigger.current?.focus();
    } catch {
      setError(words.suggestFailed);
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
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <TextArea
            autoFocus
            required
            label={words.suggestion}
            value={draft}
            maxLength={guideLimits.suggestion}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
          {error && <p role="alert">{error}</p>}
          <div>
            <Button type="submit" loading={busy}>
              {words.send}
            </Button>
          </div>
        </form>
      )}
      <div role="status">{sent && <p>{words.sent}</p>}</div>
      {entries.state === 'refused' && (
        <NotLoaded says={words.suggestionsFailed} retry={entries.retry} />
      )}
      {guide.reviewDue && entries.state === 'loading' && <p role="status">{text.load.waiting}</p>}
      {entries.state === 'ready' && (guide.reviewDue !== null || entries.data.length > 0) && (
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
