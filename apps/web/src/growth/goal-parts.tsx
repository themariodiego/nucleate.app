import { goalLimits, type Goals, type SharedGoal } from '@nucleate/shared/goals';
import { Link } from '@tanstack/react-router';
import {
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
  type SubmitEvent,
} from 'react';
import { photoAt } from '../api';
import { useMe } from '../shell/chapter';
import { goalWords as words, taskWords } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { sendOnEnter, TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { PillChoice } from '../ui/pill-choice';
import { Tag } from '../ui/tag';
import { inSentence } from '../ui/title-link';
import { goalsApi, type LoadedGoals, useGoalChange } from './goals-api';

/** Draft of a goal being written, kept above the form/limit swap so rollbacks never lose input. */
export interface GoalDraft {
  submissionId: string;
  title: string;
  note: string;
  visibility: 'private' | 'leads';
}

export const blankGoalDraft: GoalDraft = {
  submissionId: '',
  title: '',
  note: '',
  visibility: 'private',
};

/** Form for adding a new season goal (up to three per season, private by default). */
export function AddGoalForm({
  draft,
  onDraftChange,
  creating,
  creatingRef,
  onCreatingChange,
  loaded,
  inputRef,
}: {
  draft: GoalDraft;
  onDraftChange: Dispatch<SetStateAction<GoalDraft>>;
  creating: boolean;
  creatingRef: RefObject<boolean>;
  onCreatingChange: (creating: boolean) => void;
  loaded: LoadedGoals;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const { chapter, member } = useMe();
  const mutate = useGoalChange(loaded);
  const [error, setError] = useState<string | undefined>();
  const [errorNumber, setErrorNumber] = useState(0);

  const editDraft = (more: Partial<GoalDraft>) => {
    onDraftChange((current) => ({
      ...current,
      submissionId: current.submissionId || crypto.randomUUID(),
      ...more,
    }));
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (creatingRef.current) return;
    const cleaned = draft.title.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      setError(words.goalMissing);
      setErrorNumber((n) => n + 1);
      inputRef.current?.focus();
      return;
    }
    const id = draft.submissionId || crypto.randomUUID();
    if (id !== draft.submissionId) {
      onDraftChange((current) => ({ ...current, submissionId: id }));
    }
    creatingRef.current = true;
    onCreatingChange(true);
    setError(undefined);
    const cleanedNote = draft.note.trim();
    const sharedWithLeads = draft.visibility === 'leads';
    try {
      const ok = await mutate({
        send: () =>
          goalsApi.create(chapter.slug, member.id, {
            id,
            title: cleaned,
            note: cleanedNote,
            sharedWithLeads,
          }),
        done: words.added,
        optimistic: (current: Goals) => ({
          ...current,
          goals: [
            ...current.goals,
            {
              id,
              title: cleaned,
              note: cleanedNote,
              sharedWithLeads,
              tasks: [],
            },
          ],
        }),
        onRefused: (reason) => {
          if (reason === 'changed') {
            onDraftChange((current) => ({ ...current, submissionId: '' }));
          }
        },
      });
      if (ok) onDraftChange(blankGoalDraft);
    } finally {
      creatingRef.current = false;
      onCreatingChange(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="grid grid-cols-1 gap-16 border-t border-line pt-24"
      noValidate
    >
      <h2 className="text-title-sm">{words.addHeading}</h2>
      <TextArea
        ref={inputRef}
        lines={1}
        label={words.goalLabel}
        hint={words.goalHint(goalLimits.title)}
        error={error}
        errorNumber={errorNumber}
        maxLength={goalLimits.title}
        value={draft.title}
        onKeyDown={sendOnEnter}
        onChange={(event) => {
          editDraft({ title: event.target.value });
          if (error) setError(undefined);
        }}
      />
      <TextArea
        label={words.noteLabel}
        hint={words.noteHint(goalLimits.note)}
        maxLength={goalLimits.note}
        value={draft.note}
        onChange={(event) => {
          editDraft({ note: event.target.value });
        }}
      />
      <PillChoice<'private' | 'leads'>
        label={words.visibilityLabel}
        hint={words.visibilityHint}
        name="goal-visibility"
        value={draft.visibility}
        options={words.visibilityOptions}
        onChange={(visibility) => {
          editDraft({ visibility });
        }}
      />
      <div className="grid justify-items-start">
        <Button type="submit" loading={creating} {...oncePerGesture()}>
          {words.addButton}
        </Button>
      </div>
    </form>
  );
}

/** Read-only card shown to chapter leads listing active members' shared goals for this season. */
export function SharedGoalsCard({ sharedGoals }: { sharedGoals: SharedGoal[] }) {
  const { chapter } = useMe();
  return (
    <Card className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h2 className="text-title-sm">{words.sharedHeading}</h2>
        <p className="text-body-sm text-ink-soft">{words.sharedAbout}</p>
      </div>
      {sharedGoals.length === 0 ? (
        <p className="text-body-sm text-ink-soft">{words.sharedNone}</p>
      ) : (
        <ul aria-label={words.sharedHeading} className="grid grid-cols-1 divide-y divide-line">
          {sharedGoals.map((goal) => (
            <li key={goal.id} className="grid grid-cols-1 gap-12 py-16 first:pt-0 last:pb-0">
              <div className="flex items-center gap-8">
                <Avatar
                  size="small"
                  name={goal.member.name}
                  src={photoAt(chapter.slug, goal.member.photo)}
                  alt=""
                />
                <p className="text-body-sm wrap-anywhere">{goal.member.name}</p>
              </div>
              <div className="grid grid-cols-1 gap-4">
                <h3 className="text-title-sm wrap-anywhere">{goal.title}</h3>
                {goal.note && (
                  <p className="text-body-sm leading-reading text-ink-soft wrap-anywhere whitespace-pre-line">
                    {goal.note}
                  </p>
                )}
              </div>
              {goal.tasks.length > 0 && (
                <ul className="grid grid-cols-1 gap-8">
                  {goal.tasks.map((task) => (
                    <li key={task.id} className="flex flex-wrap items-center gap-8">
                      <Link
                        to="/$chapter/task/$id"
                        params={{ chapter: chapter.slug, id: task.id }}
                        state={{ pressed: true }}
                        className={`inline-flex min-h-control-dense w-fit max-w-full min-w-control-dense items-center py-8 text-body wrap-anywhere ${inSentence}`}
                      >
                        {task.title}
                      </Link>
                      <Tag>{taskWords.columns[task.state]}</Tag>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
