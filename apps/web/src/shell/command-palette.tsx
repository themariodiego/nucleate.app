import { tasksSchema, type Me, type Tasks } from '@nucleate/shared';
import { useNavigate } from '@tanstack/react-router';
import { ArrowRight, CheckSquare, Play, Search, X, type LucideIcon } from 'lucide-react';
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { ask, ChapterLive, requiresAccessCheck } from '../api';
import { paletteWords } from '../text/palette';
import { Card } from '../ui/card';
import { giveKeyboardTo } from '../ui/keyboard';
import {
  buildPaletteItems,
  groupPaletteItems,
  nextActiveIndex,
  type PaletteDestination,
  type PaletteGroup,
  type PaletteItem,
} from './palette-filter';

const groupIcons: Record<PaletteGroup, LucideIcon> = {
  actions: Play,
  places: ArrowRight,
  tasks: CheckSquare,
};

const optionId = (listboxId: string, itemId: string) =>
  `${listboxId}-opt-${itemId.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

function destinationPath(chapter: string, destination: PaletteDestination): string {
  switch (destination.kind) {
    case 'start-session':
      return `/${chapter}/focus`;
    case 'place':
      return `/${chapter}/${destination.place}`;
    case 'route':
      return destination.to.replace('/$chapter', `/${chapter}`);
    case 'task':
      return `/${chapter}/task/${destination.taskId}`;
  }
}

/**
 * Keyboard command palette (story 12.9; N8), loaded lazily when opened with Ctrl+K or Cmd+K.
 * Offers quick actions, permission-filtered places, and live search across on-board chapter tasks.
 */
export default function CommandPalette({
  chapter,
  me,
  pathname,
  route,
  returnFocus,
  onClose,
}: {
  chapter: string;
  me: Me;
  pathname: string;
  route: string | undefined;
  returnFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const live = useContext(ChapterLive);
  const listboxId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigated = useRef(false);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [taskData, setTaskData] = useState<Pick<Tasks, 'tasks' | 'teams'>>({
    tasks: [],
    teams: [],
  });
  const [taskStatus, setTaskStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  // Open as a top-layer modal dialog and restore focus cleanly on unmount unless navigating away.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    inputRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      const target = returnFocus.current;
      returnFocus.current = null;
      if (!navigated.current) giveKeyboardTo(target);
    };
  }, [returnFocus]);

  // Fetch chapter tasks once while open, bound to the verified member and aborted on close/unmount.
  useEffect(() => {
    const controller = new AbortController();
    void ask(
      `/api/c/${chapter}/tasks`,
      'GET',
      undefined,
      { 'X-Expected-Member': me.member.id },
      controller.signal,
    )
      .then((response) => response.json())
      .then((json) => {
        if (controller.signal.aborted) return;
        const parsed = tasksSchema.parse(json);
        setTaskData({ tasks: parsed.tasks, teams: parsed.teams });
        setTaskStatus('ready');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (requiresAccessCheck(error)) {
          live?.revoke();
          onClose();
          return;
        }
        setTaskStatus('error');
      });
    return () => {
      controller.abort();
    };
  }, [chapter, live, me.member.id, onClose]);

  const items = useMemo(
    () =>
      buildPaletteItems({
        member: me.member,
        tasks: taskData.tasks,
        teams: taskData.teams,
        query,
        signInLinks: __SIGN_IN_LINKS__,
      }),
    [me.member, query, taskData.tasks, taskData.teams],
  );

  const sections = useMemo(() => groupPaletteItems(items), [items]);

  const resolvedIndex =
    items.length === 0 ? -1 : Math.min(Math.max(activeIndex, 0), items.length - 1);
  const activeItem = resolvedIndex >= 0 ? items[resolvedIndex] : undefined;
  const activeOptionId = activeItem ? optionId(listboxId, activeItem.id) : undefined;

  useEffect(() => {
    if (!activeOptionId) return;
    document.getElementById(activeOptionId)?.scrollIntoView({ block: 'nearest' });
  }, [activeOptionId]);

  const run = useCallback(
    (item: PaletteItem) => {
      navigated.current = true;
      if (dialogRef.current?.open) dialogRef.current.close();
      onClose();

      const { destination } = item;
      const samePath = destinationPath(chapter, destination) === pathname;

      if (destination.kind === 'start-session') {
        void navigate({
          to: '/$chapter/$place',
          params: { chapter, place: 'focus' },
          state: { pressed: true, startSession: Date.now() },
        });
        return;
      }

      if (destination.kind === 'place') {
        void navigate({
          to: '/$chapter/$place',
          params: { chapter, place: destination.place },
          state: { pressed: true },
        });
      } else if (destination.kind === 'task') {
        void navigate({
          to: '/$chapter/task/$id',
          params: { chapter, id: destination.taskId },
          state: { pressed: true },
        });
      } else if (destination.to === '/$chapter/feedback') {
        void navigate({
          to: '/$chapter/feedback',
          params: { chapter },
          search: route === '/$chapter/feedback' ? { from: undefined } : { from: pathname },
          state: { pressed: true },
        });
      } else {
        void navigate({
          to: destination.to,
          params: { chapter },
          state: { pressed: true },
        });
      }

      if (samePath) {
        const heading = document.querySelector<HTMLElement>('main h1');
        if (heading) {
          heading.tabIndex = -1;
          giveKeyboardTo(heading);
        } else {
          giveKeyboardTo(null);
        }
      }
    },
    [chapter, navigate, onClose, pathname, route],
  );

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Home' ||
      event.key === 'End'
    ) {
      event.preventDefault();
      setActiveIndex(nextActiveIndex(resolvedIndex, items.length, event.key));
      return;
    }
    if (event.key === 'Enter' && !event.repeat && activeItem) {
      event.preventDefault();
      run(activeItem);
    }
  };

  const onDialogKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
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
  };

  const indexById = useMemo(() => new Map(items.map((item, index) => [item.id, index])), [items]);

  const announcement =
    items.length === 0 ? paletteWords.empty : paletteWords.resultCount(items.length);

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={paletteWords.label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={onDialogKeyDown}
      className="z-20 m-0 mx-auto my-auto max-h-dvh w-full max-w-none overscroll-contain bg-transparent p-12 backdrop:bg-ink/30 sm:max-w-form sm:p-16"
    >
      <Card className="flex max-h-sheet flex-col gap-12 overflow-hidden">
        <div className="flex shrink-0 items-center gap-8 border-b border-line pb-12">
          <Search aria-hidden className="size-16 shrink-0 text-ink-soft" strokeWidth={1.5} />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label={paletteWords.searchLabel}
            aria-expanded={items.length > 0}
            aria-controls={items.length > 0 ? listboxId : undefined}
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            placeholder={paletteWords.placeholder}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            className="min-h-control-dense min-w-0 flex-1 rounded-field border border-line-strong bg-surface px-12 text-body text-ink placeholder:text-ink-soft focus-visible:border-ink"
          />
          <button
            type="button"
            aria-label={paletteWords.close}
            onClick={onClose}
            className="flex size-control-dense shrink-0 cursor-pointer items-center justify-center rounded-control text-ink ease-brand hover:bg-line motion-safe:transition motion-safe:duration-fast"
          >
            <X aria-hidden className="size-24" strokeWidth={1.5} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {sections.length > 0 ? (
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
                              if (activeIndex !== index) setActiveIndex(index);
                            }}
                            onMouseDown={(event) => {
                              // Keep keyboard focus on the combobox while clicking an option.
                              event.preventDefault();
                            }}
                            onClick={() => {
                              run(item);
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
                              <span className="truncate text-body-sm text-ink">{item.label}</span>
                              {item.meta && (
                                <span className="truncate text-caption text-ink-soft">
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
          ) : (
            <p className="px-12 py-24 text-center text-body-sm text-ink-soft">
              {paletteWords.empty}
            </p>
          )}
          {taskStatus === 'loading' && (
            <p className="px-12 pt-8 text-caption text-ink-soft">{paletteWords.loadingTasks}</p>
          )}
          {taskStatus === 'error' && (
            <p className="px-12 pt-8 text-caption text-ink-soft">{paletteWords.tasksFailed}</p>
          )}
        </div>

        <p className="hidden shrink-0 border-t border-line pt-12 text-caption text-ink-soft sm:block">
          {paletteWords.hint}
        </p>

        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </p>
      </Card>
    </dialog>
  );
}
