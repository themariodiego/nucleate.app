import { chapterHealthSchema, type ChapterHealth } from '@nucleate/shared/health';
import { ask } from '../api';

const as = (member: string) => ({ 'X-Expected-Member': member });

function filenameFrom(header: string | null) {
  const match = /filename="([^"]+)"/.exec(header ?? '');
  return match?.[1] ?? 'chapter-health.csv';
}

/** Chapter health API client (story 10.3), bound to the opening member. */
export const healthApi = {
  read: async (
    chapter: string,
    member: string,
  ): Promise<{ memberId: string; data: ChapterHealth }> => {
    const response = await ask(`/api/c/${chapter}/health`, 'GET', undefined, as(member));
    const data = chapterHealthSchema.parse(await response.json());
    return { memberId: data.memberId, data };
  },
  exportCsv: async (chapter: string, member: string) => {
    const response = await ask(`/api/c/${chapter}/health/export`, 'GET', undefined, as(member));
    return {
      blob: await response.blob(),
      filename: filenameFrom(response.headers.get('Content-Disposition')),
    };
  },
};
