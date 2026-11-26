import { boardFilterSchema, noFilter, type BoardFilter } from '@nucleate/shared';
import { useState } from 'react';

/**
 * Where a member's filter of the board is kept: in this browser, for this member in this chapter
 * (story 3.2). A filter is how one person looks at the board from one device, not something the
 * chapter keeps of them: it goes to no server, and another member on the same device has their own.
 * A browser that keeps nothing, or holds something that is no filter, starts with none.
 */
const keyOf = (chapter: string, member: string) => `board-filter:${chapter}:${member}`;

function kept(key: string): BoardFilter {
  try {
    const read = boardFilterSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null'));
    return read.success ? read.data : noFilter;
  } catch {
    return noFilter;
  }
}

/** The member's filter of this chapter's board, as it was left, and a way to change it that keeps it. */
export function useKeptFilter(chapter: string, member: string) {
  const key = keyOf(chapter, member);
  const [filter, setFilter] = useState(() => kept(key));
  const change = (changed: Partial<BoardFilter>) => {
    const next = { ...filter, ...changed };
    setFilter(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // A browser that keeps nothing still filters until the page is left.
    }
  };
  return [filter, change] as const;
}
