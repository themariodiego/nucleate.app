import { can, stepTitle, type ChecklistChange, type OnboardingReport } from '@nucleate/shared';
import { ArrowUp } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useKeptDraft } from './use-comment-draft';
import { api, refusalOf, useAnswer } from './api';
import { useMe, useTitleTakesKeyboard } from './shell/chapter';
import { NotForYourRole } from './shell/places';
import { text } from './text';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Field } from './ui/field';
import { Icon } from './ui/icon';
import { NotLoaded } from './ui/not-loaded';
import { waitingLine } from './ui/skeleton';

const words = text.onboarding;
const layout = 'grid min-w-0 grid-cols-1 gap-16';

type Steps = OnboardingReport['steps'];

function pendingSteps(steps: Steps, change?: ChecklistChange): Steps {
  if (!change) return steps;
  if (change.kind === 'include')
    return steps.map((step) =>
      step.id === change.id ? { ...step, enabled: change.enabled } : step,
    );
  if (change.kind === 'add')
    return steps.some((step) => step.id === change.id)
      ? steps
      : [...steps, { id: change.id, title: change.title.trim(), enabled: true }];
  const moved = steps.find((step) => step.id === change.id);
  const ordered = steps.filter((step) => step.id !== change.id);
  const at = ordered.findIndex((step) => step.id === change.before);
  if (!moved || at < 0) return steps;
  ordered.splice(at, 0, moved);
  return ordered;
}

