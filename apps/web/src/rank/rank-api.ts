import { rankSchema } from '@nucleate/shared/rank';
import { ask } from '../api';

const as = (member: string) => ({ 'X-Expected-Member': member });

/** The routes of Rank (story 8.2), each bound to the member the tab was opened as. */
export const rankApi = {
  /** Rank as the member is told it: this week's board and last week's. */
  read: async (chapter: string, member: string) =>
    rankSchema.parse(
      await (await ask(`/api/c/${chapter}/rank`, 'GET', undefined, as(member))).json(),
    ),
  /** The member's own choice, on Rank or off it: Rank as they are told it after it. */
  choose: async (chapter: string, member: string, takingPart: boolean) =>
    rankSchema.parse(
      await (await ask(`/api/c/${chapter}/rank/choice`, 'PUT', { takingPart }, as(member))).json(),
    ),
};
