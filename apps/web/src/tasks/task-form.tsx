import {
  isOffBoard,
  neededToPublish,
  newTemplateSchema,
  taskLimits,
  taskSizes,
  timeZoneLabel,
  timeZoneOrDevice,
  type Task,
  type Tasks,
  type TaskSize,
  type Template,
} from '@nucleate/shared';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useRef, useState, type KeyboardEvent, type SubmitEvent } from 'react';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Choice } from '../ui/choice';
import { Field, TextArea } from '../ui/field';
import { giveKeyboardTo, oncePerGesture } from '../ui/keyboard';
import { useLeaveGuard } from '../ui/leave-guard';
import { lacking, typedFrom, useSendTask, type Lacking } from './send-task';
import { TaskButtons } from './task-buttons';
import { standingOf } from './task-parts';
import { StartFromTemplate, templateFromTyped, useSaveTemplate } from './templates';

const words = text.tasks;

/**
 * A title is one line of words, though its field may show it on several: Enter in it breaks no
 * line and presses the form's primary button, as in every field of one line.
 */
function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

/**
 * The form a task is written in: what is to be done, why it matters and what done looks like, its
 * team, its size, the last day to finish it and a playbook. A member who may publish keeps it as a
 * draft or publishes it, and decides on a member's suggestion; anybody else suggests
 * (`TaskButtons`). What the shared schema refuses is said under its field, every such field at
 * once, and nothing is sent (`useSendTask`). What was typed stays through every refusal but one:
 * a task that somebody else published or decided on meanwhile is shown as it is now (`onMoved`).
 * A team or a playbook that is gone meanwhile takes only that choice with it. Cancel goes back to
 * the Board, and leaving with something typed and not written asks first (`useLeaveGuard`). The
 * card keeps a form's width wherever it stands: a task's address is a reading column (story 3.4).
 * For a member who may publish (story 3.8), a new task starts from a template where they choose
 * one (`StartFromTemplate`), which fills the form with its words, and what the form holds is kept
 * as a template with "Save as template" (`useSaveTemplate`), a title being all it needs.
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
  /** A team or a playbook the task named is gone, or the templates changed: the choices are asked for anew. */
  onChoiceGone: () => void;
  /** The server says the member may not publish, whatever the page knew of their role. */
  onNotAllowed: () => void;
}) {
  const { chapter } = useMe();
  const navigate = useNavigate();
  const router = useRouter();
  const [typed, setTyped] = useState(() => typedFrom(task));
  const [wrong, setWrong] = useState<Partial<Record<Lacking, string>>>({});
  const [tries, setTries] = useState(0);
  // Once written, the Board follows: nothing typed is to be kept any more.
  const written = useRef(false);
  const guard = useLeaveGuard(
    () => !written.current && JSON.stringify(typed) !== JSON.stringify(typedFrom(task)),
  );
  const toBoard = {
    to: '/$chapter/$place',
    params: { chapter: chapter.slug, place: 'board' },
  } as const;
  /** Cancel: the Board follows with the keyboard on its main content, as after a publish; with something typed the guard asks first, and gives the keyboard itself. */
  const cancel = async () => {
    await navigate(toBoard);
    if (router.state.location.pathname.endsWith('/board')) giveKeyboardTo(null);
  };
  const fields = {
    title: useRef<HTMLTextAreaElement>(null),
    why: useRef<HTMLTextAreaElement>(null),
    done: useRef<HTMLTextAreaElement>(null),
  };
  const title = useTitleTakesKeyboard();
  const template = useSaveTemplate(onChoiceGone, onNotAllowed);
  /**
   * Keeps what the form holds as a template. The title is the one thing the shared schema can
   * refuse here, since every other field is held to its length by its own control and the menus
   * offer only what the chapter has: it is read on its own, and with none the title's field says so.
   */
  const saveAsTemplate = () => {
    const title = newTemplateSchema.shape.title.safeParse(typed.title);
    if (!title.success) {
      setTries(tries + 1);
      setWrong({ title: lacking.title });
      fields.title.current?.focus();
      return;
    }
    template.save({ ...templateFromTyped(typed), title: title.data });
  };
  /** Fills the form with a template's words: the due date is the task's own, and stays as typed. */
  const startFrom = ({ title: name, why, done, size, teamId, playbookId }: Template) => {
    setTyped((before) => ({
      ...before,
      ...{ title: name, why, done, size, teamId: teamId ?? '', playbookId: playbookId ?? '' },
    }));
    setWrong({});
  };
  const { sending, send } = useSendTask(task, {
    // Every field that lacks something is told so at once; the keyboard goes to the first.
    lacking: (named) => {
      setTries(tries + 1);
      setWrong(Object.fromEntries(named.map((field) => [field, lacking[field]])));
      const [first] = named;
      if (first) fields[first].current?.focus();
    },
    // That choice is taken out and the choices are asked for anew; the rest stays as typed.
    choiceGone: (choice) => {
      setTyped((before) => ({ ...before, [choice]: '' }));
      onChoiceGone();
    },
    moved: onMoved,
    notAllowed: onNotAllowed,
    written: () => {
      written.current = true;
    },
  });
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
  const under =
    task && isOffBoard(task.state) && task.state !== 'draft'
      ? standingOf({ ...task, state: task.state }, true)
      : words.whatFor;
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
    <Card className="grid w-full max-w-form grid-cols-1 gap-24 justify-self-center">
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
          send(mayPublish ? 'open' : 'suggested', typed);
        }}
        className="grid grid-cols-1 gap-16"
      >
        {task === undefined && mayPublish && (
          <StartFromTemplate
            templates={board.templates}
            onChoose={startFrom}
            onChanged={onChoiceGone}
            notAllowed={onNotAllowed}
          />
        )}
        {/* One line of words, in a field that takes the lines a long title needs to be read whole.
            Its hint and its error are each one short line, so no room is kept for a second (story
            3.4: the two-line room under Title and Due date made the form's gaps uneven on phones). */}
        <TextArea
          ref={fields.title}
          lines={1}
          label={words.title}
          hint={words.titleHint}
          error={wrong.title}
          errorNumber={tries}
          maxLength={taskLimits.title}
          autoComplete="off"
          aria-required
          onKeyDown={sendOnEnter}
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
        <Choice label={words.team} options={teams} {...control('teamId')} />
        <Choice label={words.size} hint={words.sizeHint} options={sizes} {...control('size')} />
        <Field
          type="date"
          label={words.dueDate}
          hint={words.dueHint(timeZoneLabel(timeZoneOrDevice(board.timeZone)))}
          {...control('due')}
        />
        <Choice label={words.playbook} options={playbooks} {...control('playbookId')} />
        <div className="grid grid-cols-1 gap-8 pt-8">
          <TaskButtons
            task={task}
            mayPublish={mayPublish}
            sending={sending}
            send={(state) => {
              send(state, typed);
            }}
          />
          {mayPublish && (
            <Button variant="quiet" loading={template.saving} {...oncePerGesture(saveAsTemplate)}>
              {words.templates.saveAs}
            </Button>
          )}
          <Button variant="quiet" onClick={() => void cancel()}>
            {words.cancel}
          </Button>
        </div>
      </form>
      {guard}
    </Card>
  );
}
