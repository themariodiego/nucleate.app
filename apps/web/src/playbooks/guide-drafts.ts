import { guideDraftSchema } from '@nucleate/shared';
import { storedDraft } from '../use-comment-draft';

export const guideScope = (chapter: string, member: string) => `guide:${chapter}:${member}`;
const legacySlot = 'previous';

/** Each creation has a durable browser slot. Earlier editors kept one at the unsuffixed key. */
export function savedCreations(scope: string) {
  const prefix = scope + ':new';
  const saved: { key: string; slot: string; id: string; title: string }[] = [];
  try {
    for (const key of Object.keys(localStorage)) {
      if (key !== prefix && !key.startsWith(prefix + ':')) continue;
      const draft = storedDraft(key, guideDraftSchema);
      if (draft)
        saved.push({
          key,
          slot: key === prefix ? legacySlot : key.slice(prefix.length + 1),
          id: draft.id,
          title: draft.content.title,
        });
    }
  } catch {
    // When storage is unavailable, the open editor still holds its own words.
  }
  return saved;
}

export function editorDraftKey(scope: string, slot: string, entry: string, guideId?: string) {
  const prefix = scope + ':new';
  if (guideId) {
    // A creation may already be on the server when its first acknowledgement was lost.
    return (
      savedCreations(scope).find((draft) => draft.id === guideId)?.key ?? scope + ':edit:' + guideId
    );
  }
  if (slot === legacySlot || (!slot && storedDraft(prefix, guideDraftSchema))) return prefix;
  return prefix + ':' + (slot || entry);
}
