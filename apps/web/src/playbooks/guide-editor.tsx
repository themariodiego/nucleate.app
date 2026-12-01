import {
  guideContentSchema,
  guideLimits,
  type GuideContent,
  type Playbook,
} from '@nucleate/shared';
import { useRef, useState } from 'react';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { api, memberChanged } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { KeyboardPlace } from '../ui/keyboard-place';
import { Card } from '../ui/card';
import { Field, TextArea } from '../ui/field';
import { GuideBody } from './guide-body';
import { GuideDraftConflict } from './guide-draft-conflict';

import {
  changeGuideDraft,
  clearGuideDraft,
  editorDraftKey,
  fieldVersions,
  guideScope,
  guideSnapshot,
  latestGuideDraft,
} from './guide-drafts';

const words = text.playbooks;
const fields = Object.keys(guideContentSchema.shape) as (keyof GuideContent)[];
export function GuideEditor({ guide, slot = '' }: { guide?: Playbook; slot?: string }) {
  const { chapter, member } = useMe();
  const navigate = useNavigate();
  const router = useRouter();
  const [key] = useState(() => {
    const state = router.history.location.state;
    const entry = typeof state.more === 'string' ? state.more : (state.__TSR_key ?? state.key);
    return editorDraftKey(
      guideScope(chapter.slug, member.id),
      slot,
      entry ?? crypto.randomUUID(),
      guide?.id,
    );
  });
  const [initial] = useState(() => ({
    id: guide?.id ?? crypto.randomUUID(),
    base: guide?.version ?? null,
    submissionId: crypto.randomUUID(),
    content: guide
      ? { title: guide.title, category: guide.category, purpose: guide.purpose, body: guide.body }
      : { title: '', category: '', purpose: '', body: '' },
  }));
  const [shown, show] = useState(() => guideSnapshot(key, initial));
  const draft = shown.draft;
  const conflictFocus = useRef<keyof GuideContent | null>(null);
  const conflicts = fields.filter((name) => fieldVersions(shown, name).length > 1);
  const { content, id } = draft;
  const newer = guide && guide.version > (draft.base ?? 0);
  const mounted = useRef<HTMLDivElement>(null);
  const [invalid, setInvalid] = useState<(keyof GuideContent)[]>([]);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState<{ id: string; title: string }>();
  const titleFocus = useTitleTakesKeyboard(true);
  const reader = (pressed: true | 'ifUnclaimed' = true) =>
    navigate({
      to: '/$chapter/playbooks/$id',
      params: { chapter: chapter.slug, id: published?.id ?? id },
      state: { pressed },
    });
  const close = () =>
    guide
      ? reader()
      : navigate({
          to: '/$chapter/$place',
          params: { chapter: chapter.slug, place: 'playbooks' },
          state: { pressed: true },
        });
  const writeField = (name: keyof GuideContent, value: string) => {
    setError('');
    setInvalid(invalid.filter((field) => field !== name));
    const next = changeGuideDraft(key, shown, name, {
      ...draft,
      content: { ...content, [name]: value },
    });
    if (fieldVersions(next, name).length > 1) conflictFocus.current = name;
    show(next);
  };
  const field = (name: keyof GuideContent) => ({
    label: words[name],
    name,
    error: invalid.includes(name) ? words.required[name] : undefined,
    value: content[name],
    maxLength: guideLimits[name],
    required: true,
    readOnly: conflicts.includes(name),
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      writeField(name, event.target.value);
    },
  });
  const publish = async (trigger: HTMLButtonElement) => {
    const from = window.location.pathname;
    if (busy) return;
    const latest = latestGuideDraft(key, shown);
    if (latest.generation !== shown.generation) {
      show(latest);
      setPreview(false);
      setError(words.reviewDraft);
      return;
    }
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
        clearGuideDraft(key, shown);
        if (!trigger.isConnected) return;
        if (
          window.location.pathname === from &&
          !router.history.location.state.more &&
          (document.activeElement === trigger || document.activeElement === document.body)
        )
          await reader('ifUnclaimed');
        else setPublished({ id, title: content.title });
      } else setError(words.conflict);
    } catch (error) {
      setError(memberChanged(error) ? words.memberChanged : words.saveFailed);
    } finally {
      setBusy(false);
    }
  };
  if (published)
    return (
      <KeyboardPlace>
        <Card className="grid justify-items-start gap-16">
          <h1 className="text-title wrap-anywhere sm:text-title-lg">{published.title}</h1>
          <p role="status">{words.published}</p>
          <Button onClick={() => void reader()}>{words.openGuide}</Button>
        </Card>
      </KeyboardPlace>
    );
  const editor = (
    <Card ref={mounted} className="grid grid-cols-1 gap-24">
      <h1
        key={String(preview)}
        {...titleFocus}
        className="text-title wrap-anywhere sm:text-title-lg"
      >
        {preview ? words.preview : guide ? words.edit : words.write}
      </h1>
      {error === words.reviewDraft && <p role="alert">{error}</p>}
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
                show(changeGuideDraft(key, shown, 'base', { ...draft, base: guide.version }));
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
            <Button loading={busy} onClick={(event) => void publish(event.currentTarget)}>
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
            const latest = latestGuideDraft(key, shown);
            show(latest);
            const conflict = fields.find((name) => fieldVersions(latest, name).length > 1);
            if (conflict) {
              conflictFocus.current = conflict;
              return;
            }
            const parsed = guideContentSchema.safeParse(latest.draft.content);
            if (!parsed.success) {
              const names = fields.filter((name) =>
                parsed.error.issues.some((issue) => issue.path[0] === name),
              );
              setInvalid(names);
              const first = names[0] && event.currentTarget.elements.namedItem(names[0]);
              if (first instanceof HTMLElement) first.focus();
              return;
            }
            show({ ...latest, draft: { ...latest.draft, content: parsed.data } });
            setError('');
            setPreview(true);
          }}
        >
          {conflicts.map((name) => (
            <GuideDraftConflict
              key={name}
              field={name}
              values={fieldVersions(shown, name)}
              focus={conflictFocus}
              choose={writeField}
            />
          ))}
          <Field {...field('title')} />
          <Field {...field('category')} />
          <Field {...field('purpose')} />
          <TextArea {...field('body')} hint={words.format} />
          <div className="flex flex-wrap gap-8">
            <Button type="submit">{words.preview}</Button>
            <Button
              variant="secondary"
              onClick={() => {
                clearGuideDraft(key, shown);
                void close();
              }}
            >
              {words.cancel}
            </Button>
          </div>
        </form>
      )}
      {error && error !== words.reviewDraft && !(error === words.conflict && newer) && (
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
  return <KeyboardPlace>{editor}</KeyboardPlace>;
}
