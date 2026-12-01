import { commentDraftSchema } from '@nucleate/shared';
import { useRef, useState } from 'react';

/**
 * A comment being written, new or an edit of one's own, survives a reload and a visit elsewhere
 * (`docs/ENGINEERING.md`, section 5): it is kept in this browser under its key, for this member
 * and this task (and this comment, for an edit), and goes when it is sent or let go of. Nothing
 * kept is nothing being written. A browser that keeps nothing still holds a draft until the page
 * is left.
 */
export function useKeptDraft(key: string) {
  return useStoredDraft(key, commentDraftSchema, (draft) => draft.text === '');
}
interface DraftSchema<T> {
  safeParse: (input: unknown) => { success: true; data: T } | { success: false };
}

export function storedDraft<T>(
  key: string,
  schema: DraftSchema<T>,
  storage: 'localStorage' | 'sessionStorage' = 'localStorage',
) {
  try {
    const parsed = schema.safeParse(JSON.parse(globalThis[storage].getItem(key) ?? 'null'));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** Callers remount the writer on a scope change. Only clear the exact generation sent. */
export function useStoredDraft<T extends { submissionId?: string | undefined }>(
  key: string,
  schema: DraftSchema<T>,
  empty?: (draft: T) => boolean,
  storage: 'localStorage' | 'sessionStorage' = 'localStorage',
) {
  const read = () => storedDraft(key, schema, storage);
  const [draft, setDraft] = useState<T | undefined>(read);
  const current = useRef(draft);
  const change = (next: T | undefined) => {
    current.current = next;
    setDraft(next);
    try {
      if (next === undefined || empty?.(next)) globalThis[storage].removeItem(key);
      else globalThis[storage].setItem(key, JSON.stringify(next));
    } catch {
      // Kept until the page is left, and no longer.
    }
  };
  // A response may arrive after the writer started another comment, here or in another tab.
  const clearSubmitted = (id: string) => {
    if (current.current?.submissionId !== id) return false;
    current.current = undefined;
    setDraft(undefined);
    try {
      if (read()?.submissionId === id) globalThis[storage].removeItem(key);
    } catch {
      // The in-memory draft was cleared even if the browser cannot read its storage.
    }
    return true;
  };
  return [draft, change, clearSubmitted] as const;
}
