export interface FocusableStop {
  focus: () => void;
}

export interface ActionItemRow {
  querySelector: (selector: string) => FocusableStop | null;
}

/**
 * Move focus synchronously to the next surviving action item's first interactive control, or to
 * the new-item input when no neighbor remains. Must run before optimistic removal unmounts the
 * current row so `document.activeElement` never transiently drops to `document.body`.
 */
export function focusNextActionItemStop(
  items: readonly { id: string }[],
  removedId: string,
  index: number,
  rows: ReadonlyMap<string, ActionItemRow>,
  fallback: FocusableStop | null,
): void {
  const remaining = items.filter((entry) => entry.id !== removedId);
  const neighbor = remaining[index] ?? remaining[index - 1];
  if (neighbor) {
    const stop = rows.get(neighbor.id)?.querySelector('a[href], button');
    if (stop) {
      stop.focus();
      return;
    }
  }
  fallback?.focus();
}

/** Synchronously hand focus to the next surviving stop before running an optimistic removal. */
export async function removeActionItemWithFocus<T extends { id: string }>(options: {
  items: readonly T[];
  item: T;
  index: number;
  rows: ReadonlyMap<string, ActionItemRow>;
  fallback: FocusableStop | null;
  onRemove: (item: T) => Promise<void>;
  onPendingChange: (id: string | null) => void;
}): Promise<void> {
  const { items, item, index, rows, fallback, onRemove, onPendingChange } = options;
  onPendingChange(item.id);
  focusNextActionItemStop(items, item.id, index, rows, fallback);
  try {
    await onRemove(item);
  } finally {
    onPendingChange(null);
  }
}
