export const DRAFT_STORAGE_KEY = 'nucleate:update-drafts';

/** Clears any saved refresh drafts immediately. */
export function clearSavedDrafts(): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Storage may be unavailable.
  }
}

/** Maximum lifetime (5 minutes) for a refresh draft snapshot so stale drafts never linger. */
const DRAFT_TTL_MS = 5 * 60 * 1000;

/** Maximum time (10 seconds) to observe lazy-loaded form fields mounting after a reload. */
const RESTORE_OBSERVER_MS = 10_000;

const nonTextInputTypes = new Set([
  'password',
  'hidden',
  'file',
  'checkbox',
  'radio',
  'submit',
  'button',
  'reset',
  'image',
  'color',
  'range',
]);

export interface SavedField {
  key: string;
  tag: 'textarea' | 'input';
  value: string;
}

export interface DraftSnapshot {
  chapter: string;
  memberId: string;
  pathname: string;
  savedAt: number;
  fields: SavedField[];
}

type EditableField = HTMLInputElement | HTMLTextAreaElement;

function isPreservableField(el: Element): el is EditableField {
  const tag = el.tagName.toLowerCase();
  if (tag !== 'textarea' && tag !== 'input') return false;
  const field = el as EditableField;
  if (field.disabled || field.readOnly || field.hasAttribute('data-no-draft-preserve')) {
    return false;
  }
  if (tag === 'input') {
    const type = ((field as HTMLInputElement).type || 'text').toLowerCase();
    if (nonTextInputTypes.has(type)) return false;
  }
  return true;
}

function labelTextOf(el: EditableField, root: Document | ParentNode): string {
  const aria = el.getAttribute('aria-label')?.trim();
  if (aria) return aria;
  const id = el.id.trim();
  if (id && 'querySelector' in root) {
    const label = root.querySelector(`label[for="${id.replace(/"/g, '\\"')}"]`);
    const text = label?.textContent.trim();
    if (text) return text;
  }
  const wrapping = typeof el.closest === 'function' ? el.closest('label') : null;
  if (wrapping) {
    const text = wrapping.textContent.trim();
    if (text) return text;
  }
  return '';
}

function fieldKeyOf(el: EditableField, index: number, root: Document | ParentNode): string {
  const tag = el.tagName.toLowerCase();
  const name = el.name.trim();
  if (name) return `${tag}:name:${name}`;
  const label = labelTextOf(el, root);
  if (label) return `${tag}:label:${label}`;
  const placeholder = el.placeholder.trim();
  if (placeholder) return `${tag}:placeholder:${placeholder}`;
  return `${tag}:index:${index}`;
}

function collectEditableFields(root: Document | ParentNode): EditableField[] {
  const scope = ('querySelector' in root ? root.querySelector('main') : null) ?? root;
  if (!('querySelectorAll' in scope)) return [];
  const all = Array.from(scope.querySelectorAll('textarea, input'));
  return all.filter(isPreservableField);
}

/**
 * Captures unsaved text fields on the active chapter page into `sessionStorage`, strictly scoped
 * to `(chapter, memberId, pathname)`, right before refreshing into a new app version (story 12.3).
 */
export function captureDrafts(
  chapter: string,
  memberId: string,
  pathname: string,
  root: Document | ParentNode = document,
  now = Date.now(),
): number {
  if (!chapter || !memberId || !pathname) return 0;
  const fields: SavedField[] = [];
  const editable = collectEditableFields(root);
  editable.forEach((el, index) => {
    if (el.value.length === 0) return;
    fields.push({
      key: fieldKeyOf(el, index, root),
      tag: el.tagName.toLowerCase() === 'textarea' ? 'textarea' : 'input',
      value: el.value,
    });
  });
  if (fields.length === 0) {
    clearSavedDrafts();
    return 0;
  }
  const snapshot: DraftSnapshot = {
    chapter,
    memberId,
    pathname,
    savedAt: now,
    fields,
  };
  try {
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    return 0;
  }
  return fields.length;
}

function setReactCompatibleValue(el: EditableField, value: string): void {
  const proto =
    el.tagName.toLowerCase() === 'textarea'
      ? typeof HTMLTextAreaElement !== 'undefined'
        ? HTMLTextAreaElement.prototype
        : undefined
      : typeof HTMLInputElement !== 'undefined'
        ? HTMLInputElement.prototype
        : undefined;
  const desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : undefined;
  if (desc && typeof desc.set === 'function') desc.set.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function readAndConsumeSnapshot(
  chapter: string,
  memberId: string,
  pathname: string,
  now: number,
): SavedField[] | null {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: Partial<DraftSnapshot>;
  try {
    parsed = JSON.parse(raw) as Partial<DraftSnapshot>;
  } catch {
    clearSavedDrafts();
    return null;
  }

  // Strictly scoped to this chapter, member, and pathname. A different user or chapter clears
  // storage immediately so drafts can never cross accounts.
  const expired =
    typeof parsed.savedAt !== 'number' ||
    now - parsed.savedAt > DRAFT_TTL_MS ||
    now < parsed.savedAt - 60_000;
  if (
    expired ||
    parsed.chapter !== chapter ||
    parsed.memberId !== memberId ||
    !Array.isArray(parsed.fields)
  ) {
    clearSavedDrafts();
    return null;
  }
  if (parsed.pathname !== pathname) {
    clearSavedDrafts();
    return null;
  }

  // Always clear from sessionStorage immediately on read so nothing persists after restore.
  clearSavedDrafts();
  const rawFields: unknown[] = parsed.fields;
  const valid = rawFields.filter((item): item is SavedField => {
    if (!item || typeof item !== 'object') return false;
    const candidate = item as Record<string, unknown>;
    return (
      typeof candidate.key === 'string' &&
      (candidate.tag === 'textarea' || candidate.tag === 'input') &&
      typeof candidate.value === 'string'
    );
  });
  return valid.length > 0 ? valid : null;
}

/**
 * Restores drafts captured before an update refresh for `(chapter, memberId, pathname)`,
 * immediately clearing `sessionStorage` and watching briefly for lazy-loaded forms to mount.
 * Returns a cleanup function that cancels any pending observer.
 */
export function restoreDraftsFor(
  chapter: string,
  memberId: string,
  pathname: string,
  root: Document | ParentNode = document,
  now = Date.now(),
): () => void {
  const fields = readAndConsumeSnapshot(chapter, memberId, pathname, now);
  if (!fields) return () => undefined;

  const pending = new Map(fields.map((field) => [field.key, field]));

  const apply = () => {
    const editable = collectEditableFields(root);
    editable.forEach((el, index) => {
      const key = fieldKeyOf(el, index, root);
      const saved = pending.get(key);
      if (!saved) return;
      if (el.value !== saved.value) {
        setReactCompatibleValue(el, saved.value);
      }
      pending.delete(key);
    });
  };

  apply();
  if (pending.size === 0 || typeof MutationObserver === 'undefined') {
    return () => undefined;
  }

  const target: Node | null =
    'body' in root ? root.body : typeof Node !== 'undefined' && root instanceof Node ? root : null;
  if (!target) return () => undefined;

  const observer = new MutationObserver(() => {
    apply();
    if (pending.size === 0) stop();
  });
  const timer = setTimeout(() => {
    stop();
  }, RESTORE_OBSERVER_MS);

  const stop = () => {
    clearTimeout(timer);
    observer.disconnect();
    pending.clear();
  };

  observer.observe(target, { childList: true, subtree: true });
  return stop;
}
