import type { Me } from '@nucleate/shared';
import { useNavigate } from '@tanstack/react-router';
import { Search, X } from 'lucide-react';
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
import { ChapterLive } from '../api';
import { paletteWords } from '../text/palette';
import { Card } from '../ui/card';
import { giveKeyboardTo } from '../ui/keyboard';
import {
  buildPaletteItems,
  destinationPath,
  groupPaletteItems,
  nextActiveIndex,
  paletteAnnouncement,
  type PaletteItem,
} from './palette-filter';
import { optionId, PaletteList, PaletteTasksError, trapDialogTab } from './palette-list';
import { usePaletteTasks } from './use-palette-tasks';

// Monotonic request id so repeated "Start a focus session" runs always re-focus the Focus input.
let startSessionRequest = 0;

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
  shouldRestoreFocus,
  onClose,
}: {
  chapter: string;
  me: Me;
  pathname: string;
  route: string | undefined;
  returnFocus: RefObject<HTMLElement | null>;
  shouldRestoreFocus: RefObject<boolean>;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const live = useContext(ChapterLive);
  const listboxId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  // Open as a top-layer modal dialog; preserve returnFocus across StrictMode remounts and only
  // restore focus on explicit user dismissal (Escape, Close, backdrop click, or Ctrl/Cmd+K toggle).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    inputRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      if (!shouldRestoreFocus.current) return;
      shouldRestoreFocus.current = false;
      const target = returnFocus.current;
      returnFocus.current = null;
      giveKeyboardTo(target);
    };
  }, [returnFocus, shouldRestoreFocus]);

  const closeWithoutFocus = useCallback(() => {
    shouldRestoreFocus.current = false;
    returnFocus.current = null;
    if (dialogRef.current?.open) dialogRef.current.close();
    onClose();
  }, [onClose, returnFocus, shouldRestoreFocus]);

  const handleRevoked = useCallback(() => {
    closeWithoutFocus();
    live?.revoke();
  }, [closeWithoutFocus, live]);

  const { taskData, taskStatus, retry } = usePaletteTasks({
    chapter,
    memberId: me.member.id,
    onCover: closeWithoutFocus,
    onRevoked: handleRevoked,
  });

  const dismiss = useCallback(() => {
    shouldRestoreFocus.current = true;
    if (dialogRef.current?.open) dialogRef.current.close();
    onClose();
  }, [onClose, shouldRestoreFocus]);

  const retryTasks = useCallback(() => {
    retry();
    inputRef.current?.focus();
  }, [retry]);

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
  const indexById = useMemo(() => new Map(items.map((item, index) => [item.id, index])), [items]);

  const resolvedIndex =
    items.length === 0 ? -1 : Math.min(Math.max(activeIndex, 0), items.length - 1);
  const activeItem = resolvedIndex >= 0 ? items[resolvedIndex] : undefined;
  const activeOptionId = activeItem ? optionId(listboxId, activeItem.id) : undefined;

  useEffect(() => {
    if (listRef.current && resolvedIndex <= 0) {
      listRef.current.scrollTop = 0;
      return;
    }
    if (activeOptionId) {
      document.getElementById(activeOptionId)?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeOptionId, resolvedIndex, query]);

  const run = useCallback(
    (item: PaletteItem) => {
      closeWithoutFocus();
      const { destination } = item;
      if (destination.kind === 'start-session') {
        startSessionRequest += 1;
        void navigate({
          to: '/$chapter/$place',
          params: { chapter, place: 'focus' },
          state: { startSession: startSessionRequest },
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
        void navigate({ to: destination.to, params: { chapter }, state: { pressed: true } });
      }
      if (destinationPath(chapter, destination) === pathname) {
        const heading = document.querySelector<HTMLElement>('main h1');
        if (heading) heading.tabIndex = -1;
        giveKeyboardTo(heading);
      }
    },
    [chapter, closeWithoutFocus, navigate, pathname, route],
  );

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss();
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
    if (event.key === 'Enter' && !event.repeat && !event.nativeEvent.isComposing && activeItem) {
      event.preventDefault();
      run(activeItem);
    }
  };

  const announcement = paletteAnnouncement(items.length, taskStatus);

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-label={paletteWords.label}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
      onKeyDown={trapDialogTab}
      className="z-20 mx-auto mt-24 mb-0 max-h-dvh w-full max-w-none overflow-visible overscroll-contain bg-transparent p-12 backdrop:bg-ink/30 sm:mt-64 sm:max-w-form sm:p-16"
    >
      <Card className="flex max-h-sheet flex-col gap-12 overflow-hidden forced-colors:border forced-colors:border-ink">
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
            className="min-h-control-dense min-w-0 flex-1 rounded-field border border-line-strong bg-surface px-12 text-body text-ellipsis text-ink ease-brand placeholder:text-ink-soft hover:border-ink-soft focus:border-ink focus-visible:border-ink motion-safe:transition motion-safe:duration-fast"
          />
          <button
            type="button"
            aria-label={paletteWords.close}
            onClick={dismiss}
            className="flex size-control-dense shrink-0 cursor-pointer items-center justify-center rounded-control text-ink ease-brand hover:bg-line active:bg-line motion-safe:transition motion-safe:duration-fast motion-safe:active:scale-pressed"
          >
            <X aria-hidden className="size-24" strokeWidth={1.5} />
          </button>
        </div>

        {taskStatus === 'error' && <PaletteTasksError onRetry={retryTasks} />}

        <PaletteList
          listboxId={listboxId}
          sections={sections}
          indexById={indexById}
          resolvedIndex={resolvedIndex}
          activeIndex={activeIndex}
          taskStatus={taskStatus}
          listRef={listRef}
          onHoverIndex={setActiveIndex}
          onSelect={run}
        />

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
