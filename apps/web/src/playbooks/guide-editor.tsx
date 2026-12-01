import {
  guideContentSchema,
  guideLimits,
  type GuideContent,
  type Playbook,
} from '@nucleate/shared';
import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { api } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field, TextArea } from '../ui/field';
import { GuideBody } from './guide-body';

const words = text.playbooks;
export function GuideEditor({ guide }: { guide?: Playbook }) {
  const { chapter } = useMe();
  const navigate = useNavigate();
  const [id] = useState(() => guide?.id ?? crypto.randomUUID());
  const [draft, setDraft] = useState<GuideContent>(
    guide ?? { title: '', purpose: '', body: '', category: '' },
  );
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
    value: draft[name],
    maxLength: guideLimits[name],
    required: true,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setError('');
      setDraft({ ...draft, [name]: event.target.value });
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
        guide ? { base: guide.version, content: draft } : { content: draft },
      );
      if (result === 'saved') await reader();
      else setError(words.conflict);
    } catch {
      setError(words.saveFailed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="grid grid-cols-1 gap-24">
      <h1
        key={String(preview)}
        {...titleFocus}
        className="text-title wrap-anywhere sm:text-title-lg"
      >
        {preview ? words.preview : guide ? words.edit : words.write}
      </h1>
      {preview ? (
        <>
          <header className="grid gap-8 wrap-anywhere">
            <p className="text-caption text-ink-soft">{draft.category}</p>
            <h2 className="text-title">{draft.title}</h2>
            <p>{draft.purpose}</p>
          </header>
          <GuideBody body={draft.body} />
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
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = guideContentSchema.safeParse(draft);
            if (!parsed.success) {
              setError(words.required);
              return;
            }
            setDraft(parsed.data);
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
            <Button variant="secondary" onClick={() => void close()}>
              {words.cancel}
            </Button>
          </div>
        </form>
      )}
      {error && (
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
