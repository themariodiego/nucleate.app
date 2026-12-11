import { goalLimits, type Goals, type SharedGoal } from '@nucleate/shared/goals';
import { Link } from '@tanstack/react-router';
import { useState, type RefObject, type SubmitEvent } from 'react';
import { photoAt } from '../api';
import { useMe } from '../shell/chapter';
import { goalWords as words, text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { sendOnEnter, TextArea } from '../ui/field';
import { PillChoice } from '../ui/pill-choice';
import { Tag } from '../ui/tag';
import { titleLink } from '../ui/title-link';
import { goalsApi, type LoadedGoals, useGoalChange } from './goals-api';

/** Form for adding a new season goal (up to three per season, private by default). */
export function AddGoalForm({
  loaded,
  inputRef,
}: {
  loaded: LoadedGoals;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const { chapter, member } = useMe();
  const mutate = useGoalChange(loaded);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'leads'>('private');
  const [error, setError] = useState<string | undefined>();
  const [errorNumber, setErrorNumber] = useState(0);
  const [creating, setCreating] = useState(false);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const cleaned = title.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      setError(words.goalMissing);
      setErrorNumber((n) => n + 1);
      inputRef.current?.focus();
      return;
    }
    setCreating(true);
    const id = crypto.randomUUID();
    const prevTitle = title;
    const prevNote = note;
    const prevVisibility = visibility;
    const cleanedNote = note.trim();
    const sharedWithLeads = visibility === 'leads';
    setTitle('');
    setNote('');
    setVisibility('private');
    setError(undefined);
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
            createdAt: new Date().toISOString(),
            tasks: [],
          },
        ],
      }),
    });
    setCreating(false);
    if (!ok) {
      setTitle(prevTitle);
      setNote(prevNote);
      setVisibility(prevVisibility);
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
        value={title}
        onKeyDown={sendOnEnter}
        onChange={(event) => {
          setTitle(event.target.value);
          if (error) setError(undefined);
        }}
      />
      <TextArea
        label={words.noteLabel}
        hint={words.noteHint(goalLimits.note)}
        maxLength={goalLimits.note}
        value={note}
        onChange={(event) => {
          setNote(event.target.value);
        }}
      />
      <PillChoice<'private' | 'leads'>
        label={words.visibilityLabel}
        hint={words.visibilityHint}
        name="goal-visibility"
        value={visibility}
        options={words.visibilityOptions}
        onChange={setVisibility}
      />
      <div className="grid justify-items-start">
        <Button type="submit" loading={creating}>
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
                <h3 className="text-body wrap-anywhere">{goal.title}</h3>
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
                        className={`${titleLink} wrap-anywhere`}
                      >
                        {task.title}
                      </Link>
                      <Tag>{text.tasks.columns[task.state]}</Tag>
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
