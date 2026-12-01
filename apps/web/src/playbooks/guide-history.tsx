import { type GuideVersion, type Playbook } from '@nucleate/shared';
import { useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { api, memberChanged, useAnswer } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Choice } from '../ui/choice';
import { NotLoaded } from '../ui/not-loaded';
import { GuideBody } from './guide-body';

const words = text.playbooks;

function Versions({
  guide,
  versions,
  close,
}: {
  guide: Playbook;
  versions: GuideVersion[];
  close: () => Promise<void>;
}) {
  const { chapter, member } = useMe();
  const mounted = useRef<HTMLDivElement>(null);
  const current = versions.at(-1);
  const [before, setBefore] = useState(versions.at(-2) ?? current);
  const [after, setAfter] = useState(current);
  const [error, setError] = useState<{ label: string; version: number; message: string }>();
  const [busy, setBusy] = useState(false);
  const restore = async (label: string, version: number) => {
    if (busy || !current) return;
    setBusy(true);
    setError(undefined);
    try {
      const result = await api.publishGuide(
        chapter.slug,
        guide.id,
        {
          base: current.version,
          restore: version,
        },
        member.id,
      );
      if (result === 'saved') {
        if (mounted.current) await close();
      } else setError({ label, version, message: words.conflict });
    } catch (error) {
      setError({
        label,
        version,
        message: memberChanged(error) ? words.memberChanged : words.saveFailed,
      });
    } finally {
      setBusy(false);
    }
  };
  if (!before || !after || !current || versions.length === 1) return <p>{words.onlyVersion}</p>;
  const options = Object.fromEntries(
    versions.map((v) => [String(v.version), words.version(v.version)]),
  );
  const changed = (['title', 'category', 'purpose', 'body'] as const)
    .filter((key) => before[key] !== after[key])
    .map((key) => words[key]);
  const column = (label: string, value: GuideVersion, set: (v: GuideVersion) => void) => (
    <section
      aria-label={label}
      className="grid min-w-0 content-start gap-16 rounded-field border border-line p-16"
    >
      <Choice
        label={label}
        name={label}
        value={String(value.version)}
        options={options}
        onChange={(v: string) => {
          const selected = versions.find((one) => one.version === Number(v));
          if (selected) {
            set(selected);
            if (error?.label === label) setError(undefined);
          }
        }}
      />
      <div className="grid gap-8 wrap-anywhere">
        <p className="text-caption text-ink-soft">{value.category}</p>
        <h2 className="text-title-sm">{value.title}</h2>
        <p>{value.purpose}</p>
      </div>
      <GuideBody body={value.body} />
      {value.version < current.version && (
        <div className="grid justify-items-start gap-8">
          <Button
            variant="secondary"
            dense
            loading={busy}
            onClick={() => void restore(label, value.version)}
          >
            {words.restore(value.version)}
          </Button>
          {error?.label === label && error.version === value.version && (
            <p role="alert" className="text-body-sm text-red-ink">
              {error.message}
            </p>
          )}
        </div>
      )}
    </section>
  );
  return (
    <>
      <p role="status" className="text-body-sm text-ink-soft">
        {words.changed(changed)}
      </p>
      <div ref={mounted} className="grid grid-cols-1 gap-16 lg:grid-cols-2">
        {column(words.earlier, before, setBefore)}
        {column(words.later, after, setAfter)}
      </div>
    </>
  );
}

export function GuideHistory({ guide }: { guide: Playbook }) {
  const { chapter } = useMe();
  const navigate = useNavigate();
  const close = () =>
    navigate({
      to: '/$chapter/playbooks/$id',
      params: { chapter: chapter.slug, id: guide.id },
      state: { pressed: true },
    });
  const answer = useAnswer(() => api.guideVersions(chapter.slug, guide.id));
  return (
    <Card className="grid grid-cols-1 gap-24">
      <header className="grid gap-8">
        <h1 {...useTitleTakesKeyboard()} className="text-title sm:text-title-lg">
          {words.history}
        </h1>
        <p className="wrap-anywhere">{guide.title}</p>
      </header>
      {answer.state === 'loading' && <p role="status">{text.load.waiting}</p>}
      {answer.state === 'refused' && <NotLoaded says={words.historyFailed} retry={answer.retry} />}
      {answer.state === 'ready' && <Versions guide={guide} versions={answer.data} close={close} />}
      <div>
        <Button variant="secondary" onClick={() => void close()}>
          {words.openGuide}
        </Button>
      </div>
    </Card>
  );
}
