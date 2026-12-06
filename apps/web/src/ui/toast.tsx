import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { text } from '../text';
import { giveKeyboardTo } from './keyboard';

/** What a toast says, and how the action it reports is taken back, if it can be. */
export interface ToastContent {
  /** One short line. */
  message: string;
  onUndo?: () => void;
}

interface ToastProps extends ToastContent {
  undoRef?: Ref<HTMLButtonElement>;
}

/** The black pill itself. Screens do not place it: they call `useToast`. */
export function Toast({ message, onUndo, undoRef }: ToastProps) {
  return (
    <div
      // The white line keeps its shape readable when it comes up over something black.
      className={`flex h-control max-w-full items-center gap-8 rounded-control bg-ink pl-24 text-body-sm text-surface outline-2 outline-surface ${onUndo ? 'pr-4' : 'pr-24'}`}
    >
      <span className="truncate">{message}</span>
      {onUndo && (
        <>
          {/* Read out with the message while the keyboard is in use, for someone who cannot see the key's name. */}
          <span className="sr-only hidden keyboard:block">{text.toast.pressKeyFor}</span>
          <button
            ref={undoRef}
            type="button"
            onClick={onUndo}
            aria-keyshortcuts={text.toast.key}
            // On black the focus ring is white, and inside the button's edge, so that all of it is on the pill.
            className="inline-flex h-control-dense shrink-0 cursor-pointer items-center gap-8 rounded-control px-16 text-accent ease-brand hover:bg-ink-hover focus-visible:-outline-offset-2 focus-visible:outline-surface active:text-surface motion-safe:transition motion-safe:duration-fast"
          >
            {text.toast.undo}
            {/* The key that goes to Undo, shown while the keyboard is in use. */}
            <kbd
              aria-hidden
              className="hidden rounded-control border border-line-strong px-8 font-sans text-caption text-surface keyboard:inline"
            >
              {text.toast.key}
            </kbd>
          </button>
        </>
      )}
    </div>
  );
}

/** How long a toast stays once somebody can see it and nobody is pointing at it or standing on it. */
const lifetime = 4000;

/** True while this window is not the one in use. A toast that nobody can be reading waits. */
function useWindowAway(): boolean {
  const [away, setAway] = useState(() => !document.hasFocus());
  useEffect(() => {
    const look = () => {
      setAway(!document.hasFocus());
    };
    window.addEventListener('blur', look);
    window.addEventListener('focus', look);
    return () => {
      window.removeEventListener('blur', look);
      window.removeEventListener('focus', look);
    };
  }, []);
  return away;
}

/**
 * Whether the keyboard is inside `area`, and the way to give it back. Where it came from is what
 * the browser says when it steps in: nothing is guessed from key presses.
 */
function useKeyboardIn(area: RefObject<HTMLElement | null>) {
  const [inside, setInside] = useState(false);
  const cameFrom = useRef<HTMLElement>(null);

  // While the window was away the keyboard's place can change without a word: look again.
  useEffect(() => {
    const look = () => {
      setInside(area.current?.contains(document.activeElement) ?? false);
    };
    window.addEventListener('focus', look);
    return () => {
      window.removeEventListener('focus', look);
    };
  }, [area]);

  /** Puts the keyboard back where it came from, if it is inside. */
  const giveBack = useCallback(() => {
    if (area.current?.contains(document.activeElement)) giveKeyboardTo(cameFrom.current);
  }, [area]);

  const onFocus = (event: FocusEvent) => {
    // Only the step in counts: coming back to the window sends the same event, from nowhere.
    if (!inside) {
      cameFrom.current = event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
    }
    setInside(true);
  };
  const onBlur = (event: FocusEvent<HTMLElement>) => {
    // A window that loses focus sends this too, and the keyboard has not left.
    if (!document.hasFocus() || event.currentTarget.contains(event.relatedTarget)) return;
    setInside(false);
  };
  return { inside, giveBack, onFocus, onBlur };
}

/**
 * While `on`, one key brings the keyboard to `target` from anywhere on the screen. Tab is the
 * browser's and is never touched. A press that something else has handled is left alone, and so is
 * the key with a modifier, which is another key.
 */
function useKeyTo(target: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const plain = !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey);
      if (event.defaultPrevented || event.key !== text.toast.key || !plain) return;
      event.preventDefault();
      target.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [target, on]);
}

const overlap = (one: DOMRect, other: DOMRect) =>
  one.left < other.right &&
  other.left < one.right &&
  one.top < other.bottom &&
  other.top < one.bottom;

/**
 * A toast comes up over the bottom of the window. If the control that raised it is there, the page
 * moves it clear: the scroll padding of the page is the room a toast takes.
 */
