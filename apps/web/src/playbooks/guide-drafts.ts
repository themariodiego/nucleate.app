import { guideDraftSchema, type GuideContent } from '@nucleate/shared';
import { storedDraft } from '../use-comment-draft';

type Draft = ReturnType<typeof guideDraftSchema.parse>;
type Field = keyof GuideContent | 'base';
interface Edit {
  key: string;
  field: Field;
  draft: Draft;
}
interface GuideSnapshot {
  draft: Draft;
  edits: Edit[];
  generation: string;
  memoryOnly?: boolean;
}
export const guideScope = (chapter: string, member: string) => `guide:${chapter}:${member}`;
const legacySlot = 'previous';
const editSuffix = /~(title|category|purpose|body|base)~[0-9a-f-]{36}$/;

function keys() {
  try {
    return Object.keys(localStorage);
  } catch {
    return [];
  }
}

export function guideSnapshot(key: string, initial: Draft): GuideSnapshot;
export function guideSnapshot(key: string): GuideSnapshot | undefined;
export function guideSnapshot(key: string, initial?: Draft): GuideSnapshot | undefined {
  const saved = storedDraft(key, guideDraftSchema);
  const edits: Edit[] = [];
  for (const address of keys().sort()) {
    if (!address.startsWith(key + '~')) continue;
    const suffix = editSuffix.exec(address);
    if (suffix?.index !== key.length) continue;
    const draft = storedDraft(address, guideDraftSchema);
    if (draft) edits.push({ key: address, field: suffix[1] as Field, draft });
  }
  const first = saved ?? edits[0]?.draft ?? initial;
  if (!first) return undefined;
  const draft = { ...first, content: { ...first.content } };
  for (const edit of edits) {
    if (edit.field === 'base') draft.base = Math.max(draft.base ?? 0, edit.draft.base ?? 0);
    else draft.content[edit.field] = edit.draft.content[edit.field];
  }
  const generation = [saved?.submissionId ?? '', ...edits.map((edit) => edit.key)].join('|');
  return { draft, edits, generation };
}

/** Each field has its own revisions. Only supersede ones this editor actually saw. Two writes can
 * land at exactly the same time: they use different keys, and neither can remove the other's work.
 * Each revision includes a recovery snapshot in case another tab just published the parent. */
export function changeGuideDraft(key: string, shown: GuideSnapshot, field: Field, next: Draft) {
  const edit = { ...next, submissionId: crypto.randomUUID() };
  if (shown.memoryOnly) return { ...shown, draft: edit };
  const address = key + '~' + field + '~' + edit.submissionId;
  try {
    localStorage.setItem(address, JSON.stringify(edit));
    for (const prior of shown.edits) {
      if (prior.field === field) localStorage.removeItem(prior.key);
    }
    return guideSnapshot(key, edit);
  } catch {
    return { ...shown, draft: edit, memoryOnly: true };
  }
}

export function fieldVersions(snapshot: GuideSnapshot, field: keyof GuideContent) {
  return [
    ...new Set(
      snapshot.edits
        .filter((edit) => edit.field === field)
        .map((edit) => edit.draft.content[field]),
    ),
  ];
}

export function latestGuideDraft(key: string, shown: GuideSnapshot) {
  return shown.memoryOnly ? shown : guideSnapshot(key, shown.draft);
}

export function clearGuideDraft(key: string, shown: GuideSnapshot) {
  if (guideSnapshot(key, shown.draft).generation !== shown.generation) return;
  try {
    localStorage.removeItem(key);
    for (const edit of shown.edits) localStorage.removeItem(edit.key);
  } catch {
    // When storage is unavailable, the in-memory editor is left on cancel or successful publish.
  }
}

/** Earlier editors kept a single creation at the unsuffixed key. */
export function savedCreations(scope: string) {
  const prefix = scope + ':new';
  const roots = new Set(
    keys()
      .filter(
        (key) => key === prefix || key.startsWith(prefix + ':') || key.startsWith(prefix + '~'),
      )
      .map((key) => key.replace(editSuffix, '')),
  );
  return [...roots].flatMap((key) => {
    const saved = guideSnapshot(key);
    return saved
      ? [
          {
            key,
            slot: key === prefix ? legacySlot : key.slice(prefix.length + 1),
            id: saved.draft.id,
            title: saved.draft.content.title,
          },
        ]
      : [];
  });
}

export function editorDraftKey(scope: string, slot: string, entry: string, guideId?: string) {
  const prefix = scope + ':new';
  if (guideId) {
    return (
      savedCreations(scope).find((draft) => draft.id === guideId)?.key ?? scope + ':edit:' + guideId
    );
  }
  if (slot === legacySlot || (!slot && guideSnapshot(prefix))) return prefix;
  return prefix + ':' + (slot || entry);
}
