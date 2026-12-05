import { commentDraftSchema, type CommentDraft } from '@nucleate/shared';
import { createContext, useContext, useState, useSyncExternalStore } from 'react';

/**
 * A comment being written, new or an edit of one's own, survives a reload and a visit elsewhere
 * (`docs/ENGINEERING.md`, section 5): it is kept in this browser under its key, for this member
 * and this task (and this comment, for an edit), and goes when it is sent or let go of. Nothing
 * kept is nothing being written. A browser that keeps nothing still holds a draft until the page
 * is left.
 */
export function useKeptDraft(key: string, retained?: DraftCell<CommentDraft>) {
  return useStoredDraft(
    key,
    commentDraftSchema,
    (draft) => draft.text === '',
    'localStorage',
    undefined,
    retained,
  );
}
function draftCell<T>(initial: T | undefined) {
  let draft = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => draft,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    write(next: T | undefined) {
      draft = next;
      for (const listener of listeners) listener();
    },
  };
}

type DraftCell<T> = ReturnType<typeof draftCell<T>>;
interface CommentEditor {
  draft: DraftCell<CommentDraft>;
  saving: DraftCell<boolean>;
}
export type CommentDraftMemory = Map<string, CommentEditor>;
export const TaskCommentMemory = createContext<CommentDraftMemory | undefined>(undefined);

/** The task owns the field and its pending request even while fresh activity replaces the row. */
export function useTaskCommentDraft(key: string) {
  const memory = useContext(TaskCommentMemory);
  const [editor] = useState(() => {
    const existing = memory?.get(key);
    if (existing) return existing;
    const created = {
      draft: draftCell(storedDraft(key, commentDraftSchema)),
      saving: draftCell(false),
    };
    memory?.set(key, created);
    return created;
  });
  const [draft, setDraft, , clearRevision] = useKeptDraft(key, editor.draft);
  const busy = useSyncExternalStore(editor.saving.subscribe, editor.saving.read) === true;
  return {
    draft,
    setDraft,
    clearRevision,
    busy,
    hasDraft: () => editor.draft.read() !== undefined,
    begin() {
      if (editor.saving.read()) return false;
      editor.saving.write(true);
      return true;
    },
    finish: () => {
      editor.saving.write(false);
    },
  };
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
  fallback?: 'localStorage',
  retained?: DraftCell<T>,
) {
  const stores = fallback ? [storage, fallback] : [storage];
  const [cell] = useState(
    () =>
      retained ??
      draftCell(
        storedDraft(key, schema, storage) ?? (fallback && storedDraft(key, schema, fallback)),
      ),
  );
  const draft = useSyncExternalStore(cell.subscribe, cell.read, cell.read);
  const change = (next: T | undefined) => {
    const previous = cell.read();
    cell.write(next);
    for (const store of stores) {
      try {
        if (next === undefined || empty?.(next)) {
          // An independent tab may have started another draft since this one was opened.
          if (
            store !== fallback ||
            storedDraft(key, schema, store)?.submissionId === previous?.submissionId
          )
            globalThis[store].removeItem(key);
        } else globalThis[store].setItem(key, JSON.stringify(next));
      } catch {
        // An unavailable storage leaves the in-memory draft intact.
      }
    }
  };
  // A response may arrive after the writer started another comment, here or in another tab.
  const clearSubmitted = (id: string) => {
    if (cell.read()?.submissionId !== id) return false;
    cell.write(undefined);
    for (const store of stores) {
      try {
        if (storedDraft(key, schema, store)?.submissionId === id) globalThis[store].removeItem(key);
      } catch {
        // The in-memory draft was cleared even if the browser cannot read its storage.
      }
    }
    return true;
  };
  const clearRevision = (sent: T) => {
    if (cell.read() !== sent) return false;
    cell.write(undefined);
    for (const store of stores) {
      try {
        if (JSON.stringify(storedDraft(key, schema, store)) === JSON.stringify(sent))
          globalThis[store].removeItem(key);
      } catch {
        // A memory-only edit was cleared above.
      }
    }
    return true;
  };
  return [draft, change, clearSubmitted, clearRevision] as const;
}
