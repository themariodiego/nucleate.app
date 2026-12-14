import {
  chapterExportFilename,
  deleteAccountRefusedSchema,
  deleteAccountResultSchema,
  memberExportFilename,
  type DeleteAccountRefused,
  type DeleteAccountResult,
} from '@nucleate/shared/privacy-data';
import { ask, conflictOf } from '../api';

const as = (member: string) => ({ 'X-Expected-Member': member });

function filenameFrom(header: string | null, fallback: string) {
  const match = /filename="([^"]+)"/.exec(header ?? '');
  return match?.[1] ?? fallback;
}

/** Triggers a browser download for a Blob without leaving lingering object URLs. */
export function saveDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

/** Privacy data export and self-delete API client (story 12.4), bound to the opening member. */
export const privacyApi = {
  exportMyData: async (chapter: string, member: string) => {
    const response = await ask(`/api/c/${chapter}/me/export`, 'GET', undefined, as(member));
    return {
      blob: await response.blob(),
      filename: filenameFrom(
        response.headers.get('Content-Disposition'),
        memberExportFilename(chapter),
      ),
    };
  },

  deleteMyAccount: async (
    chapter: string,
    member: string,
  ): Promise<DeleteAccountResult | DeleteAccountRefused> => {
    try {
      const response = await ask(`/api/c/${chapter}/me`, 'DELETE', undefined, as(member));
      return deleteAccountResultSchema.parse(await response.json());
    } catch (error) {
      const conflict = conflictOf(error);
      if (conflict) return deleteAccountRefusedSchema.parse(await conflict.json());
      throw error;
    }
  },

  exportChapterContent: async (chapter: string, member: string) => {
    const response = await ask(`/api/c/${chapter}/export`, 'GET', undefined, as(member));
    return {
      blob: await response.blob(),
      filename: filenameFrom(
        response.headers.get('Content-Disposition'),
        chapterExportFilename(chapter),
      ),
    };
  },
};
