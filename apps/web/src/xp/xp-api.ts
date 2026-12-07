import {
  xpCorrectionRefusedSchema,
  xpCorrectionSchema,
  xpHistorySchema,
  type XpCorrection,
} from '@nucleate/shared/xp-history';
import { ask, conflictOf } from '../api';

const as = (member: string) => ({ 'X-Expected-Member': member });
const person = (chapter: string, id: string) =>
  `/api/c/${chapter}/people/${encodeURIComponent(id)}`;

/** The routes of a member's XP (story 8.1), each bound to the member the tab was opened as. */
export const xpApi = {
  /** The member's own history: its newest entries, or those before `before`. */
  history: async (chapter: string, member: string, before?: string) => {
    const from = before ? `?before=${encodeURIComponent(before)}` : '';
    const answer = await ask(`/api/c/${chapter}/xp${from}`, 'GET', undefined, as(member));
    return xpHistorySchema.parse(await answer.json());
  },
  /** A lead's correction, under the id its page made: what the ledger holds under it. */
  correct: async (chapter: string, member: string, id: string, made: string, said: XpCorrection) =>
    xpCorrectionSchema.parse(
      await (
        await ask(`${person(chapter, id)}/xp-corrections/${made}`, 'PUT', said, as(member))
      ).json(),
    ),
  /** Why a correction was refused, where the server said why (409): nothing for any other words. */
  refused: async (error: unknown) => {
    const said: unknown = await conflictOf(error)
      ?.json()
      .catch(() => undefined);
    return xpCorrectionRefusedSchema.safeParse(said).data?.refused;
  },
};
