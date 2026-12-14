import {
  slackConfigResponseSchema,
  slackRefusedSchema,
  slackTestResponseSchema,
  type SlackConfigChange,
  type SlackConfigResponse,
  type SlackRefused,
  type SlackTestResponse,
} from '@nucleate/shared/slack';
import { ask, conflictOf } from '../api';
import type { MemberAnswer } from '../tab-member';

const path = (chapter: string) => `/api/c/${chapter}/slack`;

/** Reads the chapter's Slack configuration and recent posts with expected-member verification. */
export async function fetchSlackConfig(
  chapter: string,
  member: string,
): Promise<MemberAnswer<SlackConfigResponse>> {
  const response = await ask(path(chapter), 'GET', undefined, { 'X-Expected-Member': member });
  const data = slackConfigResponseSchema.parse(await response.json());
  return { memberId: data.memberId, data };
}

/** Saves a chapter's Slack webhook address and/or update toggles. */
export async function saveSlackConfigApi(
  chapter: string,
  member: string,
  change: Omit<SlackConfigChange, 'expectedMember'>,
): Promise<MemberAnswer<SlackConfigResponse>> {
  const response = await ask(path(chapter), 'PUT', { ...change, expectedMember: member });
  const data = slackConfigResponseSchema.parse(await response.json());
  return { memberId: data.memberId, data };
}

/** Sends a test Slack message for the chapter, returning either the recorded post or a 409 refusal. */
export async function sendSlackTestApi(
  chapter: string,
  member: string,
): Promise<MemberAnswer<SlackTestResponse> | SlackRefused> {
  try {
    const response = await ask(`${path(chapter)}/test`, 'POST', { expectedMember: member });
    const data = slackTestResponseSchema.parse(await response.json());
    return { memberId: data.memberId, data };
  } catch (error) {
    const conflict = conflictOf(error);
    if (conflict) return slackRefusedSchema.parse(await conflict.json());
    throw error;
  }
}
