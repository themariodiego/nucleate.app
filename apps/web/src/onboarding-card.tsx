import type { Onboarding } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { Check, Circle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { denyRecipient } from './notifications/recipient-check';
import { api, memberChanged, type useAnswer } from './api';
import { useMe } from './shell/chapter';
import { text } from './text';
import { Card } from './ui/card';
import { Icon } from './ui/icon';
import { KeyboardPlace } from './ui/keyboard-place';
import { NotLoaded } from './ui/not-loaded';
import { Bar } from './ui/skeleton';

const words = text.onboarding;
const layout = 'grid grid-cols-1 gap-16';
const header = 'flex flex-wrap items-baseline justify-between gap-8';
const action =
  'inline-flex min-h-control-dense min-w-control-dense items-center py-8 underline underline-offset-4';

function Step({ step, tick }: { step: Onboarding[number]; tick: () => void }) {
  const {
    chapter: { slug: chapter },
  } = useMe();
  const { kind, title, playbookId } = step;
  if (step.done)
    return (
      <span key="completed" tabIndex={-1} aria-describedby={`complete-${step.id}`}>
        {title}
      </span>
    );
  if (kind === 'custom')
    return (
      <>
        <span>{title}</span>
        <button type="button" className={action} aria-label={words.markStep(title)} onClick={tick}>
          {words.mark}
        </button>
      </>
    );
  if (kind === 'claude')
    return (
      <details>
        <summary className="min-h-control-dense cursor-pointer content-center underline underline-offset-4">
          {title}
        </summary>
        <p className="py-8 text-body-sm leading-reading">{words.connect}</p>
        <code className="select-all text-body-sm wrap-anywhere">
          {new URL('/mcp', location.origin).href}
        </code>
      </details>
    );
  if (kind === 'welcome' && playbookId)
    return (
      <Link
        className={action}
        state={{ pressed: true }}
        to="/$chapter/playbooks/$id"
        params={{ chapter, id: playbookId }}
      >
        {title}
      </Link>
    );
  if (kind === 'team' || kind === 'profile')
    return (
      <Link
        className={action}
        state={{ pressed: true }}
        to={kind === 'team' ? '/$chapter/teams' : '/$chapter/profile'}
        params={{ chapter }}
      >
        {title}
      </Link>
    );
  return (
    <Link
      className={action}
      state={{ pressed: true }}
      to="/$chapter/$place"
      params={{ chapter, place: kind === 'welcome' ? 'playbooks' : 'board' }}
    >
      {title}
    </Link>
  );
}

/** The shell borrows the shape while it loads membership. Only the live card is busy. */
export function WaitingForOnboarding({ busy }: { busy?: boolean }) {
  return (
    <Card aria-busy={busy} className={layout}>
      <div aria-hidden className={header}>
        <p className="text-title-sm">
          <Bar>{words.title}</Bar>
        </p>
        <p className="text-body-sm">
          <Bar>{words.progress(0, 5)}</Bar>
        </p>
      </div>
      <div aria-hidden className="divide-y divide-line">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i}>
            <div className="flex min-h-control-dense items-center">
              <span className="h-16 w-2/3 rounded-field bg-line" />
            </div>
          </div>
        ))}
      </div>
      {busy && <p className="sr-only">{text.load.waiting}</p>}
    </Card>
  );
}

export function OnboardingCard({
  result,
  currentVisit,
}: {
  result: ReturnType<typeof useAnswer<Onboarding>>;
  currentVisit: () => () => boolean;
}) {
  const { chapter, member } = useMe();
  const refresh = result.refresh;
  const [changes, setChanges] = useState<Record<string, 'pending' | 'saved' | 'failed'>>({});
  async function tick(id: string) {
    const show = (state: 'pending' | 'saved' | 'failed') => {
      setChanges((before) => ({ ...before, [id]: state }));
    };
    const current = currentVisit();
    show('pending');
    try {
      await api.tickCustom(chapter.slug, id, member.id);
      show('saved');
    } catch (error) {
      if (current() && memberChanged(error)) denyRecipient(chapter.slug, member.id, error);
      show('failed');
    }
    refresh();
  }
  useEffect(() => {
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);
  if (result.state === 'loading') return <WaitingForOnboarding busy />;
  const accepted = result.state === 'ready' ? result.data : [];
  // An acknowledged tick stays visible until a chapter read confirms it. Each step is independent.
  const steps = accepted.map((step) =>
    changes[step.id] === 'pending' || changes[step.id] === 'saved' ? { ...step, done: true } : step,
  );
  const confirmed = Object.keys(changes).filter(
    (id) => changes[id] !== 'pending' && (accepted.find((step) => step.id === id)?.done ?? true),
  );
  if (confirmed.length)
    setChanges((before) =>
      Object.fromEntries(Object.entries(before).filter(([id]) => !confirmed.includes(id))),
    );
  return (
    <Card role="region" aria-labelledby="first-steps" className={layout}>
      <div className={header}>
        <h2 id="first-steps" className="text-title-sm">
          {words.title}
        </h2>
        {steps.length > 0 && (
          <p className="text-body-sm text-ink-soft">
            {words.progress(steps.filter((step) => step.done).length, steps.length)}
          </p>
        )}
      </div>
      {result.state === 'refused' ? (
        <NotLoaded says={words.failed} retry={result.retry} />
      ) : steps.length ? (
        <ul className="divide-y divide-line">
          {steps.map((step) => (
            <li
              key={step.id}
              aria-busy={changes[step.id] === 'pending' || undefined}
              className="flex min-h-control-dense items-center gap-12"
            >
              <Icon icon={step.done ? Check : Circle} />
              <div className="grid min-h-control-dense min-w-0 flex-1 content-center justify-items-start wrap-anywhere">
                <KeyboardPlace>
                  <Step step={step} tick={() => void tick(step.id)} />
                </KeyboardPlace>
                {changes[step.id] === 'failed' && !step.done && (
                  <p role="alert" className="text-body-sm text-red-ink">
                    {words.changeFailed}
                  </p>
                )}
              </div>
              {step.done && (
                <span id={`complete-${step.id}`} className="text-caption text-ink-soft">
                  {words.done}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-sm text-ink-soft">{words.empty}</p>
      )}
    </Card>
  );
}
