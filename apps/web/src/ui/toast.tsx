import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { text } from '../text';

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
        <button
          ref={undoRef}
          type="button"
          onClick={onUndo}
          // On black the focus ring is white, or it could not be seen.
          className="h-control-dense shrink-0 cursor-pointer rounded-control px-16 text-accent ease-brand hover:bg-ink-hover focus-visible:outline-surface active:text-surface motion-safe:transition motion-safe:duration-fast"
        >
          {text.toast.undo}
        </button>
      )}
    </div>
  );
}

/** How long a toast stays once nobody is pointing at it or standing on it. */
const lifetime = 4000;

/**
 * A toast while it is on screen. It leaves after four seconds, but not from under the pointer or
 * the keyboard. While it offers Undo, the next press of Tab goes there, because nobody can tab
 * across a page in four seconds. Tab from Undo, or pressing it, goes back to where the keyboard was.
 */
function LiveToast({ message, onUndo, onDone }: ToastContent & { onDone: () => void }) {
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const undo = useRef<HTMLButtonElement>(null);
  const cameFrom = useRef<HTMLElement>(null);

  useEffect(() => {
    if (pointed || focused) return;
    const timer = setTimeout(onDone, lifetime);
    return () => {
      clearTimeout(timer);
    };
  }, [pointed, focused, onDone]);

  const offersUndo = onUndo !== undefined;
  useEffect(() => {
    if (!offersUndo) return;
    let offered = false;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
      if (document.activeElement === undo.current) {
        if (!cameFrom.current) return;
        event.preventDefault();
        cameFrom.current.focus();
      } else if (!offered && !event.shiftKey && undo.current) {
        offered = true;
        cameFrom.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        event.preventDefault();
        undo.current.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [offersUndo]);

  return (
    <div
      onPointerEnter={() => {
        setPointed(true);
      }}
      onPointerLeave={() => {
        setPointed(false);
      }}
      onFocus={() => {
        setFocused(true);
      }}
      onBlur={() => {
        setFocused(false);
      }}
      className="pointer-events-auto max-w-full motion-safe:animate-rise"
    >
      <Toast
        message={message}
        undoRef={undo}
        {...(onUndo && {
          onUndo: () => {
            cameFrom.current?.focus();
            onDone();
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
