import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  captureDrafts,
  clearSavedDrafts,
  DRAFT_STORAGE_KEY,
  restoreDraftsFor,
} from './draft-preserve';

class MemoryStorage implements Storage {
  #store = new Map<string, string>();
  get length() {
    return this.#store.size;
  }
  clear() {
    this.#store.clear();
  }
  getItem(key: string) {
    return this.#store.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.#store.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.#store.delete(key);
  }
  setItem(key: string, value: string) {
    this.#store.set(key, value);
  }
}

interface FakeField {
  tagName: string;
  name: string;
  id: string;
  type: string;
  placeholder: string;
  value: string;
  disabled: boolean;
  readOnly: boolean;
  ariaLabel?: string;
  noPreserve?: boolean;
  events: string[];
  getAttribute: (attr: string) => string | null;
  hasAttribute: (attr: string) => boolean;
  dispatchEvent: (ev: Event) => boolean;
}

function makeField(overrides: Partial<FakeField> = {}): FakeField {
  const field: FakeField = {
    tagName: 'TEXTAREA',
    name: '',
    id: '',
    type: 'text',
    placeholder: '',
    value: '',
    disabled: false,
    readOnly: false,
    events: [],
    getAttribute(attr: string) {
      if (attr === 'aria-label') return this.ariaLabel ?? null;
      return null;
    },
    hasAttribute(attr: string) {
      return attr === 'data-no-draft-preserve' && Boolean(this.noPreserve);
    },
    dispatchEvent(ev: Event) {
      this.events.push(ev.type);
      return true;
    },
    ...overrides,
  };
  return field;
}

function makeDoc(fields: FakeField[], labels: Record<string, string> = {}) {
  const main = {
    querySelectorAll: () => fields,
  };
  return {
    querySelector(selector: string) {
      if (selector === 'main') return main;
      const match = /^label\[for="(.+)"\]$/.exec(selector);
      if (match?.[1] && labels[match[1]]) {
        return { textContent: labels[match[1]] };
      }
      return null;
    },
    querySelectorAll: () => fields,
  } as unknown as ParentNode;
}

describe('draft preservation across update refresh (story 12.3)', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', storage);
  });

  afterEach(() => {
    clearSavedDrafts();
    vi.unstubAllGlobals();
  });

  it('captures textareas and text inputs while skipping passwords, hidden, disabled, and empty fields', () => {
    const title = makeField({ tagName: 'INPUT', name: 'title', value: 'Venue checklist' });
    const notes = makeField({
      tagName: 'TEXTAREA',
      id: 'notes-1',
      value: 'Bring extra badges for guests.',
    });
    const secret = makeField({ tagName: 'INPUT', type: 'password', name: 'pw', value: 'secret' });
    const hidden = makeField({ tagName: 'INPUT', type: 'hidden', name: 'tok', value: 'abc' });
    const disabled = makeField({ tagName: 'INPUT', name: 'off', disabled: true, value: 'nope' });
    const empty = makeField({ tagName: 'TEXTAREA', name: 'blank', value: '' });
    const doc = makeDoc([title, notes, secret, hidden, disabled, empty], {
      'notes-1': 'Details',
    });

    const savedCount = captureDrafts('alpha', 'member-1', '/alpha/task/new', doc, 1000);
    expect(savedCount).toBe(2);

    const raw = storage.getItem(DRAFT_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(raw).toContain('Venue checklist');
    expect(raw).toContain('Bring extra badges for guests.');
    expect(raw).not.toContain('secret');
    expect(raw).not.toContain('abc');
    expect(raw).not.toContain('nope');
  });

  it('restores saved values, fires input events for React state, and immediately clears sessionStorage', () => {
    const beforeDoc = makeDoc([
      makeField({ tagName: 'INPUT', name: 'title', value: 'Spring workshop' }),
      makeField({
        tagName: 'TEXTAREA',
        ariaLabel: 'Message',
        value: 'Do not lose this unsent feedback note.',
      }),
    ]);
    expect(captureDrafts('alpha', 'member-1', '/alpha/feedback', beforeDoc, 1000)).toBe(2);
    expect(storage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();

    const afterTitle = makeField({ tagName: 'INPUT', name: 'title', value: '' });
    const afterMessage = makeField({ tagName: 'TEXTAREA', ariaLabel: 'Message', value: '' });
    const afterDoc = makeDoc([afterTitle, afterMessage]);

    const stop = restoreDraftsFor('alpha', 'member-1', '/alpha/feedback', afterDoc, 2000);
    stop();

    expect(afterTitle.value).toBe('Spring workshop');
    expect(afterTitle.events).toEqual(['input']);
    expect(afterMessage.value).toBe('Do not lose this unsent feedback note.');
    expect(afterMessage.events).toEqual(['input']);
    // Must be cleared immediately after restore so it never replays or leaks.
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });

  it('never leaks drafts across different members, chapters, paths, or expired snapshots', () => {
    const sourceDoc = makeDoc([
      makeField({ tagName: 'TEXTAREA', name: 'body', value: 'Private member draft' }),
    ]);

    // Different member -> must clear and NOT restore.
    captureDrafts('alpha', 'member-1', '/alpha/feedback', sourceDoc, 1000);
    const otherMemberField = makeField({ tagName: 'TEXTAREA', name: 'body', value: '' });
    restoreDraftsFor('alpha', 'member-2', '/alpha/feedback', makeDoc([otherMemberField]), 2000);
    expect(otherMemberField.value).toBe('');
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();

    // Different chapter -> must clear and NOT restore.
    captureDrafts('alpha', 'member-1', '/alpha/feedback', sourceDoc, 1000);
    const otherChapterField = makeField({ tagName: 'TEXTAREA', name: 'body', value: '' });
    restoreDraftsFor('beta', 'member-1', '/beta/feedback', makeDoc([otherChapterField]), 2000);
    expect(otherChapterField.value).toBe('');
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();

    // Expired snapshot (> 5 minutes) -> must clear and NOT restore.
    captureDrafts('alpha', 'member-1', '/alpha/feedback', sourceDoc, 1000);
    const lateField = makeField({ tagName: 'TEXTAREA', name: 'body', value: '' });
    restoreDraftsFor(
      'alpha',
      'member-1',
      '/alpha/feedback',
      makeDoc([lateField]),
      1000 + 6 * 60_000,
    );
    expect(lateField.value).toBe('');
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });

  it('clears saved drafts immediately on clearSavedDrafts()', () => {
    const doc = makeDoc([makeField({ tagName: 'TEXTAREA', name: 'body', value: 'Draft' })]);
    expect(captureDrafts('alpha', 'member-1', '/alpha/feedback', doc, 1000)).toBe(1);
    expect(storage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();

    clearSavedDrafts();
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });
});
