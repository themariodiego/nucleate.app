import { type GuideVersion, type Playbook } from '@nucleate/shared';
import { useState } from 'react';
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
  refresh,
}: {
  guide: Playbook;
  versions: GuideVersion[];
  close: () => Promise<void>;
  refresh: () => void;
}) {
  const { chapter, member } = useMe();
  const current = versions.at(-1);
  const [before, setBefore] = useState(versions.at(-2) ?? current);
  const [after, setAfter] = useState(current);
  const [pending, setPending] = useState<{ label: string; version: number }>();
  const [notice, setNotice] = useState<{
    label: string;
    role: 'alert' | 'status';
    message: string;
  }>();
  const restore = async (label: string, version: number, trigger: HTMLButtonElement) => {
    if (pending || !current) return;
    setPending({ label, version });
    setNotice(undefined);
    const failed = (reason: string) => {
      setNotice({ label, role: 'alert', message: `${words.restoreFailed(version)} ${reason}` });
    };
    try {
      const result = await api.publishGuide(
        chapter.slug,
        guide.id,
        { base: current.version, restore: version },
        member.id,
      );
      if (!trigger.isConnected) return;
      if (result === 'conflict') failed(words.conflict);
      else if (document.activeElement === trigger || document.activeElement === document.body)
        await close();
      else {
        setNotice({ label, role: 'status', message: words.restored(version) });
        refresh();
      }
    } catch (error) {
      failed(memberChanged(error) ? words.memberChanged : text.load.checkConnection);
    } finally {
      setPending(undefined);
    }
  };
  if (!before || !after || !current || versions.length === 1) return <p>{words.onlyVersion}</p>;
  const options = Object.fromEntries(
    versions.map((v) => [String(v.version), words.version(v.version)]),
  );
  const changed = (['title', 'category', 'purpose', 'body'] as const)
    .filter((key) => before[key] !== after[key])
    .map((key) => words[key]);
  const column = (label: string, value: GuideVersion, set: (v: GuideVersion) => void) => {
    const restoring = pending?.label === label;
    const target = restoring ? pending.version : value.version;
    return (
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
            if (selected) set(selected);
          }}
        />
        <div className="grid gap-8 wrap-anywhere">
          <p className="text-caption text-ink-soft">{value.category}</p>
          <h2 className="text-title-sm">{value.title}</h2>
          <p>{value.purpose}</p>
        </div>
        <GuideBody body={value.body} />
        <div className="grid justify-items-start gap-8 empty:hidden">
          {target < current.version && (
            <Button
              variant="secondary"
              dense
              loading={restoring}
              disabled={Boolean(pending) && !restoring}
              onClick={(event) => void restore(label, value.version, event.currentTarget)}
            >
              {words.restore(target)}
            </Button>
          )}
          {notice?.label === label && (
            <p
              role={notice.role}
              className={notice.role === 'alert' ? 'text-body-sm text-red-ink' : 'text-body-sm'}
            >
              {notice.message}
            </p>
          )}
        </div>
      </section>
    );
  };
  return (
    <>
      <p role="status" className="text-body-sm text-ink-soft">
        {words.changed(changed)}
      </p>
      <div className="grid grid-cols-1 gap-16 lg:grid-cols-2">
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
      state: { pressed: 'ifUnclaimed' },
    });
  const answer = useAnswer(() => api.guideVersions(chapter.slug, guide.id));
  const latest = answer.state === 'ready' ? answer.data.at(-1) : undefined;
  return (
    <Card className="grid grid-cols-1 gap-24">
      <header className="grid gap-8">
        <h1 {...useTitleTakesKeyboard()} className="text-title sm:text-title-lg">
          {words.history}
        </h1>
        <p className="wrap-anywhere">{latest?.title ?? guide.title}</p>
      </header>
      {answer.state === 'loading' && <p role="status">{text.load.waiting}</p>}
      {answer.state === 'refused' && <NotLoaded says={words.historyFailed} retry={answer.retry} />}
      {answer.state === 'ready' && (
        <Versions guide={guide} versions={answer.data} close={close} refresh={answer.refresh} />
      )}
      <div>
        <Button variant="secondary" onClick={() => void close()}>
          {words.openGuide}
        </Button>
      </div>
    </Card>
  );
}
