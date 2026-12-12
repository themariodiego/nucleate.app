import {
  feedbackRefusedSchema,
  leadFeedbackListSchema,
  ownFeedbackListSchema,
  type HandleFeedback,
  type LeadFeedbackList,
  type NewFeedback,
  type OwnFeedbackList,
} from '@nucleate/shared/feedback';
import { ask, conflictOf } from '../api';
import type { MemberAnswer } from '../tab-member';

const as = (member: string) => ({ 'X-Expected-Member': member });

async function readOwn(answer: Promise<Response>): Promise<MemberAnswer<OwnFeedbackList>> {
  const data = ownFeedbackListSchema.parse(await (await answer).json());
  return { memberId: data.memberId, data };
}

async function readLead(answer: Promise<Response>): Promise<MemberAnswer<LeadFeedbackList>> {
  const data = leadFeedbackListSchema.parse(await (await answer).json());
  return { memberId: data.memberId, data };
}

/** The routes of Feedback (stories 10.1 and 10.2), bound to the tab's verified member. */
export const feedbackApi = {
  read: (chapter: string, member: string) =>
    readOwn(ask(`/api/c/${chapter}/feedback`, 'GET', undefined, as(member))),
  send: (chapter: string, member: string, item: NewFeedback) =>
    readOwn(ask(`/api/c/${chapter}/feedback`, 'POST', item, as(member))),
  readInbox: (chapter: string, member: string) =>
    readLead(ask(`/api/c/${chapter}/feedback/inbox`, 'GET', undefined, as(member))),
  update: (chapter: string, member: string, id: string, change: HandleFeedback) =>
    readLead(
      ask(`/api/c/${chapter}/feedback/${encodeURIComponent(id)}`, 'PATCH', change, as(member)),
    ),
  pass: (chapter: string, member: string, id: string) =>
    readLead(
      ask(`/api/c/${chapter}/feedback/${encodeURIComponent(id)}/pass`, 'POST', {}, as(member)),
    ),
  refused: async (error: unknown) => {
    const said: unknown = await conflictOf(error)
      ?.json()
      .catch(() => undefined);
    return feedbackRefusedSchema.safeParse(said).data?.refused;
  },
};
