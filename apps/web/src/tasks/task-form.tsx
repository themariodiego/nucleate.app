import {
  isOffBoard,
  neededToPublish,
  newTaskSchema,
  taskChangeSchema,
  taskLimits,
  taskSizes,
  timeZoneLabel,
  timeZoneOrDevice,
  type Task,
  type Tasks,
  type TaskSize,
  type TaskState,
} from '@nucleate/shared';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState, type SubmitEvent } from 'react';
import { api, refusalOf, wasAnswered } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Choice } from '../ui/choice';
import { Field, TextArea } from '../ui/field';
import { giveKeyboardTo, oncePerGesture } from '../ui/keyboard';
import { useToast } from '../ui/toast';
import { standingOf } from './task-parts';

const words = text.tasks;

/** What the form holds, as its controls hold it: no team, no day and no playbook are empty words. */
const typedFrom = (task?: Task) => ({
  title: task?.title ?? '',
  why: task?.why ?? '',
  done: task?.done ?? '',
  teamId: task?.teamId ?? '',
  size: task?.size ?? ('medium' satisfies TaskSize),
  due: task?.due ?? '',
  playbookId: task?.playbookId ?? '',
});

/** The fields the shared schema can refuse, in the form's order, each with what is said under it. */
const lacking = { title: words.noTitle, why: words.noWhy, done: words.noDone };
type Lacking = keyof typeof lacking;

/** What is said when a task was written, by where it then stands. */
const said: Record<TaskState, string> = {
  open: words.published,
  draft: words.draftSaved,
  suggested: words.suggested,
  declined: words.declined,
};

/**
 * The form a task is written in: what is to be done, why it matters and what done looks like, its
 * team, its size, the last day to finish it and a playbook. A member who may publish keeps it as a
 * draft or publishes it, and decides on a member's suggestion; anybody else suggests. Nothing is
 * shown as written before the server has answered, because it can refuse: what the shared schema
 * refuses is said under its field first, every such field at once, and nothing is sent. Written, the Board follows, which
 * lists it where it now stands. What was typed stays through every refusal but one: a task that
 * somebody else published or decided on meanwhile is shown as it is now (`onMoved`). A team or a
 * playbook that is gone meanwhile takes only that choice with it.
 */
