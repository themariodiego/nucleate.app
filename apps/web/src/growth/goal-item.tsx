import { goalLimits, type Goal, type Goals, type GoalTask } from '@nucleate/shared/goals';
import { Eye, Lock } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { useMe } from '../shell/chapter';
import { goalWords as words } from '../text';
import { AskSheet } from '../ui/ask-sheet';
import { Button } from '../ui/button';
import { chipLook } from '../ui/chip';
import { sendOnEnter, TextArea } from '../ui/field';
import { Icon } from '../ui/icon';
import { oncePerGesture } from '../ui/keyboard';
import { goalsApi, type LoadedGoals, useGoalChange } from './goals-api';
import { GoalLinkedTasks } from './goal-tasks';

interface GoalItemProps {
  goal: Goal;
  availableTasks: GoalTask[];
  loaded: LoadedGoals;
  headingRef: (element: HTMLHeadingElement | null) => void;
  onBeforeDelete: (goalId: string) => void;
}

/** One member goal: title, note, per-goal lead visibility toggle, inline edit, delete and linked tasks. */
export function GoalItem({
  goal,
  availableTasks,
  loaded,
  headingRef,
  onBeforeDelete,
}: GoalItemProps) {
  const { chapter, member } = useMe();
  const mutate = useGoalChange(loaded);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(goal.title);
  const [note, setNote] = useState(goal.note);
  const [error, setError] = useState<string | undefined>();
  const [errorNumber, setErrorNumber] = useState(0);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [askingDelete, setAskingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const savingRef = useRef(false);
  const editFieldRef = useRef<HTMLTextAreaElement>(null);
  const headingEl = useRef<HTMLHeadingElement | null>(null);
  const focusAfterEdit = useRef<'edit' | 'view' | null>(null);

  useLayoutEffect(() => {
    const move = focusAfterEdit.current;
    if (!move) return;
    focusAfterEdit.current = null;
    if (move === 'edit') editFieldRef.current?.focus();
    else headingEl.current?.focus();
  }, [editing]);

  const cancelEdit = () => {
    if (savingRef.current) return;
    setTitle(goal.title);
    setNote(goal.note);
    setError(undefined);
    focusAfterEdit.current = 'view';
    setEditing(false);
  };

  const toggleShare = async () => {
    const next = !goal.sharedWithLeads;
    setToggling(true);
    try {
      await mutate({
        send: () => goalsApi.update(chapter.slug, member.id, goal.id, { sharedWithLeads: next }),
        done: next ? words.sharedToast : words.privateToast,
        optimistic: (current: Goals) => ({
          ...current,
          goals: current.goals.map((one) =>
            one.id === goal.id ? { ...one, sharedWithLeads: next } : one,
          ),
        }),
      });
    } finally {
      setToggling(false);
    }
  };

  const saveEdit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (savingRef.current) return;
    const cleaned = title.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      setError(words.goalMissing);
      setErrorNumber((n) => n + 1);
      editFieldRef.current?.focus();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const cleanedNote = note.trim();
    try {
      const ok = await mutate({
        send: () =>
          goalsApi.update(chapter.slug, member.id, goal.id, { title: cleaned, note: cleanedNote }),
        done: words.updated,
        optimistic: (current: Goals) => ({
          ...current,
          goals: current.goals.map((one) =>
            one.id === goal.id ? { ...one, title: cleaned, note: cleanedNote } : one,
          ),
        }),
      });
      if (ok) {
        focusAfterEdit.current = 'view';
        setEditing(false);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    setAskingDelete(false);
    setDeleting(true);
    onBeforeDelete(goal.id);
    try {
      await mutate({
        send: () => goalsApi.remove(chapter.slug, member.id, goal.id),
        done: words.deleted,
        optimistic: (current: Goals) => ({
          ...current,
          goals: current.goals.filter((one) => one.id !== goal.id),
        }),
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <li className="grid grid-cols-1 gap-16 py-24 first:pt-0 last:pb-0">
      {editing ? (
        <form
          onSubmit={(event) => void saveEdit(event)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              cancelEdit();
            }
          }}
          className="grid grid-cols-1 gap-16"
          noValidate
        >
          <TextArea
            ref={editFieldRef}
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
          <div className="flex flex-wrap items-center gap-8">
            <Button type="submit" variant="secondary" dense loading={saving} {...oncePerGesture()}>
              {words.save}
            </Button>
            <Button variant="quiet" dense onClick={cancelEdit}>
              {words.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 gap-12">
          <div className="grid grid-cols-1 gap-8">
            <h2
              ref={(el) => {
                headingEl.current = el;
                headingRef(el);
              }}
              tabIndex={-1}
              className="text-title-sm wrap-anywhere"
            >
              {goal.title}
            </h2>
            {goal.note && (
              <p className="text-body-sm leading-reading text-ink-soft wrap-anywhere whitespace-pre-line">
                {goal.note}
              </p>
            )}
            <p className="text-body-sm text-ink-soft">
              {goal.sharedWithLeads ? words.sharedStatus : words.privateStatus}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
            <button
              type="button"
              aria-pressed={goal.sharedWithLeads}
              aria-busy={toggling || undefined}
              aria-disabled={toggling || undefined}
              className={`relative ${chipLook(goal.sharedWithLeads)} ${toggling ? 'cursor-progress' : ''}`}
              {...oncePerGesture(() => {
                if (!toggling) void toggleShare();
              })}
            >
              <span className={`inline-flex items-center gap-8 ${toggling ? 'opacity-0' : ''}`}>
                <Icon icon={goal.sharedWithLeads ? Eye : Lock} />
                {words.shareToggle}
              </span>
              {toggling && (
                <span
                  aria-hidden
                  className="absolute inset-0 m-auto size-16 rounded-control border-2 border-current border-r-transparent motion-safe:animate-spin"
                />
              )}
            </button>
            <div className="-ml-16 flex items-center gap-4 sm:ml-0 sm:-mr-16 *:focus-visible:-outline-offset-2">
              <Button
                variant="quiet"
                dense
                onClick={() => {
                  setTitle(goal.title);
                  setNote(goal.note);
                  setError(undefined);
                  focusAfterEdit.current = 'edit';
                  setEditing(true);
                }}
              >
                {words.edit}
              </Button>
              <Button
                variant="quiet"
                dense
                loading={deleting}
                onClick={() => {
                  setAskingDelete(true);
                }}
              >
                {words.remove}
              </Button>
            </div>
          </div>
        </div>
      )}

      <GoalLinkedTasks
        goal={goal}
        availableTasks={availableTasks}
        loaded={loaded}
        fallbackFocus={headingEl}
      />

      <AskSheet
        open={askingDelete}
        asked={words.deleteAsk}
        onCancel={() => {
          setAskingDelete(false);
        }}
        onConfirm={() => {
          void confirmDelete();
        }}
      />
    </li>
  );
}
