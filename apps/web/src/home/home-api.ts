import { homeSnapshotSchema, type HomeSnapshot } from '@nucleate/shared/home';
import { ask } from '../api';

/** Reads the signed-in member's Home at-a-glance snapshot, bound to `X-Expected-Member`. */
export const homeApi = {
  read: async (chapter: string, member: string): Promise<HomeSnapshot> => {
    const answer = await ask(`/api/c/${chapter}/home`, 'GET', undefined, {
      'X-Expected-Member': member,
    });
    return homeSnapshotSchema.parse(await answer.json());
  },
};
