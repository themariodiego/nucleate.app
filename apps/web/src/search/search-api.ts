import { searchResultsSchema, type SearchResults } from '@nucleate/shared/search';
import { ask } from '../api';

/** Client for chapter-scoped search (`GET /api/c/:chapter/search?q=...`). */
export const searchApi = {
  async search(
    chapter: string,
    query: string,
    expectedMember: string,
    signal?: AbortSignal,
  ): Promise<{ memberId: string; data: SearchResults }> {
    const params = query ? `?q=${encodeURIComponent(query)}` : '';
    const response = await ask(
      `/api/c/${chapter}/search${params}`,
      'GET',
      undefined,
      { 'X-Expected-Member': expectedMember },
      signal,
    );
    const data = searchResultsSchema.parse(await response.json());
    return { memberId: data.memberId, data };
  },
};
