import {
  guideContentSchema,
  guideDraftSchema,
  guideLimits,
  type GuideContent,
  type Playbook,
} from '@nucleate/shared';
import { useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { api, memberChanged } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { useStoredDraft } from '../use-comment-draft';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field, TextArea } from '../ui/field';
import { GuideBody } from './guide-body';

const words = text.playbooks;
export function GuideEditor({ guide }: { guide?: Playbook }) {
  const { chapter, member } = useMe();
  const navigate = useNavigate();
  const scope = `guide:${chapter.slug}:${member.id}`;
  const creation = useStoredDraft(scope + ':new', guideDraftSchema);
  const edit = useStoredDraft(scope + ':edit:' + (guide?.id ?? ''), guideDraftSchema);
  // A creation may already exist on the server if its first answer was lost.
  const [kept, keep, clear] = !guide || creation[0]?.id === guide.id ? creation : edit;
  const [initial] = useState(() => ({
    id: guide?.id ?? crypto.randomUUID(),
    base: guide?.version ?? null,
    submissionId: crypto.randomUUID(),
    content: guide
      ? { title: guide.title, category: guide.category, purpose: guide.purpose, body: guide.body }
      : { title: '', category: '', purpose: '', body: '' },
  }));
  const draft = kept ?? initial;
  const { content, id } = draft;
  const newer = guide && guide.version > (draft.base ?? 0);
  const mounted = useRef<HTMLDivElement>(null);
  const [invalid, setInvalid] = useState<(keyof GuideContent)[]>([]);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const titleFocus = useTitleTakesKeyboard(true);
  const reader = () =>
    navigate({
      to: '/$chapter/playbooks/$id',
      params: { chapter: chapter.slug, id },
      state: { pressed: true },
    });
  const close = () =>
    guide
      ? reader()
      : navigate({
          to: '/$chapter/$place',
          params: { chapter: chapter.slug, place: 'playbooks' },
          state: { pressed: true },
        });
  const field = (name: keyof GuideContent) => ({
    label: words[name],
    name,
    error: invalid.includes(name) ? words.required[name] : undefined,
    value: content[name],
    maxLength: guideLimits[name],
    required: true,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setError('');
      setInvalid(invalid.filter((field) => field !== name));
      keep({
        ...draft,
        submissionId: crypto.randomUUID(),
        content: { ...content, [name]: event.target.value },
      });
    },
  });
  const publish = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.publishGuide(
        chapter.slug,
        id,
        draft.base === null ? { content } : { base: draft.base, content },
        member.id,
      );
      if (result === 'saved') {
        clear(draft.submissionId);
        if (mounted.current) await reader();
      } else setError(words.conflict);
    } catch (error) {
      setError(memberChanged(error) ? words.memberChanged : words.saveFailed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card ref={mounted} className="grid grid-cols-1 gap-24">
      <h1
        key={String(preview)}
        {...titleFocus}
        className="text-title wrap-anywhere sm:text-title-lg"
      >
        {preview ? words.preview : guide ? words.edit : words.write}
      </h1>
      {newer && (
        <div role="alert" className="grid justify-items-start gap-8">
          <p>{words.newerDraft(guide.version)}</p>
          <div className="flex flex-wrap gap-8">
            <Button variant="secondary" disabled={busy} onClick={() => void reader()}>
              {words.openGuide}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                mounted.current?.querySelector('h1')?.focus();
                keep({ ...draft, base: guide.version, submissionId: crypto.randomUUID() });
                setPreview(false);
                setError('');
              }}
            >
              {words.continueFrom(guide.version)}
            </Button>
          </div>
        </div>
      )}
      {preview ? (
        <>
          <header className="grid gap-8 wrap-anywhere">
            <p className="text-caption text-ink-soft">{content.category}</p>
            <h2 className="text-title">{content.title}</h2>
            <p>{content.purpose}</p>
          </header>
          <GuideBody body={content.body} />
          <div className="flex flex-wrap gap-8">
            <Button loading={busy} onClick={() => void publish()}>
              {words.publish}
            </Button>
            <Button
              disabled={busy}
              variant="secondary"
              onClick={() => {
                setPreview(false);
              }}
            >
              {words.backToEdit}
            </Button>
          </div>
        </>
      ) : (
        <form
          className="grid grid-cols-1 gap-16"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = guideContentSchema.safeParse(content);
            if (!parsed.success) {
              const names = (
                Object.keys(guideContentSchema.shape) as (keyof GuideContent)[]
              ).filter((name) => parsed.error.issues.some((issue) => issue.path[0] === name));
              setInvalid(names);
              const first = names[0] && event.currentTarget.elements.namedItem(names[0]);
              if (first instanceof HTMLElement) first.focus();
              return;
            }
            keep({ ...draft, content: parsed.data });
            setError('');
            setPreview(true);
          }}
        >
          <Field {...field('title')} />
          <Field {...field('category')} />
          <Field {...field('purpose')} />
          <TextArea {...field('body')} hint={words.format} />
          <div className="flex flex-wrap gap-8">
            <Button type="submit">{words.preview}</Button>
            <Button
              variant="secondary"
              onClick={() => {
                clear(draft.submissionId);
                void close();
              }}
            >
              {words.cancel}
            </Button>
          </div>
        </form>
      )}
      {error && !(error === words.conflict && newer) && (
        <div role="alert" className="grid justify-items-start gap-8">
          <p>{error}</p>
          {error === words.conflict && (
            <Button variant="secondary" onClick={() => void reader()}>
              {words.openGuide}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
