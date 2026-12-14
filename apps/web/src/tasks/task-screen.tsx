import { useMemberTasks } from './task-data';
import { can, isOffBoard, isOnBoard, liveEvents, type Task, type Tasks } from '@nucleate/shared';
import { claudeTaskUrl } from '@nucleate/shared/connector';
import { Link } from '@tanstack/react-router';
import { ExternalLink } from 'lucide-react';
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { photoAt, useLive } from '../api';
import { onOfflineSynced } from '../pwa/offline-queue';
import { CouldNotLoadNotice, Notice } from '../home-screen';
import { TaskCommentMemory, type CommentDraftMemory } from '../use-comment-draft';
import { Bar } from '../ui/skeleton';
import { RecordEditorReady, RecordResourceReady, useMemberFocus } from '../ui/member-focus';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { taskWords as words, text } from '../text';
import { taskClaudeWords } from '../text/connector';
import { Card } from '../ui/card';
import { ControlGroup } from '../ui/control-group';
import { Icon } from '../ui/icon';
import { VerifiedPanel, useVerifiedTickets } from '../ui/verified-panel';
import { inSentence, secondaryPillLink, titleLink } from '../ui/title-link';
import { Activity } from './activity';
import { TaskActions } from './task-actions';
import { HandInDraft } from './hand-in-draft';
import { TaskForm } from './task-form';
import { breakable, HolderLine, standingOf, TaskFacts } from './task-parts';
import { TaskFormWaiting } from './task-waiting';
import { TemplateGroup } from './templates';
import { TaskGoalLink } from '../growth/task-goal-link';
import { FileLinksCard } from '../links/file-links-card';

/**
 * One part of what a task says, under a heading of its own; what done looks like is set apart on
 * a tint, and so is the comment a task was sent back with, since it is the holder's next thing. Words are shown as they were written; anything else, such as the list of a submission's
 * links, is drawn as given.
 */
function Part({
  title,
  apart = false,
  children,
}: {
  title: string;
  apart?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      // Set apart by its tint, and by an edge in the tint's own colour, which is not seen: a
      // contrast theme takes the tint away and draws that edge in a colour of its own.
      className={`grid grid-cols-1 gap-8 ${apart ? 'rounded-field bg-accent-tint p-16 outline-1 -outline-offset-1 outline-accent-tint outline-solid' : ''}`}
    >
      <h2 id={id} className={`text-body-sm ${apart ? 'text-accent-ink' : 'text-ink-soft'}`}>
        {title}
      </h2>
      {/* As it was written, line by line; a word longer than the card breaks inside it. */}
      {typeof children === 'string' ? (
        <p className="text-body leading-reading wrap-anywhere whitespace-pre-line">{children}</p>
      ) : (
        children
      )}
    </section>
  );
}

/**
 * Where a task stands, under its facts: a member's own suggestion, which is not on the board; who
 * holds it, sent it for review or finished it, and whether that is the reader (`holderLine`,
 * where the keyboard goes when the controls under the task leave), and under them who will review
 * it (answer A7) or, once it is done, who approved it and what it earned (story 3.5); or, open
 * again, who last gave it back and why.
 */
function Standing({
  task,
  holderLine,
}: {
  task: Task;
  holderLine: RefObject<HTMLDivElement | null>;
}) {
  const { chapter, member } = useMe();
  if (isOffBoard(task.state)) {
    return <p className="text-body-sm">{standingOf({ ...task, state: task.state }, false)}</p>;
  }
  if (task.holder) {
    const mine = task.holder.id === member.id;
    const { name } = task.holder;
    const says = {
      done: mine ? words.finishedByYou : words.finishedBy(name),
      'in review': mine ? words.sentByYou : words.sentBy(name),
      'in progress': mine ? words.heldByYou : words.heldBy(name),
    }[task.state === 'done' || task.state === 'in review' ? task.state : 'in progress'];
    return (
      <>
        <HolderLine
          ref={holderLine}
          name={name}
          photo={photoAt(chapter.slug, task.holder.photo)}
          says={says}
        />
        {task.approved ? (
          <HolderLine
            name={task.approved.by.name}
            photo={photoAt(chapter.slug, task.approved.by.photo)}
            says={words.approvedBy(task.approved.by.name, task.approved.xp)}
          />
        ) : task.state === 'done' ? null : task.reviewer ? (
          <HolderLine
            name={task.reviewer.name}
            photo={photoAt(chapter.slug, task.reviewer.photo)}
            says={words.willReview(task.reviewer.name)}
          />
        ) : (
          <p className="text-body-sm">{words.anotherLeadReviews}</p>
        )}
      </>
    );
  }
  if (task.givenBack) {
    const { by, reason } = task.givenBack;
    return <p className="text-body-sm wrap-anywhere">{words.givenBackBy(by, reason)}</p>;
  }
  return null;
}

