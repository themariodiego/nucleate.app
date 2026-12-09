import { perkRefusedSchema, perksSchema, type NewPerk } from '@nucleate/shared/perks';
import { ask, conflictOf } from '../api';

const as = (member: string) => ({ 'X-Expected-Member': member });
const read = async (answer: Promise<Response>) => perksSchema.parse(await (await answer).json());

/** The routes of Perks (story 8.5), each bound to the member the tab was opened as. */
export const perksApi = {
  /** The Perks page as the member is told it. */
  read: (chapter: string, member: string) =>
    read(ask(`/api/c/${chapter}/perks`, 'GET', undefined, as(member))),
  /** A lead's new perk, under the id their page made: the page after it. */
  list: (chapter: string, member: string, perk: NewPerk) =>
    read(ask(`/api/c/${chapter}/perks`, 'POST', perk, as(member))),
  /** The member's own request for a perk: the page after it. */
  ask: (chapter: string, member: string, perk: string) =>
    read(ask(`/api/c/${chapter}/perks/${encodeURIComponent(perk)}/request`, 'PUT', {}, as(member))),
  /** A lead's confirmation of a member's request: the page after it. */
  confirm: (chapter: string, member: string, request: string) =>
    read(
      ask(
        `/api/c/${chapter}/perk-requests/${encodeURIComponent(request)}/confirm`,
        'POST',
        {},
        as(member),
      ),
    ),
  /** Why a perk was not listed or asked for, where the server said why (409). */
  refused: async (error: unknown) => {
    const said: unknown = await conflictOf(error)
      ?.json()
      .catch(() => undefined);
    return perkRefusedSchema.safeParse(said).data?.refused;
  },
};
