import {
  feedbackRefusedSchema,
  ownFeedbackListSchema,
  type NewFeedback,
  type OwnFeedbackList,
} from '@nucleate/shared/feedback';
import { ask, conflictOf } from '../api';
import type { MemberAnswer } from '../tab-member';

const as = (member: string) => ({ 'X-Expected-Member': member });

async function readAnswer(answer: Promise<Response>): Promise<MemberAnswer<OwnFeedbackList>> {
  const data = ownFeedbackListSchema.parse(await (await answer).json());
  return { memberId: data.memberId, data };
}

/** The routes of Feedback (story 10.1), bound to the tab's verified member. */
export const feedbackApi = {
  read: (chapter: string, member: string) =>
    readAnswer(ask(`/api/c/${chapter}/feedback`, 'GET', undefined, as(member))),
  send: (chapter: string, member: string, item: NewFeedback) =>
    readAnswer(ask(`/api/c/${chapter}/feedback`, 'POST', item, as(member))),
  refused: async (error: unknown) => {
    const said: unknown = await conflictOf(error)
      ?.json()
      .catch(() => undefined);
    return feedbackRefusedSchema.safeParse(said).data?.refused;
  },
};
