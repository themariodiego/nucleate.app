import { can, stepTitle, type ChecklistChange, type OnboardingReport } from '@nucleate/shared';
import { ArrowUp } from 'lucide-react';
import { useState } from 'react';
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

function Editor({
  steps,
  save,
}: {
  steps: OnboardingReport['steps'];
  save: (change: ChecklistChange) => Promise<boolean>;
}) {
  const [title, setTitle] = useState('');
  const [id, setId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  async function change(asked: ChecklistChange) {
    setBusy(true);
    try {
      if ((await save(asked)) && asked.kind === 'add') {
        setTitle('');
        setId(crypto.randomUUID());
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary className="min-h-control cursor-pointer content-center text-title-sm">
        {words.edit}
      </summary>
      <fieldset disabled={busy} className={layout}>
        <legend className="sr-only">{words.edit}</legend>
        <p className="text-body-sm text-ink-soft">{words.instructions}</p>
        <ul className="divide-y divide-line">
          {steps.map(({ id, title, enabled }, index) => {
            const previous = steps[index - 1];
            return (
              <li key={id} className="flex items-center justify-between gap-12">
                <label className="flex min-h-control-dense min-w-0 flex-1 items-center gap-12 py-8 wrap-anywhere">
                  <input
                    className="size-20 shrink-0 accent-ink"
                    type="checkbox"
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
            if (stepTitle.safeParse(title).success && !busy)
              void change({ kind: 'add', id, title });
          }}
        >
          <Field
            label={words.newStep}
            value={title}
            maxLength={100}
            onChange={(event) => {
              setTitle(event.target.value);
              setId(crypto.randomUUID());
            }}
          />
          <div>
            <Button type="submit" disabled={!stepTitle.safeParse(title).success}>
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
    try {
      setUpdated(await api.onboardingReport(chapter, change));
      setError(false);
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
        {report && <Editor steps={report.steps} save={save} />}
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
            <div aria-hidden>{waitingLine(words.members)}</div>
          </div>
        )}
      </Card>
    </>
  );
}

export function OnboardingScreen() {
  const { chapter, member } = useMe();
  return can(member, 'manage-onboarding') ? (
    <LeadReport key={chapter.slug} chapter={chapter.slug} />
  ) : (
    <NotForYourRole action="manage-onboarding" />
  );
}
