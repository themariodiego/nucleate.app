import { inviteRefusedSchema, type InviteRefused } from '@nucleate/shared';
import {
  confirmMembersImportResultSchema,
  importContextSchema,
  importEventsRefusedSchema,
  importPastEventsResultSchema,
  previewMembersImportResultSchema,
  type ConfirmMembersImport,
  type ImportEventsRefused,
  type ImportPastEvents,
  type PreviewMembersImport,
} from '@nucleate/shared/imports';
import { ask, conflictOf } from '../api';

const base = (chapter: string) => `/api/c/${encodeURIComponent(chapter)}/imports`;
const expected = (memberId: string) => ({ 'X-Expected-Member': memberId });

/** Authenticated API calls for chapter data imports (story 11.5; N4). */
export const importsApi = {
  async read(chapter: string, expectedMember: string) {
    const answer = await ask(base(chapter), 'GET', undefined, expected(expectedMember));
    const data = importContextSchema.parse(await answer.json());
    return { memberId: data.memberId, data };
  },

  async previewMembers(chapter: string, expectedMember: string, body: PreviewMembersImport) {
    const answer = await ask(
      `${base(chapter)}/members/preview`,
      'POST',
      body,
      expected(expectedMember),
    );
    return previewMembersImportResultSchema.parse(await answer.json());
  },

  async confirmMembers(chapter: string, expectedMember: string, body: ConfirmMembersImport) {
    const answer = await ask(`${base(chapter)}/members`, 'POST', body, expected(expectedMember));
    return confirmMembersImportResultSchema.parse(await answer.json());
  },

  async importEvents(chapter: string, expectedMember: string, body: ImportPastEvents) {
    const answer = await ask(`${base(chapter)}/events`, 'POST', body, expected(expectedMember));
    return importPastEventsResultSchema.parse(await answer.json());
  },

  async refusedMembers(error: unknown): Promise<InviteRefused['refused'] | undefined> {
    const said = conflictOf(error);
    if (!said) return undefined;
    const parsed = inviteRefusedSchema.safeParse(await said.json().catch(() => undefined));
    return parsed.success ? parsed.data.refused : undefined;
  },

  async refusedEvents(error: unknown): Promise<ImportEventsRefused['refused'] | undefined> {
    const said = conflictOf(error);
    if (!said) return undefined;
    const parsed = importEventsRefusedSchema.safeParse(await said.json().catch(() => undefined));
    return parsed.success ? parsed.data.refused : undefined;
  },
};
