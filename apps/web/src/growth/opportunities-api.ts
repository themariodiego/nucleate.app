import {
  opportunitiesSchema,
  opportunityRefusedSchema,
  type NewOpportunity,
  type Opportunities,
} from '@nucleate/shared/opportunities';
import { ask, conflictOf } from '../api';
import type { MemberAnswer } from '../tab-member';

const as = (member: string) => ({ 'X-Expected-Member': member });

async function readAnswer(answer: Promise<Response>): Promise<MemberAnswer<Opportunities>> {
  const data = opportunitiesSchema.parse(await (await answer).json());
  return { memberId: data.memberId, data };
}

/** The routes of Opportunities (story 9.4), bound to the tab's verified member. */
export const opportunitiesApi = {
  read: (chapter: string, member: string) =>
    readAnswer(ask(`/api/c/${chapter}/opportunities`, 'GET', undefined, as(member))),
  post: (chapter: string, member: string, opportunity: NewOpportunity) =>
    readAnswer(ask(`/api/c/${chapter}/opportunities`, 'POST', opportunity, as(member))),
  setSaved: (chapter: string, member: string, id: string, saved: boolean) =>
    readAnswer(
      ask(
        `/api/c/${chapter}/opportunities/${encodeURIComponent(id)}/save`,
        'PUT',
        { saved },
        as(member),
      ),
    ),
  refused: async (error: unknown) => {
    const said: unknown = await conflictOf(error)
      ?.json()
      .catch(() => undefined);
    return opportunityRefusedSchema.safeParse(said).data?.refused;
  },
};