export function TaskForm({
  task,
  board,
  mayPublish,
  onMoved,
  onChoiceGone,
  onNotAllowed,
}: {
  /** A task that is not on the board, to change; none for a new one. */
  task?: Task | undefined;
  board: Tasks;
  mayPublish: boolean;
  /** Somebody else published or decided on the task meanwhile: it is shown as it is now. */
  onMoved: () => void;
  /** A team or a playbook the task named is gone: the choices are asked for anew. */
  onChoiceGone: () => void;
  /** The server says the member may not publish, whatever the page knew of their role. */
  onNotAllowed: () => void;
}) {
  const { chapter } = useMe();
  const [typed, setTyped] = useState(() => typedFrom(task));
  const [wrong, setWrong] = useState<Partial<Record<Lacking, string>>>({});
  const [tries, setTries] = useState(0);
  const [sending, setSending] = useState<TaskState>();
  const fields = {
    title: useRef<HTMLInputElement>(null),
    why: useRef<HTMLTextAreaElement>(null),
    done: useRef<HTMLTextAreaElement>(null),
  };
  const navigate = useNavigate();
  const showToast = useToast();
  const title = useTitleTakesKeyboard();

  const send = (state: TaskState) => {
    if (sending) return;
    const none = (id: string) => id || null;
    const { teamId, due, playbookId } = typed;
    const all = { ...typed, teamId: none(teamId), due: none(due), playbookId: none(playbookId) };
    const read =
      state === 'declined'
        ? taskChangeSchema.safeParse({ state })
        : newTaskSchema.safeParse({ ...all, state });
    setTries(tries + 1);
    if (!read.success) {
      // Every field that lacks something is told so at once; the keyboard goes to the first.
      const named = (Object.keys(lacking) as Lacking[]).filter((field) =>
        read.error.issues.some(({ path }) => path[0] === field),
      );
      setWrong(Object.fromEntries(named.map((field) => [field, lacking[field]])));
      const [first] = named;
      if (first) fields[first].current?.focus();
      return;
    }
    setWrong({});
    setSending(state);
    api
      .writeTask(chapter.slug, read.data, task?.id)
      .then(
        async (answer) => {
          if ('refused' in answer && answer.refused === 'moved') {
            showToast({ message: words.changed });
            onMoved();
            return;
          }
          if ('refused' in answer) {
            // Its team or its playbook is gone: that choice is taken out and the choices are
            // asked for anew. Everything else stays as it was typed.
            const [gone, says] =
              answer.refused === 'noTeam'
                ? (['teamId', words.teamGone] as const)
                : (['playbookId', words.playbookGone] as const);
            setTyped((before) => ({ ...before, [gone]: '' }));
            showToast({ message: says });
            onChoiceGone();
            return;
          }
          showToast({ message: said[state] });
          await navigate({
            to: '/$chapter/$place',
            params: { chapter: chapter.slug, place: 'board' },
          });
          // The button that was pressed is gone with the form: the keyboard is on the Board.
          giveKeyboardTo(null);
        },
        (error: unknown) => {
          if (refusalOf(error) === 'not-allowed') onNotAllowed();
          // With no answer at all, the server may have written it.
          else showToast({ message: wasAnswered(error) ? words.notSaved : words.noAnswer });
        },
      )
      .finally(() => {
        setSending(undefined);
      });
  };
  const control = <Name extends keyof typeof typed>(name: Name) => ({
    name,
    value: typed[name],
    onChange: (to: string | { target: { value: string } }) => {
      const value = typeof to === 'string' ? to : to.target.value;
      setTyped((before) => ({ ...before, [name]: value }));
      // What was said of this field was said of what stood in it before.
      setWrong((before) => ({ ...before, [name]: undefined }));
    },
  });
  /** What a field that publishing needs is told, for whoever may publish here: that it is required. */
  const needed = (field: Lacking) =>
    mayPublish && neededToPublish.some((one) => one === field) ? { 'aria-required': true } : {};
  // A task on the board is never handed to the form: it is read, not written.
  const kind = task && isOffBoard(task.state) ? task.state : mayPublish ? 'new' : 'suggest';
  const under = task && task.state !== 'draft' ? standingOf(task, true) : words.whatFor;
  const sizes = Object.fromEntries(
    taskSizes.map((size) => [size, words.withXp(words.sizes[size], board.xp[size])]),
  ) as Record<TaskSize, string>;
  /** The things to choose from by id, each by its words, after the choice of none. */
  const byWords = (nothing: string, things: (readonly [id: string, words: string])[]) =>
    Object.fromEntries<string>([['', nothing], ...things]);
  const teams = byWords(
    words.noTeam,
    board.teams.map(({ id, name }) => [id, name]),
  );
  const playbooks = byWords(
    words.noPlaybook,
    board.playbooks.map(({ id, title: words }) => [id, words]),
  );
  return (
    <Card className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h1 {...title} className="text-title sm:text-title-lg">
          {words.titles[kind]}
        </h1>
        <p className="text-body-sm break-words text-ink-soft">
          {mayPublish ? under : words.decides}
        </p>
      </div>
      <form
        noValidate
        onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
          event.preventDefault();
          send(mayPublish ? 'open' : 'suggested');
        }}
        className="grid grid-cols-1 gap-16"
      >
        <Field
          ref={fields.title}
          label={words.title}
          hint={words.titleHint}
          error={wrong.title}
          errorNumber={tries}
          maxLength={taskLimits.title}
          autoComplete="off"
          aria-required
          steady
          {...control('title')}
        />
        <TextArea
          ref={fields.why}
          label={words.why}
          hint={words.whyHint}
          error={wrong.why}
          errorNumber={tries}
          maxLength={taskLimits.text}
          steady
          {...needed('why')}
          {...control('why')}
        />
        <TextArea
          ref={fields.done}
          label={words.done}
          hint={words.doneHint}
          error={wrong.done}
          errorNumber={tries}
          maxLength={taskLimits.text}
          steady
          {...needed('done')}
          {...control('done')}
        />
        <Choice label={words.team} hint={words.teamHint} options={teams} {...control('teamId')} />
        <Choice label={words.size} hint={words.sizeHint} options={sizes} {...control('size')} />
        <Field
          type="date"
          label={words.dueDate}
          hint={words.dueHint(timeZoneLabel(timeZoneOrDevice(board.timeZone)))}
          {...control('due')}
        />
        <Choice
          label={words.playbook}
          hint={words.playbookHint}
          options={playbooks}
          {...control('playbookId')}
        />
        {/* One press for each gesture: a second click would send the task a second time. */}
        <div className="grid grid-cols-1 gap-8 pt-8">
          {mayPublish ? (
            <>
              <Button type="submit" loading={sending === 'open'} {...oncePerGesture()}>
                {words.publish}
              </Button>
              {task?.state === 'suggested' ? (
                <Button
                  variant="secondary"
                  loading={sending === 'declined'}
                  {...oncePerGesture(() => {
                    send('declined');
                  })}
                >
                  {words.decline}
                </Button>
              ) : (
                (!task || task.state === 'draft') && (
                  <Button
                    variant="secondary"
                    loading={sending === 'draft'}
                    {...oncePerGesture(() => {
                      send('draft');
                    })}
                  >
                    {words.saveDraft}
                  </Button>
                )
              )}
            </>
          ) : (
            <Button type="submit" loading={sending === 'suggested'} {...oncePerGesture()}>
              {words.suggestIt}
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}
