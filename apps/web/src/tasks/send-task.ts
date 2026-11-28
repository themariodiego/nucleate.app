import {
  newTaskSchema,
  taskChangeSchema,
  type NewTask,
  type Task,
  type TaskChange,
  type TaskSize,
} from '@nucleate/shared';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { api, refusalOf, wasAnswered } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { giveKeyboardTo } from '../ui/keyboard';
import { useToast } from '../ui/toast';

const words = text.tasks;

/** What the form holds, as its controls hold it: no team, no day and no playbook are empty words. */
export const typedFrom = (task?: Task) => ({
  title: task?.title ?? '',
  why: task?.why ?? '',
  done: task?.done ?? '',
  teamId: task?.teamId ?? '',
  size: task?.size ?? ('medium' satisfies TaskSize),
  due: task?.due ?? '',
  playbookId: task?.playbookId ?? '',
});
export type Typed = ReturnType<typeof typedFrom>;

/** The fields the shared schema can refuse, in the form's order, each with what is said under it. */
export const lacking = { title: words.noTitle, why: words.noWhy, done: words.noDone };
export type Lacking = keyof typeof lacking;

/** Where a write can put a task: the states the form sends it to. */
export type Written = (NewTask | TaskChange)['state'];

/** What is said when a task was written, by where it then stands. */
const said: Record<Written, string> = {
  open: words.published,
  draft: words.draftSaved,
  suggested: words.suggested,
  declined: words.declined,
};

/** What the form is told of a task that was not written, each for it to show in its own place. */
interface Told {
  /** The shared schema refused these fields, and nothing was sent. */
  lacking: (fields: Lacking[]) => void;
  /** A team or a playbook the task named is gone: that choice is to be taken out. */
  choiceGone: (choice: 'teamId' | 'playbookId') => void;
  /** Somebody else published or decided on the task meanwhile. */
  moved: () => void;
  /** The server says the member may not publish, whatever the page knew of their role. */
  notAllowed: () => void;
  /** The task was written and the Board follows: nothing typed is to be kept any more. */
  written: () => void;
}

/**
 * The one way the form sends a task: as it is to stand, read by the shared schema first. Nothing
 * is shown as written before the server has answered, because it can refuse. Written, the Board
 * follows, which lists the task where it now stands, with the keyboard on it and a toast. A task
 * that was not written is said so, in a toast or to the form (`Told`), and what was typed stays
 * with the form. One send at a time: a press while one is under way does nothing.
 */
export function useSendTask(task: Task | undefined, told: Told) {
  const { chapter } = useMe();
  const [sending, setSending] = useState<Written>();
  const navigate = useNavigate();
  const showToast = useToast();

  const send = (state: Written, typed: Typed) => {
    if (sending) return;
    const none = (id: string) => id || null;
    const { teamId, due, playbookId } = typed;
    const all = { ...typed, teamId: none(teamId), due: none(due), playbookId: none(playbookId) };
    const read =
      state === 'declined'
        ? taskChangeSchema.safeParse({ state })
        : newTaskSchema.safeParse({ ...all, state });
    if (!read.success) {
      const named = (field: Lacking) => read.error.issues.some(({ path }) => path[0] === field);
      told.lacking((Object.keys(lacking) as Lacking[]).filter(named));
      return;
    }
    told.lacking([]);
    setSending(state);
    api
      .writeTask(chapter.slug, read.data, task?.id)
      .then(
        async (answer) => {
          if (!('refused' in answer)) {
            showToast({ message: said[state] });
            told.written();
            const board = { chapter: chapter.slug, place: 'board' };
            await navigate({ to: '/$chapter/$place', params: board });
            // The button that was pressed is gone with the form: the keyboard is on the Board.
            giveKeyboardTo(null);
          } else if (answer.refused === 'moved') {
            showToast({ message: words.changed });
            told.moved();
          } else {
            const team = answer.refused === 'noTeam';
            showToast({ message: team ? words.teamGone : words.playbookGone });
            told.choiceGone(team ? 'teamId' : 'playbookId');
          }
        },
        (error: unknown) => {
          if (refusalOf(error) === 'not-allowed') told.notAllowed();
          // With no answer at all, the server may have written it.
          else showToast({ message: wasAnswered(error) ? words.notSaved : words.noAnswer });
        },
      )
      .finally(() => {
        setSending(undefined);
      });
  };
  return { sending, send };
}
