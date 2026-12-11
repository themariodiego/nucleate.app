import {
  oneOnOneDetailSchema,
  oneOnOneListSchema,
  oneOnOneRefusedSchema,
  type ActionItemToTask,
  type NewOneOnOne,
  type NewOneOnOneActionItem,
  type OneOnOneChange,
} from '@nucleate/shared/one-on-ones';
import { ask, conflictOf } from '../api';

const as = (member: string) => ({ 'X-Expected-Member': member });
const readList = async (answer: Promise<Response>) =>
  oneOnOneListSchema.parse(await (await answer).json());
const readDetail = async (answer: Promise<Response>) =>
  oneOnOneDetailSchema.parse(await (await answer).json());

/** The routes of 1:1s (story 9.3), each bound to the member the tab opened as. */
export const oneOnOnesApi = {
  list: async (chapter: string, member: string) => {
    const data = await readList(ask(`/api/c/${chapter}/one-on-ones`, 'GET', undefined, as(member)));
    return { memberId: data.memberId, data };
  },
  read: async (chapter: string, member: string, id: string) => {
    const data = await readDetail(
      ask(`/api/c/${chapter}/one-on-ones/${encodeURIComponent(id)}`, 'GET', undefined, as(member)),
    );
    return { memberId: data.memberId, data };
  },
  plan: (chapter: string, member: string, asked: NewOneOnOne) =>
    readDetail(ask(`/api/c/${chapter}/one-on-ones`, 'POST', asked, as(member))),
  update: (chapter: string, member: string, id: string, change: OneOnOneChange) =>
    readDetail(
      ask(`/api/c/${chapter}/one-on-ones/${encodeURIComponent(id)}`, 'PATCH', change, as(member)),
    ),
  addActionItem: (chapter: string, member: string, id: string, asked: NewOneOnOneActionItem) =>
    readDetail(
      ask(
        `/api/c/${chapter}/one-on-ones/${encodeURIComponent(id)}/action-items`,
        'POST',
        asked,
        as(member),
      ),
    ),
  removeActionItem: (chapter: string, member: string, id: string, itemId: string) =>
    readDetail(
      ask(
        `/api/c/${chapter}/one-on-ones/${encodeURIComponent(id)}/action-items/${encodeURIComponent(itemId)}`,
        'DELETE',
        undefined,
        as(member),
      ),
    ),
  turnIntoTask: (
    chapter: string,
    member: string,
    id: string,
    itemId: string,
    asked: ActionItemToTask,
  ) =>
    readDetail(
      ask(
        `/api/c/${chapter}/one-on-ones/${encodeURIComponent(id)}/action-items/${encodeURIComponent(itemId)}/task`,
        'POST',
        asked,
        as(member),
      ),
    ),
  refused: async (error: unknown) => {
    const said: unknown = await conflictOf(error)
      ?.json()
      .catch(() => undefined);
    return oneOnOneRefusedSchema.safeParse(said).data?.refused;
  },
};
