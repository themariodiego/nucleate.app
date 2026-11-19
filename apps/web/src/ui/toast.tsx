import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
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
          {/* Read out with the message, for someone who cannot see the key's name on the button. */}
          <span className="sr-only">{text.toast.pressKeyFor}</span>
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

const overlap = (one: DOMRect, other: DOMRect) =>
  one.left < other.right &&
  other.left < one.right &&
  one.top < other.bottom &&
  other.top < one.bottom;

/**
 * A toast while it is on screen. Its four seconds run only while the window is the one in use, the
 * pointer is off it and the keyboard is not in it.
 *
 * The keyboard: Tab is the browser's and is never touched. One key, F8, goes to Undo from anywhere,
 * because nobody can tab across a page in four seconds. On Undo, Escape dismisses the toast. However
 * a toast leaves while it has the keyboard, the keyboard goes back to where it came from.
 */
function LiveToast({ message, onUndo, onDone }: ToastContent & { onDone: () => void }) {
  const [pointed, setPointed] = useState(false);
  const [keyboardInside, setKeyboardInside] = useState(false);
  const [windowAway, setWindowAway] = useState(() => !document.hasFocus());
  const [leaving, setLeaving] = useState(false);
  const toast = useRef<HTMLDivElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const cameFrom = useRef<HTMLElement>(null);

  const giveKeyboardBack = useCallback(() => {
    if (toast.current?.contains(document.activeElement)) giveKeyboardTo(cameFrom.current);
  }, []);
  const leave = useCallback(() => {
    giveKeyboardBack();
    setLeaving(true);
  }, [giveKeyboardBack]);

  // Replaced by the next toast, or gone with its screen: React runs this before it takes the toast
  // out of the page, while Undo still has the keyboard.
  useLayoutEffect(() => giveKeyboardBack, [giveKeyboardBack]);

  useEffect(() => {
    if (leaving || pointed || keyboardInside || windowAway) return;
    const timer = setTimeout(leave, lifetime);
    return () => {
      clearTimeout(timer);
    };
  }, [leaving, pointed, keyboardInside, windowAway, leave]);

  useEffect(() => {
    const away = () => {
      setWindowAway(true);
    };
    const back = () => {
      setWindowAway(false);
      // While the window was away the keyboard's place can change without a word: look again.
      setKeyboardInside(toast.current?.contains(document.activeElement) ?? false);
    };
    window.addEventListener('blur', away);
    window.addEventListener('focus', back);
    return () => {
      window.removeEventListener('blur', away);
      window.removeEventListener('focus', back);
    };
  }, []);

  const offersUndo = onUndo !== undefined;
  useEffect(() => {
    if (!offersUndo || leaving) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // A press that something else has handled is not the toast's, and nor is the key with a modifier.
      const plain = !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey);
      if (event.defaultPrevented || event.key !== text.toast.key || !plain) return;
      event.preventDefault();
      undo.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [offersUndo, leaving]);

  // A toast comes up over the bottom of the window. If the control that raised it is there, the
  // page moves it clear: the scroll padding of the page is the room a toast takes.
  useLayoutEffect(() => {
    const raisedBy = document.activeElement;
    if (!toast.current || !raisedBy || raisedBy === document.body) return;
    if (overlap(toast.current.getBoundingClientRect(), raisedBy.getBoundingClientRect())) {
      raisedBy.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, []);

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
      onFocus={(event) => {
        // The browser says where the keyboard came from. Only the step in counts: coming back to
        // the window sends the same event, from nowhere.
        if (!keyboardInside) {
          cameFrom.current =
            event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
        }
        setKeyboardInside(true);
      }}
      onBlur={(event) => {
        // A window that loses focus sends this too, and the keyboard has not left.
        if (!document.hasFocus() || event.currentTarget.contains(event.relatedTarget)) return;
        setKeyboardInside(false);
      }}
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

const ToastContext = createContext<((toast: ToastContent) => void) | null>(null);

/** Answers with the function that shows a toast. A new toast takes the place of the one on screen. */
export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast needs a ToastProvider above it.');
  return show;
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
    setShown({ content, shownAs: count.current });
  }, []);
  const dismiss = useCallback(() => {
    setShown(null);
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      {/* The strip is as wide as the window but only the toast in it takes the pointer. */}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-0 flex justify-center p-16"
      >
        {shown && <LiveToast key={shown.shownAs} {...shown.content} onDone={dismiss} />}
      </div>
    </ToastContext>
  );
}
