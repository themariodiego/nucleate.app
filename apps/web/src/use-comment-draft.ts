import { commentDraftSchema, type CommentDraft as Draft } from '@nucleate/shared';
import { useState } from 'react';

/**
 * A comment being written, new or an edit of one's own, survives a reload and a visit elsewhere
 * (`docs/ENGINEERING.md`, section 5): it is kept in this browser under its key, for this member
 * and this task (and this comment, for an edit), and goes when it is sent or let go of. Nothing
 * kept is nothing being written. A browser that keeps nothing still holds a draft until the page
 * is left.
 */
export function useKeptDraft(key: string) {
  const [draft, setDraft] = useState<Draft | undefined>(() => {
    try {
      const read = commentDraftSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null'));
      return read.success ? read.data : undefined;
    } catch {
      return undefined;
    }
  });
  const change = (next: Draft | undefined) => {
    setDraft(next);
    try {
      if (next === undefined || next.text === '') localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Kept until the page is left, and no longer.
    }
  };
  return [draft, change] as const;
}
