import {
  can,
  isOnBoard,
  mostHeld,
  type Assign,
  type GiveBack,
  type Task,
  type TaskMove,
  type TaskRefused,
} from '@nucleate/shared';
import { useRef, useState } from 'react';
import { api, refusalOf, useAnswer, wasAnswered } from '../api';
import { NotLoaded } from '../home-screen';
import { useMe } from '../shell/chapter';
import { ChooseMember } from '../teams/team-parts';
import { text } from '../text';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { useToast } from '../ui/toast';

const words = text.tasks;

/** What a refused move says on the page, by why it was refused and whom it was for. */
function saidOf(refused: TaskRefused['refused'], move: TaskMove, holder: string): string {
  if (refused === 'holdLimit') {
    return move === 'assign'
      ? words.refused.holdLimitOf(holder, mostHeld)
      : words.refused.holdLimit(mostHeld);
  }
  if (refused === 'gone') return words.refused.gone;
  if (refused === 'noMember') return words.refused.noMember;
  return words.changed;
}

/**
 * The one way the page moves a task: the server answers, and the page asks for the task anew
 * either way (`onChanged`), so that what it shows is what the store holds. A move that was made is
 * said in a toast; one that was refused is said on the page, under the buttons, where it stays to
 * be read: it has gone to somebody else, or whoever is to hold it holds three already. One move at
 * a time: a press while one is under way does nothing.
 */
function useMoveTask(task: Task, onChanged: () => void) {
  const { chapter } = useMe();
  const [moving, setMoving] = useState<TaskMove>();
  const [refused, setRefused] = useState<string>();
  const showToast = useToast();
  const move = (way: TaskMove, said: string, asked?: GiveBack | Assign, holder = '') => {
    if (moving) return;
    setMoving(way);
    setRefused(undefined);
    api
      .moveTask(chapter.slug, task.id, way, asked)
      .then(
        (answer) => {
          if ('refused' in answer) setRefused(saidOf(answer.refused, way, holder));
          else showToast({ message: said });
          onChanged();
        },
        (error: unknown) => {
          // Not theirs to move any more, or not their role's: the task is shown as it is now.
          if (refusalOf(error) === 'not-allowed') {
            setRefused(words.changed);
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

/** The reason a task is given back with: a field of one line, and the button under it. */
function GiveBackForm({
  moving,
  onGiveBack,
}: {
  moving: boolean;
  onGiveBack: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [tries, setTries] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const wrong = tries > 0 && reason.trim() === '';
  return (
    <div className="grid grid-cols-1 justify-items-start gap-16">
      <div className="grid w-full grid-cols-1">
        <Field
          ref={field}
          label={words.reason}
          hint={words.reasonHint}
          error={wrong ? words.noReason : undefined}
          errorNumber={tries}
          steady
          value={reason}
          maxLength={140}
          autoComplete="off"
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </div>
      <Button
        variant="secondary"
        loading={moving}
        {...oncePerGesture(() => {
          if (reason.trim() === '') {
            setTries(tries + 1);
            field.current?.focus();
            return;
          }
          onGiveBack(reason.trim());
        })}
      >
        {words.giveBack}
      </Button>
    </div>
  );
}

/**
 * Whom an open task is assigned to, for a member who may assign tasks: one of the chapter's people
 * by name, and Assign under the menu. The people are asked for here, since only this control
 * needs them; while they are on their way the control waits in its own shape.
 */
function AssignTo({ onAssign }: { onAssign: (member: string, name: string) => void }) {
  const { chapter } = useMe();
  const people = useAnswer(() => api.people(chapter.slug));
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
  return (
    <ChooseMember
      label={words.assignTo}
      choices={people.data}
      action={words.assign}
      onChoose={(member) => {
        onAssign(member, people.data.find(({ id }) => id === member)?.name ?? '');
      }}
    />
  );
}

/**
 * What a member does with a task on the board (story 3.3), under what it says. Open: Claim task,
 * for everybody, and for a lead or coordinator whom to assign it to. Held by the member: why they
 * give it back, and Give back. Held by somebody else: nothing, since the page says who. A move
 * that was refused is said here, under the buttons, and the page shows the task as it is now; so
 * a claim that came a moment too late reads that it has gone, and then who holds it. Whichever
 * control stands here after a move takes the keyboard (`KeyboardPlace`).
 */
export function TaskActions({ task, onChanged }: { task: Task; onChanged: () => void }) {
  const { member } = useMe();
  const { moving, refused, move } = useMoveTask(task, onChanged);
  if (!isOnBoard(task.state)) return null;
  const open = task.state === 'open';
  const held = task.holder?.id === member.id;
  // A task somebody else holds leaves nothing to do, and nothing is drawn, unless a refused move
  // still has to be read: a claim that came a moment too late.
  if (!open && !held && !refused) return null;
  return (
    <KeyboardPlace>
      <div className="grid grid-cols-1 justify-items-start gap-16 border-t border-line pt-24">
        {refused && (
          <p role="alert" className="text-body-sm text-red-ink">
            {refused}
          </p>
        )}
        {open && (
          <Button
            loading={moving === 'claim'}
            {...oncePerGesture(() => {
              move('claim', words.claimed);
            })}
          >
            {words.claim}
          </Button>
        )}
        {open && can(member, 'assign-tasks') && (
          <div className="grid w-full grid-cols-1">
            <AssignTo
              onAssign={(chosen, name) => {
                move('assign', words.assigned(name), { member: chosen }, name);
              }}
            />
          </div>
        )}
        {held && (
          <GiveBackForm
            moving={moving === 'give-back'}
            onGiveBack={(reason) => {
              move('give-back', words.givenBack, { reason });
            }}
          />
        )}
      </div>
    </KeyboardPlace>
  );
}