function useRoomFor(toast: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const raisedBy = document.activeElement;
    if (!toast.current || !raisedBy || raisedBy === document.body) return;
    if (overlap(toast.current.getBoundingClientRect(), raisedBy.getBoundingClientRect())) {
      raisedBy.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [toast]);
}

/**
 * A toast while it is on screen. Its four seconds run only while the window is the one in use, the
 * pointer is off it and the keyboard is not in it.
 *
 * The keyboard: one key, F8, goes to Undo from anywhere, because nobody can tab across a page in
 * four seconds. On Undo, Escape dismisses the toast. However a toast leaves while it has the
 * keyboard, the keyboard goes back to where it came from.
 */
function LiveToast({ message, onUndo, onDone }: ToastContent & { onDone: () => void }) {
  const toast = useRef<HTMLDivElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const [pointed, setPointed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const windowAway = useWindowAway();
  const keyboard = useKeyboardIn(toast);
  useKeyTo(undo, onUndo !== undefined && !leaving);
  useRoomFor(toast);

  const { giveBack } = keyboard;
  const leave = useCallback(() => {
    giveBack();
    setLeaving(true);
  }, [giveBack]);
  // Replaced by the next toast, or gone with its screen: React runs this before it takes the toast
  // out of the page, while Undo still has the keyboard.
  useLayoutEffect(() => giveBack, [giveBack]);

  useEffect(() => {
    if (leaving || pointed || keyboard.inside || windowAway) return;
    const timer = setTimeout(leave, lifetime);
    return () => {
      clearTimeout(timer);
    };
  }, [leaving, pointed, keyboard.inside, windowAway, leave]);

  // Where motion is not welcome nothing fades, and a toast that leaves is gone at once.
  useLayoutEffect(() => {
    if (leaving && toast.current?.getAnimations().length === 0) onDone();
  }, [leaving, onDone]);

  return (
    <div
      ref={toast}
      inert={leaving}
      onPointerEnter={() => {
        setPointed(true);
      }}
      onPointerLeave={() => {
        setPointed(false);
      }}
      onFocus={keyboard.onFocus}
      onBlur={keyboard.onBlur}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault(); // handled here, for anything that listens further out
        leave();
      }}
      onAnimationEnd={(event) => {
        if (leaving && event.target === event.currentTarget) onDone();
      }}
      className={`pointer-events-auto max-w-full ${leaving ? 'motion-safe:animate-leave' : 'motion-safe:animate-rise'}`}
    >
      <Toast
        message={message}
        undoRef={undo}
        {...(onUndo && {
          onUndo: () => {
            leave();
            onUndo();
          },
        })}
      />
    </div>
  );
}

const ToastContext = createContext<((toast: ToastContent) => () => void) | null>(null);

/** Answers with the function that shows a toast. A new toast takes the place of the one on screen. */
export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast needs a ToastProvider above it.');
  return show;
}

/** A confirmation belongs to the verified visit which issued its action. */
export function ToastScope({
  current,
  children,
}: {
  current: (() => boolean) | undefined;
  children: ReactNode;
}) {
  const scoped = useVisitToast(current);
  return <ToastContext value={scoped}>{children}</ToastContext>;
}

/** A resumed member-bound write can deliver to its newly verified visit explicitly. */
export function useVisitToast(current: (() => boolean) | undefined) {
  const show = useToast();
  const active = useRef<(() => boolean) | undefined>(undefined);
  const last = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    active.current = current;
    return () => {
      active.current = undefined;
      last.current?.();
      last.current = undefined;
    };
  }, [current]);
  return useCallback(
    (content: ToastContent, visit = current) => {
      if (!visit?.() || active.current !== visit) return () => undefined;
      const dismiss = show(content);
      last.current = dismiss;
      return dismiss;
    },
    [show, current],
  );
}

/**
 * Shows toasts at the bottom of the window, one at a time, and reads each out to assistive
 * technology. The app has one, around everything.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<{ content: ToastContent; shownAs: number } | null>(null);
  const count = useRef(0);
  const show = useCallback((content: ToastContent) => {
    count.current += 1; // a number of its own, so that the same words shown twice are a new toast
    const id = count.current;
    setShown({ content, shownAs: id });
    return () => {
      setShown((current) => (current?.shownAs === id ? null : current));
    };
  }, []);
  const dismiss = useCallback(() => {
    setShown(null);
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      {/* The strip is as wide as the window but only the toast in it takes the pointer, and it
          takes no room at all while it holds none. */}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-bar flex justify-center p-16 empty:p-0"
      >
        {shown && <LiveToast key={shown.shownAs} {...shown.content} onDone={dismiss} />}
      </div>
    </ToastContext>
  );
}
