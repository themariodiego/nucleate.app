import { ArrowRight, CheckSquare, Play, type LucideIcon } from 'lucide-react';
import type { KeyboardEvent, RefObject } from 'react';
import { paletteWords } from '../text/palette';
import { Button } from '../ui/button';
import type { PaletteGroup, PaletteItem, PaletteSection } from './palette-filter';
import type { PaletteTaskStatus } from './use-palette-tasks';

const groupIcons: Record<PaletteGroup, LucideIcon> = {
  actions: Play,
  places: ArrowRight,
  tasks: CheckSquare,
};

/** Stable DOM id for a command palette listbox option, used by `aria-activedescendant`. */
export const optionId = (listboxId: string, itemId: string) =>
  `${listboxId}-opt-${itemId.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

/** Keeps Tab and Shift+Tab cycling within the open command palette dialog's visible controls. */
export function trapDialogTab(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab') return;
  const stops = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      'input:enabled, button:enabled, a[href], [tabindex="0"]',
    ),
  ].filter((stop) => stop.getClientRects().length > 0);
  const [first, last] = [stops[0], stops.at(-1)];
  const boundary = event.shiftKey ? first : last;
  if (boundary && document.activeElement === boundary) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}

/** Calm top notice shown when chapter tasks fail to load, offering an immediate retry. */
export function PaletteTasksError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="status"
      className="flex shrink-0 flex-wrap items-center justify-between gap-8 rounded-field border border-line bg-canvas px-12 py-8"
    >
      <p className="min-w-0 flex-1 text-caption text-ink-soft">{paletteWords.tasksFailed}</p>
      <Button variant="quiet" dense onClick={onRetry}>
        {paletteWords.retry}
      </Button>
    </div>
  );
}

/**
 * Scrollable, keyboard-focusable results region for the command palette (story 12.9; N8).
 * Keeps keyboard scrolling accessible (`tabIndex={0}`) and suppresses the empty notice while
 * chapter tasks are still loading.
 */
export function PaletteList({
  listboxId,
  sections,
  indexById,
  resolvedIndex,
  activeIndex,
  taskStatus,
  listRef,
  onHoverIndex,
  onSelect,
}: {
  listboxId: string;
  sections: readonly PaletteSection[];
  indexById: ReadonlyMap<string, number>;
  resolvedIndex: number;
  activeIndex: number;
  taskStatus: PaletteTaskStatus;
  listRef: RefObject<HTMLDivElement | null>;
  onHoverIndex: (index: number) => void;
  onSelect: (item: PaletteItem) => void;
}) {
  return (
    <div
      ref={listRef}
      role="region"
      aria-label={paletteWords.resultsLabel}
      tabIndex={0}
      className="min-h-0 flex-1 overflow-y-auto rounded-field focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink focus-visible:outline-solid"
    >
      {sections.length > 0 ? (
        <>
          <ul
            id={listboxId}
            role="listbox"
            aria-label={paletteWords.resultsLabel}
            className="grid grid-cols-1 gap-8"
          >
            {sections.map((section) => {
              const groupLabelId = `${listboxId}-group-${section.group}`;
              return (
                <li
                  key={section.group}
                  role="group"
                  aria-labelledby={groupLabelId}
                  className="grid grid-cols-1 gap-4"
                >
                  <span
                    id={groupLabelId}
                    aria-hidden="true"
                    className="block px-12 pt-4 text-caption text-ink-soft"
                  >
                    {section.label}
                  </span>
                  <ul role="none" className="grid grid-cols-1 gap-4">
                    {section.items.map((item) => {
                      const index = indexById.get(item.id) ?? 0;
                      const isActive = index === resolvedIndex;
                      const Glyph = groupIcons[item.group];
                      return (
                        <li
                          key={item.id}
                          id={optionId(listboxId, item.id)}
                          role="option"
                          aria-selected={isActive}
                          onMouseMove={() => {
                            if (activeIndex !== index) onHoverIndex(index);
                          }}
                          onMouseDown={(event) => {
                            // Keep keyboard focus on the combobox while clicking an option.
                            event.preventDefault();
                          }}
                          onClick={() => {
                            onSelect(item);
                          }}
                          className={`flex min-h-control-dense min-w-0 cursor-pointer items-center gap-12 rounded-field px-12 py-8 ease-brand motion-safe:transition motion-safe:duration-fast ${
                            isActive
                              ? 'bg-line text-ink outline-2 -outline-offset-2 outline-ink outline-solid'
                              : 'text-ink hover:bg-line'
                          }`}
                        >
                          <Glyph
                            aria-hidden
                            className={`size-16 shrink-0 ${isActive ? 'text-ink' : 'text-ink-soft'}`}
                            strokeWidth={1.5}
                          />
                          <span className="grid min-w-0 flex-1 grid-cols-1 gap-4">
                            <span className="text-body-sm wrap-anywhere text-ink">
                              {item.label}
                            </span>
                            {item.meta && (
                              <span className="text-caption wrap-anywhere text-ink-soft">
                                {item.meta}
                              </span>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              );
            })}
          </ul>
          {taskStatus === 'loading' && (
            <p className="px-12 pt-8 text-caption text-ink-soft">{paletteWords.loadingTasks}</p>
          )}
        </>
      ) : (
        <p className="px-12 py-24 text-center text-body-sm text-ink-soft">
          {taskStatus === 'loading' ? paletteWords.loadingTasks : paletteWords.empty}
        </p>
      )}
    </div>
  );
}
