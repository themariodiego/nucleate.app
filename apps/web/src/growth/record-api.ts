import {
  ownRecordSchema,
  recordRefusedSchema,
  sharedRecordSchema,
  type RecordEntryChange,
} from '@nucleate/shared/record';
import { ask, conflictOf } from '../api';

const as = (member: string) => ({ 'X-Expected-Member': member });
const readOwn = async (answer: Promise<Response>) =>
  ownRecordSchema.parse(await (await answer).json());

/** Reads the filename from a Content-Disposition header, falling back to `record.pdf`. */
function filenameFrom(header: string | null) {
  const match = /filename="([^"]+)"/.exec(header ?? '');
  return match?.[1] ?? 'record.pdf';
}

/** The routes of Growth's contribution record (story 9.1), each bound to the opening member. */
export const recordApi = {
  read: (chapter: string, member: string) =>
    readOwn(ask(`/api/c/${chapter}/record`, 'GET', undefined, as(member))),
  editEntry: (chapter: string, member: string, change: RecordEntryChange) =>
    readOwn(ask(`/api/c/${chapter}/record/entry`, 'PUT', change, as(member))),
  setShare: (chapter: string, member: string, leadId: string, shared: boolean) =>
    readOwn(
      ask(
        `/api/c/${chapter}/record/shares/${encodeURIComponent(leadId)}`,
        'PUT',
        { shared },
        as(member),
      ),
    ),
  pdf: async (chapter: string, member: string) => {
    const response = await ask(`/api/c/${chapter}/record/pdf`, 'GET', undefined, as(member));
    return {
      blob: await response.blob(),
      filename: filenameFrom(response.headers.get('Content-Disposition')),
    };
  },
  readShared: async (chapter: string, member: string, targetId: string) => {
    const response = await ask(
      `/api/c/${chapter}/record/members/${encodeURIComponent(targetId)}`,
      'GET',
      undefined,
      as(member),
    );
    return sharedRecordSchema.parse(await response.json());
  },
  refused: async (error: unknown) => {
    const said: unknown = await conflictOf(error)
      ?.json()
      .catch(() => undefined);
    return recordRefusedSchema.safeParse(said).data?.refused;
  },
};