function Editor({
  steps: accepted,
  save,
}: {
  steps: OnboardingReport['steps'];
  save: (change: ChecklistChange) => Promise<boolean>;
}) {
  const { chapter, member } = useMe();
  const [draft, write, clearSubmitted] = useKeptDraft(`onboarding:${chapter.slug}:${member.id}`);
  const title = draft?.text ?? '';
  const [pending, setPending] = useState<ChecklistChange>();
  const steps = pendingSteps(accepted, pending);
  const list = useRef<HTMLUListElement>(null);
  const draftInput = useRef<HTMLInputElement>(null);
  const focused = useRef<{ control: HTMLElement; row: HTMLLIElement } | undefined>(undefined);
  function rememberFocus() {
    const control = document.activeElement;
    const row = control?.closest('li');
    focused.current =
      control instanceof HTMLElement && row && list.current?.contains(row)
        ? { control, row }
        : undefined;
  }
  // Moving a keyed node can blur its control. A refused add can remove the whole focused row.
  useLayoutEffect(() => {
    const was = focused.current;
    focused.current = undefined;
    if (!was || document.activeElement !== document.body) return;
    if (was.control.isConnected) was.control.focus();
    else if (was.row.isConnected) was.row.querySelector('input')?.focus();
    else draftInput.current?.focus();
  }, [accepted, pending]);
  async function change(asked: ChecklistChange) {
    if (pending) return;
    rememberFocus();
    setPending(asked);
    try {
      if ((await save(asked)) && asked.kind === 'add') clearSubmitted(asked.id);
    } finally {
      rememberFocus();
      setPending(undefined);
    }
  }
  return (
    <details>
      <summary className="min-h-control cursor-pointer content-center text-title-sm">
        {words.edit}
      </summary>
      <fieldset aria-busy={Boolean(pending) || undefined} className={layout}>
        <legend className="sr-only">{words.edit}</legend>
        <p className="text-body-sm text-ink-soft">{words.instructions}</p>
        <ul ref={list} className="divide-y divide-line">
          {steps.map(({ id, title, enabled }, index) => {
            const previous = steps[index - 1];
            return (
              <li key={id} className="flex items-center justify-between gap-12">
                <label className="flex min-h-control-dense min-w-0 flex-1 items-center gap-12 py-8 wrap-anywhere">
                  <input
                    className="size-20 shrink-0 accent-ink"
                    type="checkbox"
                    aria-disabled={Boolean(pending) || undefined}
                    checked={enabled}
                    onChange={(event) =>
                      void change({ kind: 'include', id, enabled: event.target.checked })
                    }
                  />
                  {title}
                </label>
                {previous && (
                  <button
                    className="grid size-control-dense shrink-0 place-items-center rounded-control hover:bg-line"
                    type="button"
                    aria-disabled={Boolean(pending) || undefined}
                    title={words.earlier(title)}
                    aria-label={words.earlier(title)}
                    onClick={() => void change({ kind: 'move', id, before: previous.id })}
                  >
                    <Icon icon={ArrowUp} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <form
          className={layout}
          onSubmit={(event) => {
            event.preventDefault();
            if (draft?.submissionId && stepTitle.safeParse(title).success)
              void change({ kind: 'add', id: draft.submissionId, title });
          }}
        >
          <Field
            ref={draftInput}
            label={words.newStep}
            value={title}
            maxLength={100}
            onChange={(event) => {
              write({ text: event.target.value, mentions: [], submissionId: crypto.randomUUID() });
            }}
          />
          <div>
            <Button
              type="submit"
              loading={pending?.kind === 'add'}
              aria-disabled={Boolean(pending) || !stepTitle.safeParse(title).success}
            >
              {words.add}
            </Button>
          </div>
        </form>
      </fieldset>
    </details>
  );
}

function LeadReport({ chapter }: { chapter: string }) {
  const result = useAnswer(() => api.onboardingReport(chapter));
  const [updated, setUpdated] = useState<OnboardingReport>();
  const [error, setError] = useState(false);
  const [denied, setDenied] = useState(false);
  const title = useTitleTakesKeyboard();
  if (denied || (result.state === 'refused' && result.refusal === 'not-allowed'))
    return <NotForYourRole action="manage-onboarding" saidByTheServer />;
  const report = updated ?? (result.state === 'ready' ? result.data : undefined);
  const total = report?.steps.filter((step) => step.enabled).length ?? 0;
  async function save(change: ChecklistChange) {
    setError(false);
    try {
      setUpdated(await api.onboardingReport(chapter, change));
      return true;
    } catch (reason) {
      setDenied(refusalOf(reason) === 'not-allowed');
      setError(true);
      return false;
    }
  }
  return (
    <>
      <Card className={layout} aria-busy={result.state === 'loading' || undefined}>
        <h1 {...title} className="text-title sm:text-title-lg">
          {words.chapter}
        </h1>
        {report ? (
          <Editor steps={report.steps} save={save} />
        ) : (
          result.state === 'loading' && (
            <div aria-hidden className="min-h-control content-center">
              {waitingLine(words.edit)}
            </div>
          )
        )}
        {error && (
          <p className="text-body-sm text-red-ink" role="alert">
            {words.changeFailed}
          </p>
        )}
      </Card>
      <Card className={layout}>
        <h2 className="text-title-sm" id="member-progress">
          {words.members}
        </h2>
        {report ? (
          report.people.length ? (
            <ul aria-labelledby="member-progress" className="divide-y divide-line">
              {report.people.map((person) => (
                <li key={person.id} className="py-12">
                  <div className="grid w-fit max-w-full grid-cols-1 gap-4">
                    <span className="font-medium wrap-anywhere">
                      {person.name || words.unnamed}
                    </span>
                    <span className="text-body-sm">
                      {total ? words.progress(person.done, total) : words.noSteps}
                    </span>
                    <span className="text-body-sm text-ink-soft">{words.joined(person.days)}</span>
                    {person.stuck && (
                      <span className="text-body-sm font-medium">{words.stuck}</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p>{words.noMembers}</p>
          )
        ) : result.state === 'refused' ? (
          <NotLoaded says={words.loadFailed} retry={result.retry} />
        ) : (
          <div role="status">
            <span className="sr-only">{text.load.waiting}</span>
            <div aria-hidden className="grid gap-4 py-12">
              {waitingLine(words.unnamed, 'font-medium')}
              {waitingLine(words.progress(0, 5))}
              {waitingLine(words.joined(0))}
            </div>
          </div>
        )}
      </Card>
    </>
  );
}

export function OnboardingScreen() {
  const { chapter, member } = useMe();
  return can(member, 'manage-onboarding') ? (
    <LeadReport key={`${chapter.slug}:${member.id}`} chapter={chapter.slug} />
  ) : (
    <NotForYourRole action="manage-onboarding" />
  );
}
