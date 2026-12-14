import {
  answerBy,
  can,
  dayOf,
  isHeld,
  isOnBoard,
  sendBackSchema,
  taskLimits,
  timeOfDay,
  timeZoneOrDevice,
  type Assign,
  type GiveBack,
  type SendBack,
  type Submit,
  type Task,
  type TaskMove,
  type TaskRefused,
} from '@nucleate/shared';
import { useContext, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { api, refusalOf, useAnswer, wasAnswered } from '../api';
import { RecordWriteRefusal } from '../notifications/recipient-check';
import { applyTaskMoveOptimistically } from '../pwa/offline-overlays';
import { enqueueOfflineAction } from '../pwa/offline-queue';
import { isDeviceOffline } from '../pwa/offline-shell';
import { NotLoaded } from '../ui/not-loaded';
import { useMe } from '../shell/chapter';
import { ChooseMember } from '../teams/team-parts';
import { taskWords as words, text } from '../text';
import { offlineWords } from '../text/offline';
import { Button } from '../ui/button';
import { ControlGroup } from '../ui/control-group';
import { Field, TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { useLeaveGuard } from '../ui/leave-guard';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { useToast } from '../ui/toast';
import { SubmitForm } from './submit-form';

/** What a refused move says on the page, by why it was refused and whom it was for. */
function saidOf(refused: TaskRefused['refused'], move: TaskMove, holder: string): string {
  if (refused === 'holdLimit') {
    return move === 'assign' ? words.refused.holdLimitOf(holder) : words.refused.holdLimit;
  }
  if (refused === 'gone') return words.refused.gone;
  if (refused === 'noMember') return words.refused.noMember;
  if (refused === 'snoozed') return words.refused.snoozed;
  return words.changed;
}

/**
 * The one way the page moves a task: the server answers, and the page asks for the task anew
 * either way (`onChanged`), so that what it shows is what the store holds. A move that was made is
 * said in a toast; one that was refused is said on the page, under the controls, where it stays to
 * be read: it has gone to somebody else, or whoever is to hold it holds three already. One move at
 * a time: a press while one is under way does nothing.
 */
function useMoveTask(
  task: Task,
  onChanged: () => void,
  onOptimistic?: (next: Task | undefined, confirmed?: boolean) => void,
) {
  const { chapter, member } = useMe();
  const refusedWrite = useContext(RecordWriteRefusal);
  const [moving, setMoving] = useState<TaskMove>();
  // What was refused, and which move it was, so that it is said near the press.
  const [refused, setRefused] = useState<{ move: TaskMove; said: string }>();
  const showToast = useToast();
  const queueOfflineMove = (way: TaskMove, asked?: GiveBack | Assign | Submit | SendBack) => {
    enqueueOfflineAction({
      kind: 'task-move',
      chapter: chapter.slug,
      memberId: member.id,
      memberName: member.name,
      memberPhoto: member.photo,
      taskId: task.id,
      taskTitle: task.title,
      move: way,
      payload: asked,
    });
    showToast({ message: offlineWords.queuedToast });
    onChanged();
  };
  const move = (
    way: TaskMove,
    said: string,
    asked?: GiveBack | Assign | Submit | SendBack,
    holder = '',
  ) => {
    if (moving) return;
    setRefused(undefined);
    const optimisticNext = applyTaskMoveOptimistically(
      task,
      way,
      { id: member.id, name: member.name, photo: member.photo },
      asked,
    );
    const offline = isDeviceOffline();
    onOptimistic?.(optimisticNext, offline);
    if (offline) {
      queueOfflineMove(way, asked);
      return;
    }
    setMoving(way);
    api
      .moveTask(chapter.slug, task.id, way, asked, member.id)
      .then(
        (answer) => {
          if ('refused' in answer) {
            onOptimistic?.(undefined);
            setRefused({ move: way, said: saidOf(answer.refused, way, holder) });
          } else {
            onOptimistic?.(answer, true);
            showToast({ message: said });
          }
          onChanged();
        },
        async (error: unknown) => {
          if (await refusedWrite(error)) {
            onOptimistic?.(undefined);
            return;
          }
          if (!wasAnswered(error) && isDeviceOffline()) {
            onOptimistic?.(optimisticNext, true);
            queueOfflineMove(way, asked);
            return;
          }
          onOptimistic?.(undefined);
          // Not theirs to move any more, or not their role's: the task is shown as it is now.
          if (refusalOf(error) === 'not-allowed') {
            setRefused({ move: way, said: words.changed });
            onChanged();
          } else showToast({ message: wasAnswered(error) ? words.notMoved : words.noAnswer });
        },
      )
      .finally(() => {
        setMoving(undefined);
      });
  };
  return { moving, refused, move };
}

/**
 * The reason a task is given back or taken with: a field of one line, which the controls under it
 * read through `reasonOr`: the reason as typed, or nothing, with the field asking for one and
 * taking the keyboard.
 */
function useReason(label: string) {
  const [reason, setReason] = useState('');
  const [tries, setTries] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const wrong = tries > 0 && reason.trim() === '';
  const reasonOr = (): string | undefined => {
    if (reason.trim() !== '') return reason.trim();
    setTries(tries + 1);
    field.current?.focus();
    return undefined;
  };
  const control = (
    <div className="grid w-full grid-cols-1">
      <Field
        ref={field}
        label={label}
        hint={words.reasonHint}
        error={wrong ? words.noReason : undefined}
        errorNumber={tries}
        steady
        value={reason}
        maxLength={taskLimits.reason}
        autoComplete="off"
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
    </div>
  );
  return { control, reasonOr };
}

/**
 * Whom a task is assigned to, for a member who may assign tasks: one of the chapter's people by
 * name, those who can open the chapter, and Assign under the menu. The people are asked for here,
 * since only this control needs them; while they are on their way the control waits in its own
 * shape.
 */
function AssignTo({
  onAssign,
}: {
  /** Assigns to the member chosen, or says with `false` that it did not, so that the choice stays. */
  onAssign: (member: string, name: string) => boolean;
}) {
  const { chapter, member } = useMe();
  const people = useAnswer(() => api.people(chapter.slug, member.id));
  if (people.state === 'loading') {
    return (
      <div aria-hidden className="grid grid-cols-1 gap-8">
        {waitingLine(words.assignTo)}
        {waitingBlock('h-control-dense rounded-field')}
        {waitingBlock('h-control-dense w-96 rounded-control')}
      </div>
    );
  }
  if (people.state === 'refused') {
    return <NotLoaded says={words.peopleNotLoaded} retry={people.retry} />;
  }
  // A lead is told who is paused (answer A22); a paused member holds nothing.
  const active = people.data.filter(({ status }) => status !== 'paused');
  return (
    <ChooseMember
      label={words.assignTo}
      choices={active}
      action={words.assign}
      onChoose={(member) => onAssign(member, active.find(({ id }) => id === member)?.name ?? '')}
    />
  );
}

type Move = ReturnType<typeof useMoveTask>;

/** A moment as the page writes one, on the reader's own clock: "Thu 4 Dec, 09:00". */
function whenOn(moment: Date, zone: string) {
  return text.when(dayOf(moment, zone), timeOfDay(moment, zone));
}

/** A refused move said on the page, where it stays to be read. */
export function Refused({ said }: { said: string }) {
  return (
    <p role="alert" className="w-fit max-w-full text-body-sm leading-reading text-red-ink">
      {said}
    </p>
  );
}

/**
 * The question under a task its holder has gone quiet on (story 3.7), first of the holder's
 * groups since it is what to answer first, and set apart on the accent's tint as the comment a
 * task was sent back with is, so that it reads as the next thing and not as one more group of
 * controls: that nothing has happened for a week, the moment it goes back to Open without an
 * answer, on the reader's own clock, in ink at body size, and the two answers, "Yes, still on it"
 * and "Snooze for a day", a secondary and a quiet button, side by side where there is room and
 * each the full width under the other on a phone. A snooze is had once for each hold: a sentence
 * stands in the button's place after it.
 */
export function NudgeQuestion({
  says,
  level = 2,
  children,
}: {
  /** What follows without an answer, with the moment on the reader's own clock. */
  says: string;
  /** The heading's level: a level 2 under a page's title; the components page, whose blocks are level 2, shows one at level 3. */
  level?: 2 | 3;
  /** The answers. */
  children: ReactNode;
}) {
  const id = useId();
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <section
      role="group"
      aria-labelledby={id}
      // Set apart by the tint, with an edge in the tint's own colour for a contrast theme, as "What
      // done looks like" is.
      className="grid grid-cols-1 gap-16 rounded-field bg-accent-tint p-16 outline-1 -outline-offset-1 outline-accent-tint outline-solid"
    >
      <div className="grid grid-cols-1 gap-8">
        <Heading id={id} className="text-body-sm text-accent-ink">
          {words.nudge.title}
        </Heading>
        <p className="text-body leading-reading">{says}</p>
      </div>
      <div className="grid grid-cols-1 gap-8 sm:flex sm:flex-wrap sm:items-center">{children}</div>
    </section>
  );
}

/** The question with its two answers, as the holder of a task in progress has it. */
function NudgeControls({
  asked,
  snoozedOnce,
  moving,
  move,
}: { asked: string; snoozedOnce: boolean } & Pick<Move, 'moving' | 'move'>) {
  const { member } = useMe();
  const by = whenOn(answerBy(new Date(asked)), timeZoneOrDevice(member.timeZone));
  return (
    <NudgeQuestion says={words.nudge.says(by)}>
      <>
        <Button
          variant="secondary"
          loading={moving === 'still-on-it'}
          {...oncePerGesture(() => {
            move('still-on-it', words.nudge.kept);
          })}
        >
          {words.nudge.yes}
        </Button>
        {snoozedOnce ? (
          <p className="text-body-sm text-ink-soft">{words.nudge.snoozedOnce}</p>
        ) : (
          <Button
            variant="quiet"
            loading={moving === 'snooze'}
            {...oncePerGesture(() => {
              move('snooze', words.nudge.snoozed);
            })}
          >
            {words.nudge.snooze}
          </Button>
        )}
      </>
    </NudgeQuestion>
  );
}

/**
 * Until when the holder's snooze lasts, while it does, on the reader's own clock; nothing once it
 * is over. It can be given the keyboard: it is what stands where the question stood.
 */
function SnoozedLine({ until }: { until: string }) {
  const { member } = useMe();
  const ends = new Date(until);
  if (ends.getTime() <= Date.now()) return null;
  return (
    <p
      tabIndex={-1}
      className="border-t border-line pt-24 text-body-sm leading-reading text-ink-soft"
    >
      {words.nudge.snoozedUntil(whenOn(ends, timeZoneOrDevice(member.timeZone)))}
    </p>
  );
}

/**
 * Where the question stands, for the holder of a task in progress: the question while it stands,
 * else the sentence that says until when it is snoozed, else nothing; and under either, a refused
 * answer, near the press. A place of its own for the keyboard (`KeyboardPlace`): after Snooze the
 * sentence takes it, and after Yes, when nothing stands here, the next thing to do, Send for
 * review.
 */
function NudgeSpot({
  task,
  moving,
  refused,
  move,
  elseTo,
}: { task: Task; elseTo: RefObject<HTMLElement | null> } & Pick<
  Move,
  'moving' | 'refused' | 'move'
>) {
  const snoozed = task.snoozedUntil && !task.asked && new Date(task.snoozedUntil) > new Date();
  const ofANudge = refused && isAnAnswer(refused.move);
  if (!task.asked && !snoozed && !ofANudge) return null;
  return (
    <KeyboardPlace elseTo={elseTo}>
      <div className="grid grid-cols-1 gap-16">
        {task.asked ? (
          <NudgeControls
            asked={task.asked}
            snoozedOnce={task.snoozedUntil !== null}
            moving={moving}
            move={move}
          />
        ) : (
          snoozed && task.snoozedUntil && <SnoozedLine until={task.snoozedUntil} />
        )}
        {ofANudge && <Refused said={refused.said} />}
      </div>
    </KeyboardPlace>
  );
}

/** Whether a move is one of the holder's two answers to the question, which move nothing on the board. */
const isAnAnswer = (move: TaskMove) => move === 'still-on-it' || move === 'snooze';

/** What the holder does with their task: why they give it back, and Give back. */
function HoldersControls({ moving, move }: Pick<Move, 'moving' | 'move'>) {
  const { control, reasonOr } = useReason(words.reason);
  return (
    <>
      {control}
      <Button
        variant="secondary"
        loading={moving === 'give-back'}
        {...oncePerGesture(() => {
          const reason = reasonOr();
          if (reason !== undefined) move('give-back', words.givenBack, { reason });
        })}
      >
        {words.giveBack}
      </Button>
    </>
  );
}

/**
 * What a lead or coordinator does with a task somebody else holds (answer A36): why they take it
 * from them, and then Give back, on the holder's behalf, or Assign to somebody else, which takes
 * it back and gives it on in one move. The one reason serves both.
 */
function LeadsControls({ moving, move }: Pick<Move, 'moving' | 'move'>) {
  const { control, reasonOr } = useReason(words.reasonToTake);
  return (
    <>
      {control}
      <Button
        variant="secondary"
        loading={moving === 'give-back'}
        {...oncePerGesture(() => {
          const reason = reasonOr();
          if (reason !== undefined) move('give-back', words.givenBack, { reason });
        })}
      >
        {words.giveBack}
      </Button>
      <div className="grid w-full grid-cols-1">
        <AssignTo
          onAssign={(member, name) => {
            const reason = reasonOr();
            if (reason === undefined) return false;
            move('assign', words.assigned(name), { member, reason }, name);
            return true;
          }}
        />
      </div>
    </>
  );
}

/**
 * What the reviewer does with work that was handed in (story 3.5): two groups. "Review", with
 * what approving means (that the task is done and what its holder earns) over Approve, the
 * primary button; and "Ask for changes", with the comment for whoever did the work and Ask for
 * changes, which asks for the comment first ("Say what to change.", the keyboard on the field)
 * and sends nothing without one. A comment typed and not sent is not lost without a word
 * (`useLeaveGuard`).
 */
function ReviewControls({
  holder,
  xp,
  moving,
  move,
}: { holder: string; xp: number } & Pick<Move, 'moving' | 'move'>) {
  const [comment, setComment] = useState('');
  const [tries, setTries] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const wrong = tries > 0 && !sendBackSchema.safeParse({ comment }).success;
  const guard = useLeaveGuard(() => comment !== '');
  const askForChanges = () => {
    const read = sendBackSchema.safeParse({ comment });
    if (!read.success) {
      setTries(tries + 1);
      field.current?.focus();
      return;
    }
    move('send-back', words.sentBack, read.data);
  };
  return (
    <>
      <ControlGroup title={words.review}>
        <p className="text-body-sm leading-reading text-ink-soft">
          {words.approveMeans(holder, xp)}
        </p>
        <Button
          loading={moving === 'approve'}
          {...oncePerGesture(() => {
            move('approve', words.approved);
          })}
        >
          {words.approve}
        </Button>
      </ControlGroup>
      <ControlGroup title={words.askForChanges}>
        <div className="grid w-full grid-cols-1">
          <TextArea
            ref={field}
            label={words.changes}
            hint={words.changesHint}
            error={wrong ? words.noChanges : undefined}
            errorNumber={tries}
            maxLength={taskLimits.text}
            steady
            aria-required
            value={comment}
            onChange={(event) => {
              setComment(event.target.value);
            }}
          />
        </div>
        <Button
          variant="secondary"
          loading={moving === 'send-back'}
          {...oncePerGesture(askForChanges)}
        >
          {words.askForChanges}
        </Button>
      </ControlGroup>
      {guard}
    </>
  );
}

/**
 * What a member does with a task on the board (stories 3.3 to 3.5), under what it says. Open:
 * Claim task, for everybody, and for a lead or coordinator whom to assign it to. Held by the
 * member: two groups, handing their work in (`SubmitForm`) and, under it, why they give it back
 * and Give back. Held by somebody else: nothing for a member, since the page says who; for a lead
 * or coordinator, why they take it from them, and Give back or Assign to (answer A36). Sent for
 * review by the member: one sentence, that it can be changed only once it is sent back, which
 * takes the keyboard when the form leaves. In review, for whoever may review it (the one
 * permissions function: its reviewer, or a lead, and never whoever did the work): Approve, and
 * the comment to ask for changes with (`ReviewControls`, story 3.5). A move that was refused is
 * said here, under the controls, and the page shows the task as it is now; so a claim that came a
 * moment too late reads that it has gone, and then who holds it. Whichever control stands here
 * after a move takes the keyboard, else its sentence, and when nothing does, the line that says
 * who holds or finished it (`KeyboardPlace`). A holder who was asked whether they are still on
 * the task (story 3.7) answers first of all, set apart above the hand-in (`NudgeSpot`), where a
 * refused answer is said and, while a snooze lasts, one sentence says until when.
 */
export function TaskActions({
  task,
  xp,
  onChanged,
  onOptimistic,
  elseTo,
}: {
  task: Task;
  /** What the task earns once it is done: its size's XP, from the chapter's settings. */
  xp: number;
  onChanged: () => void;
  /** Shows a task move immediately and clears it on refusal. */
  onOptimistic?: (next: Task | undefined, confirmed?: boolean) => void;
  /** The line that says who holds the task: where the keyboard goes when the controls leave. */
  elseTo: RefObject<HTMLElement | null>;
}) {
  const { member } = useMe();
  const { moving, refused, move } = useMoveTask(task, onChanged, onOptimistic);
  const sendButton = useRef<HTMLButtonElement>(null);
  if (!isOnBoard(task.state)) return null;
  const open = task.state === 'open';
  const held = task.holder?.id === member.id;
  const inProgress = task.state === 'in progress';
  const inReview = task.state === 'in review';
  const mayAssign = can(member, 'assign-tasks');
  const heldByAnother = inProgress && !held;
  const mayReview =
    inReview &&
    task.holder !== null &&
    can(member, 'review-tasks', { holder: task.holder.id, reviewer: task.reviewer?.id ?? null });
  // A task somebody else holds, or one in review that is not theirs to review, leaves a member
  // nothing to do, and nothing is drawn, unless a refused move still has to be read: a claim that
  // came a moment too late. The place stays, so that the keyboard is taken somewhere when the
  // controls leave.
  const drawn =
    open || (isHeld(task.state) && held) || (heldByAnother && mayAssign) || mayReview || refused;
  return (
    <KeyboardPlace elseTo={elseTo}>
      {drawn && (
        <div className="grid grid-cols-1 gap-24">
          {open && (
            <ControlGroup>
              <Button
                loading={moving === 'claim'}
                {...oncePerGesture(() => {
                  move('claim', words.claimed);
                })}
              >
                {words.claim}
              </Button>
              {mayAssign && (
                <div className="grid w-full grid-cols-1">
                  <AssignTo
                    onAssign={(chosen, name) => {
                      move('assign', words.assigned(name), { member: chosen }, name);
                      return true;
                    }}
                  />
                </div>
              )}
            </ControlGroup>
          )}
          {inProgress && held && (
            <>
              <NudgeSpot
                task={task}
                moving={moving}
                refused={refused}
                move={move}
                elseTo={sendButton}
              />
              <ControlGroup title={words.handIn}>
                <SubmitForm
                  sendButton={sendButton}
                  sending={moving === 'submit'}
                  onSend={(asked) => {
                    move('submit', words.sent, asked);
                  }}
                />
              </ControlGroup>
              <ControlGroup title={words.giveItBack}>
                <HoldersControls moving={moving} move={move} />
              </ControlGroup>
            </>
          )}
          {heldByAnother && mayAssign && (
            <ControlGroup title={words.takeItBack}>
              <LeadsControls moving={moving} move={move} />
            </ControlGroup>
          )}
          {inReview && held && (
            <p tabIndex={-1} className="border-t border-line pt-24 text-body-sm leading-reading">
              {words.locked}
            </p>
          )}
          {mayReview && task.holder && (
            <ReviewControls holder={task.holder.name} xp={xp} moving={moving} move={move} />
          )}
          {refused && !isAnAnswer(refused.move) && <Refused said={refused.said} />}
        </div>
      )}
    </KeyboardPlace>
  );
}
