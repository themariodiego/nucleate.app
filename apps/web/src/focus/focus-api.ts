import {
  focusSchema,
  weekSchema,
  workingSchema,
  type EndFocus,
  type Focus,
  type StartFocus,
} from '@nucleate/shared/focus';
import { ask, conflictOf } from '../api';
import type { MemberAnswer } from '../tab-member';

/**
 * A member's focus as this tab read it, with the moment it arrived on this device's own steady
 * clock (`performance.now`): the session's time is the server's count then, and what has passed
 * here since. The wall clock's moment is kept beside it, to see by whether the device has slept
 * since (`sleptSince`).
 */
export interface FocusRead {
  focus: Focus;
  readAt: number;
  readWall: number;
}

const at = (chapter: string) => `/api/c/${chapter}/sessions`;
const as = (member: string) => ({ 'X-Expected-Member': member });

async function read(answer: Response): Promise<MemberAnswer<FocusRead>> {
  const focus = focusSchema.parse(await answer.json());
  const data = { focus, readAt: performance.now(), readWall: Date.now() };
  return { memberId: focus.memberId, data };
}

/** The routes of a member's focus sessions (story 7.1), each bound to the member the tab was opened as. */
export const focusApi = {
  read: async (chapter: string, member: string) =>
    read(await ask(at(chapter), 'GET', undefined, as(member))),
  start: async (chapter: string, member: string, session: StartFocus) =>
    read(await ask(at(chapter), 'POST', session, as(member))),
  move: async (chapter: string, member: string, id: string, move: 'pause' | 'resume') =>
    read(await ask(`${at(chapter)}/${encodeURIComponent(id)}/${move}`, 'POST', {}, as(member))),
  end: async (chapter: string, member: string, id: string, ending: EndFocus = {}) =>
    read(await ask(`${at(chapter)}/${encodeURIComponent(id)}/end`, 'POST', ending, as(member))),
  /** Who else in the chapter is working now (story 7.3): the one answer here that is not the member's own. */
  working: async (chapter: string, member: string) =>
    workingSchema.parse(
      await (await ask(`${at(chapter)}/working`, 'GET', undefined, as(member))).json(),
    ).working,
  /** The member's own week, day by day, with the week before and their goal (story 7.4). */
  week: async (chapter: string, member: string) =>
    weekSchema.parse(await (await ask(`${at(chapter)}/week`, 'GET', undefined, as(member))).json()),
  /** Sets the member's own weekly goal, and answers their week with it. */
  setGoal: async (chapter: string, member: string, hours: number) =>
    weekSchema.parse(await (await ask(`${at(chapter)}/goal`, 'PUT', { hours }, as(member))).json()),
  /** What a refused change says the focus is: the answer to a change its state did not allow (409). */
  stands: async (error: unknown) => {
    const said = conflictOf(error);
    return said && read(said);
  },
};
