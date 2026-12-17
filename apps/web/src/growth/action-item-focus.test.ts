import { describe, expect, it, vi } from 'vitest';
import {
  focusNextActionItemStop,
  removeActionItemWithFocus,
  type ActionItemRow,
  type FocusableStop,
} from './action-item-focus';

interface FakeNode extends FocusableStop {
  id: string;
}

function makeFocusTracker() {
  let active = 'BODY';
  const history: string[] = [];
  const makeNode = (id: string): FakeNode => ({
    id,
    focus: () => {
      active = id;
      history.push(id);
    },
  });
  return {
    get active() {
      return active;
    },
    history,
    makeNode,
    unmount(ownerId: string) {
      // Simulates browser behavior when the currently focused element is removed from the DOM.
      if (active === ownerId) {
        active = 'BODY';
        history.push('BODY');
      }
    },
  };
}

describe('OneOnOneActionItems focus handoff on removal', () => {
  it('moves focus synchronously to the new-item input before onRemove unmounts the only row', async () => {
    const tracker = makeFocusTracker();
    const removeButton = tracker.makeNode('remove-item-1');
    const newItemInput = tracker.makeNode('new-action-item');
    removeButton.focus();
    expect(tracker.active).toBe('remove-item-1');

    const rows = new Map<string, ActionItemRow>([
      ['item-1', { querySelector: () => removeButton }],
    ]);
    const pending: (string | null)[] = [];
    const activeAtRemoveStart: string[] = [];

    await removeActionItemWithFocus({
      items: [{ id: 'item-1' }],
      item: { id: 'item-1' },
      index: 0,
      rows,
      fallback: newItemInput,
      onPendingChange: (id) => {
        pending.push(id);
      },
      onRemove: () => {
        // Optimistic flushSync unmounts the row synchronously inside onRemove.
        activeAtRemoveStart.push(tracker.active);
        tracker.unmount('remove-item-1');
        return Promise.resolve();
      },
    });

    expect(activeAtRemoveStart).toEqual(['new-action-item']);
    expect(tracker.active).toBe('new-action-item');
    expect(tracker.history).not.toContain('BODY');
    expect(pending).toEqual(['item-1', null]);
  });

  it('moves focus synchronously to the next surviving row before optimistic unmount', async () => {
    const tracker = makeFocusTracker();
    const row1Remove = tracker.makeNode('row-1-remove');
    const row2Action = tracker.makeNode('row-2-turn-into-task');
    const newItemInput = tracker.makeNode('new-action-item');
    row1Remove.focus();

    const rows = new Map<string, ActionItemRow>([
      ['item-1', { querySelector: () => row1Remove }],
      ['item-2', { querySelector: () => row2Action }],
    ]);

    await removeActionItemWithFocus({
      items: [{ id: 'item-1' }, { id: 'item-2' }],
      item: { id: 'item-1' },
      index: 0,
      rows,
      fallback: newItemInput,
      onPendingChange: vi.fn(),
      onRemove: () => {
        tracker.unmount('row-1-remove');
        return Promise.resolve();
      },
    });

    expect(tracker.active).toBe('row-2-turn-into-task');
    expect(tracker.history).not.toContain('BODY');
  });

  it('moves focus synchronously to the previous row when removing the last item', () => {
    const tracker = makeFocusTracker();
    const row1Link = tracker.makeNode('row-1-view-task');
    const row2Remove = tracker.makeNode('row-2-remove');
    const newItemInput = tracker.makeNode('new-action-item');
    row2Remove.focus();

    const rows = new Map<string, ActionItemRow>([
      ['item-1', { querySelector: () => row1Link }],
      ['item-2', { querySelector: () => row2Remove }],
    ]);

    focusNextActionItemStop([{ id: 'item-1' }, { id: 'item-2' }], 'item-2', 1, rows, newItemInput);
    tracker.unmount('row-2-remove');

    expect(tracker.active).toBe('row-1-view-task');
    expect(tracker.history).not.toContain('BODY');
  });

  it('falls back to the new-item input when a surviving neighbor row has no focusable control', () => {
    const tracker = makeFocusTracker();
    const row1Remove = tracker.makeNode('row-1-remove');
    const newItemInput = tracker.makeNode('new-action-item');
    row1Remove.focus();

    const rows = new Map<string, ActionItemRow>([
      ['item-1', { querySelector: () => row1Remove }],
      ['item-2', { querySelector: () => null }],
    ]);

    focusNextActionItemStop([{ id: 'item-1' }, { id: 'item-2' }], 'item-1', 0, rows, newItemInput);
    tracker.unmount('row-1-remove');

    expect(tracker.active).toBe('new-action-item');
    expect(tracker.history).not.toContain('BODY');
  });

  it('clears pending state and preserves focus when onRemove rejects for rollback', async () => {
    const tracker = makeFocusTracker();
    const removeButton = tracker.makeNode('row-1-remove');
    const newItemInput = tracker.makeNode('new-action-item');
    removeButton.focus();

    const pending: (string | null)[] = [];
    const rows = new Map<string, ActionItemRow>([
      ['item-1', { querySelector: () => removeButton }],
    ]);

    await expect(
      removeActionItemWithFocus({
        items: [{ id: 'item-1' }],
        item: { id: 'item-1' },
        index: 0,
        rows,
        fallback: newItemInput,
        onPendingChange: (id) => {
          pending.push(id);
        },
        onRemove: () => {
          tracker.unmount('row-1-remove');
          return Promise.reject(new Error('500'));
        },
      }),
    ).rejects.toThrow('500');

    expect(tracker.active).toBe('new-action-item');
    expect(tracker.history).not.toContain('BODY');
    expect(pending).toEqual(['item-1', null]);
  });
});
