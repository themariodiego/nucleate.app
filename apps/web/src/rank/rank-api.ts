import { rankSchema, seasonRefusedSchema, type NewSeason } from '@nucleate/shared/rank';
import { ask, conflictOf } from '../api';

const as = (member: string) => ({ 'X-Expected-Member': member });
const read = async (answer: Promise<Response>) => rankSchema.parse(await (await answer).json());

/** The routes of Rank (story 8.2) and its seasons (story 8.4), each bound to the member the tab was opened as. */
export const rankApi = {
  /** Rank as the member is told it: this week's board, last week's and each season's. */
  read: (chapter: string, member: string) =>
    read(ask(`/api/c/${chapter}/rank`, 'GET', undefined, as(member))),
  /** The member's own choice, on Rank or off it: Rank as they are told it after it. */
  choose: (chapter: string, member: string, takingPart: boolean) =>
    read(ask(`/api/c/${chapter}/rank/choice`, 'PUT', { takingPart }, as(member))),
  /** A lead's start of a season, under the id their page made: Rank after it. */
  start: (chapter: string, member: string, season: NewSeason) =>
    read(ask(`/api/c/${chapter}/rank/seasons`, 'POST', season, as(member))),
  /** A lead's end of a season, before its last day: Rank after it. */
  end: (chapter: string, member: string, id: string) =>
    read(
      ask(`/api/c/${chapter}/rank/seasons/${encodeURIComponent(id)}/end`, 'POST', {}, as(member)),
    ),
  /** Why a season was not started, where the server said why (409): nothing for any other words. */
  refused: async (error: unknown) => {
    const said: unknown = await conflictOf(error)
      ?.json()
      .catch(() => undefined);
    return seasonRefusedSchema.safeParse(said).data?.refused;
  },
};