/**
 * A task to read: its title, what it is and where it stands, the comment it was sent back with
 * while its holder works on it again (story 3.5, at the top and set apart, since it is what to
 * do next), why it matters, what done looks like, the playbook that says how, while it is in
 * review and once it is done what was handed in (story 3.4: the note, and the links as they were
 * given, each opening apart from the app and telling the site nothing of where it was pressed;
 * the evidence stays with a done task), and what the member can do with it
 * (`TaskActions`, stories 3.3 to 3.5).
 * The page hears from the chapter's store when a task on the board was moved, and asks anew,
 * quietly, so that a task somebody else claims shows its holder while the page stands; the form
 * does not listen, so that nothing typed into it is taken away. Under the controls, for a task on
 * the board, its activity (story 3.6): what happened to it and the comments on it, which hears
 * the same word and asks anew as well (`heard`). Between the controls and the activity, for a
 * member who may publish (story 3.8), the way to keep the task's words as a template.
 */
interface OptimisticEntry {
  base: Task;
  task: Task;
}

interface OptimisticState {
  confirmed: OptimisticEntry | undefined;
  pending: OptimisticEntry | undefined;
}

const emptyOptimistic: OptimisticState = { confirmed: undefined, pending: undefined };

function shownOf(task: Task, optimistic: OptimisticState): Task {
  if (optimistic.pending?.base === task) return optimistic.pending.task;
  if (optimistic.confirmed?.base === task) return optimistic.confirmed.task;
  return task;
}

function TaskRead({
  task,
  board,
  optimistic,
  onOptimistic,
  onChanged,
}: {
  task: Task;
  board: Tasks;
  optimistic: OptimisticState;
  onOptimistic: (next: Task | undefined, confirmed?: boolean) => void;
  onChanged: () => void;
}) {
  const { chapter, member } = useMe();
  const [heard, setHeard] = useState(0);
  const shown = shownOf(task, optimistic);
  const changed = useCallback(() => {
    onChanged();
    setHeard((times) => times + 1);
  }, [onChanged]);
  useLive(chapter.slug, {
    onEvent: (event) => {
      if (event === liveEvents.tasks) changed();
    },
    onReopen: changed,
  });
  useEffect(
    () =>
      onOfflineSynced(chapter.slug, member.id, () => {
        onOptimistic(undefined, true);
        changed();
      }),
    [chapter.slug, member.id, onOptimistic, changed],
  );
  const playbook = board.playbooks.find(({ id }) => id === shown.playbookId);
  const holderLine = useRef<HTMLDivElement>(null);
  return (
    <>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-12">
          <h1
            {...useTitleTakesKeyboard()}
            className="w-fit max-w-full text-title wrap-anywhere sm:text-title-lg"
          >
            {shown.title}
          </h1>
          <div role="group" aria-label={words.about} className="grid grid-cols-1 gap-12">
            <TaskFacts task={shown} board={board} full />
            <Standing task={shown} holderLine={holderLine} />
          </div>
        </div>
        {shown.sentBack && (
          <Part title={words.changesAskedBy(shown.sentBack.by)} apart>
            {shown.sentBack.comment}
          </Part>
        )}
        {shown.why && <Part title={words.why}>{shown.why}</Part>}
        {shown.done && (
          <Part title={words.done} apart>
            {shown.done}
          </Part>
        )}
        {playbook && (
          <Part title={words.playbook}>
            <Link
              to="/$chapter/playbooks/$id"
              params={{ chapter: chapter.slug, id: playbook.id }}
              state={{ pressed: true }}
              className={titleLink}
            >
              {playbook.title}
            </Link>
          </Part>
        )}
        {shown.submission && (
          <>
            <Part title={words.whatWasDone}>
              <div className="grid grid-cols-1 gap-8">
                <p className="text-body leading-reading wrap-anywhere whitespace-pre-line">
                  {shown.submission.note}
                </p>
                {shown.submission.viaClaude && (
                  <p className="w-fit max-w-form text-body-sm text-ink-soft">
                    {words.submittedViaClaude}
                  </p>
                )}
              </div>
            </Part>
            <Part title={words.proof}>
              <ul
                aria-label={words.proof}
                className="grid grid-cols-1 gap-8 text-body leading-reading"
              >
                {shown.submission.links.map((link, at) => (
                  <li key={`${at}-${link}`} className="wrap-anywhere">
                    <a href={link} target="_blank" rel="noopener noreferrer" className={inSentence}>
                      {breakable(link)}
                    </a>
                  </li>
                ))}
              </ul>
            </Part>
          </>
        )}
        <TaskActions
          task={shown}
          xp={board.xp[shown.size]}
          onChanged={onChanged}
          onOptimistic={onOptimistic}
          elseTo={holderLine}
        />
        {isOnBoard(shown.state) && (
          <ControlGroup title={taskClaudeWords.group}>
            <a
              href={claudeTaskUrl({
                chapterName: chapter.name,
                taskId: shown.id,
                taskTitle: shown.title,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className={`${secondaryPillLink} w-fit max-w-form`}
            >
              <span>{taskClaudeWords.workWithClaude}</span>
              <span className="sr-only"> {taskClaudeWords.opensInNewTab}</span>
              <Icon icon={ExternalLink} />
            </a>
          </ControlGroup>
        )}
        {isOnBoard(shown.state) && can(member, 'publish-tasks') && <TemplateGroup task={shown} />}
        {isOnBoard(shown.state) && (
          <Activity taskId={shown.id} taskTitle={shown.title} heard={heard} />
        )}
      </Card>
      {isOnBoard(shown.state) && <FileLinksCard targetKind="task" targetId={shown.id} />}
      {isOnBoard(shown.state) && <TaskGoalLink taskId={shown.id} />}
    </>
  );
}

/** A task in grey while it is on its way: a title, a line of facts and a few lines of what it says. */
const waiting = (
  <Card aria-busy className="grid grid-cols-1 gap-24">
    <div aria-hidden className="grid grid-cols-1 gap-12">
      <p className="text-title sm:text-title-lg">
        <Bar>{words.titles.suggested}</Bar>
      </p>
      <p className="text-body-sm">
        <Bar>{words.waiting}</Bar>
      </p>
      <p className="text-body leading-reading">
        <Bar>{words.whatFor}</Bar>
      </p>
    </div>
    <p className="sr-only">{text.load.waiting}</p>
  </Card>
);

/**
 * `/<chapter>/task/<id>` and `/<chapter>/task/new`: one task. A new one is the form, for a member
 * who may publish and for a member who suggests. A task that is not on the board is the form
 * again for a member who may publish it, and a page to read for the member who suggested it; a
 * published task is a page to read for everybody. A task the member is not told of is no task
 * here: a draft's address says as little to a member as an address of nothing.
 */
export function TaskScreen({ id }: { id?: string }) {
  const { chapter, member } = useMe();
  const [memory] = useState<CommentDraftMemory>(() => new Map());
  const parentEditor = useContext(RecordEditorReady);
  const { remember, restore } = useMemberFocus();
  const restoreRow = useCallback(() => {
    restore('ready');
  }, [restore]);
  const loaded = useMemberTasks(chapter.slug, member.id, parentEditor ? undefined : remember);
  const ticket = useVerifiedTickets();
  const onAttach = useContext(RecordResourceReady);
  const [optimistic, setOptimistic] = useState<OptimisticState>(emptyOptimistic);
  const task =
    loaded.state === 'ready' ? loaded.data.tasks.find((one) => one.id === id) : undefined;
  const taskRef = useRef(task);
  taskRef.current = task;
  const activePending =
    task && optimistic.pending?.base === task ? optimistic.pending.task : undefined;
  const shown = task ? shownOf(task, optimistic) : undefined;
  const setOptimisticTask = useCallback((next: Task | undefined, confirmed = false) => {
    setOptimistic((current) => {
      if (!next) {
        return confirmed ? emptyOptimistic : { confirmed: current.confirmed, pending: undefined };
      }
      const base = taskRef.current;
      if (!base) return confirmed ? emptyOptimistic : current;
      if (confirmed) return { confirmed: { base, task: next }, pending: undefined };
      return { confirmed: current.confirmed, pending: { base, task: next } };
    });
  }, []);
  // Only an authorized collection (plus any active optimistic move on it) can establish whether
  // this author holds the task. Keep the typed draft while any unconfirmed optimistic move is in
  // flight so rollback restores it, while suppressing the leave guard once the page says it was sent.
  const holding = shown?.state === 'in progress' && shown.holder?.id === member.id;
  const release = loaded.state === 'ready' && !holding && !activePending;
  const suppress = loaded.state === 'ready' && !holding;
  return (
    <HandInDraft
      key={chapter.slug + '/' + member.id + '/' + (id ?? '')}
      release={release}
      suppress={suppress}
    >
      <TaskCommentMemory value={memory}>
        <VerifiedPanel
          data={loaded.state === 'ready' ? loaded : undefined}
          ticket={ticket}
          onAttach={onAttach ?? restoreRow}
          fallback={
            loaded.state === 'refused' ? (
              <Card>
                <CouldNotLoadNotice retry={loaded.retry} />
              </Card>
            ) : id === undefined ? (
              <TaskFormWaiting mayPublish={can(member, 'publish-tasks')} />
            ) : (
              waiting
            )
          }
        >
          {(answer) => (
            <RecordEditorReady value={parentEditor ?? restoreRow}>
              <TaskContents
                id={id}
                task={answer.data.tasks.find((one) => one.id === id)}
                optimistic={optimistic}
                onOptimistic={setOptimisticTask}
                loaded={answer}
              />
            </RecordEditorReady>
          )}
        </VerifiedPanel>
      </TaskCommentMemory>
    </HandInDraft>
  );
}

function TaskContents({
  id,
  task,
  optimistic,
  onOptimistic,
  loaded,
}: {
  id: string | undefined;
  task: Task | undefined;
  optimistic: OptimisticState;
  onOptimistic: (next: Task | undefined, confirmed?: boolean) => void;
  loaded: Extract<ReturnType<typeof useMemberTasks>, { state: 'ready' }>;
}) {
  const { member } = useMe();
  const [refused, setRefused] = useState(false);
  if (refused) return <NotForYourRole action="publish-tasks" saidByTheServer />;
  const mayPublish = can(member, 'publish-tasks');
  const board = loaded.data;
  if (id !== undefined && !task) {
    return (
      <Card>
        <Notice title={words.noTask}>
          <p className="text-body-sm text-ink-soft">{text.shell.choosePlace}</p>
        </Notice>
      </Card>
    );
  }
  if (task && !(isOffBoard(task.state) && mayPublish))
    return (
      <TaskRead
        task={task}
        board={board}
        optimistic={optimistic}
        onOptimistic={onOptimistic}
        onChanged={loaded.refresh}
      />
    );
  return (
    <TaskForm
      task={task}
      board={board}
      mayPublish={mayPublish}
      onMoved={loaded.retry}
      // The menus are asked for anew; what was typed stays, since the form stands where it is.
      onChoiceGone={loaded.refresh}
      onNotAllowed={() => {
        setRefused(true);
      }}
    />
  );
}
