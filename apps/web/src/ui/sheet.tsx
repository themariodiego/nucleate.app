import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A sheet: it rises from the bottom on a phone and stands in the middle on a computer, over the
 * page dimmed by 30%. It is the browser's own modal dialog, so the page behind it cannot be reached
 * by keyboard or pointer, Escape closes it, and the keyboard goes back to where it came from when
 * it closes; Tab goes round its own controls. It opens with the keyboard on its first link.
 *
 * Whether it is open is the caller's (`open`): the shell keeps it in the browser's history, so that
 * the back button closes it. Every way of closing it, Escape and a press on the dimmed page among
 * them, asks the caller with `onClose`.
 */
export function Sheet({
  label,
  open,
  onClose,
  children,
}: {
  label: string;
  open: boolean;
  onClose: (result?: string) => void;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = sheet.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.returnValue = '';
      dialog.showModal();
      // The keyboard starts on its first way somewhere that is drawn, past the title and its Close.
      [...dialog.querySelectorAll('a')].find((link) => link.getClientRects().length > 0)?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={sheet}
      aria-label={label}
      // Keep the dialog open on Escape until the caller's close settles (e.g. More's history.back()),
      // so the sheet closes only once its state has updated. Ignore bubbling cancel events from
      // nested inputs such as `<input type="file">`.
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (open) onClose();
      }}
      // Fallback for programmatic and non-cancelable closes (e.g. `directoryFocus`,
      // `VerifiedPanel`, `<form method="dialog">`, or non-cancelable `CloseWatcher` closes):
      // tell the caller.
      onClose={(event) => {
        if (open && !event.currentTarget.open) onClose(event.currentTarget.returnValue);
      }}
      // A press on the dimmed page lands on the dialog itself, outside its card.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      // Tab goes round the sheet's own controls, and never on to the browser's, which would take
      // the keyboard out of the window, where a page covers what it shows (review of story 8.4).
      // Its stops are the kinds of control sheets hold today: a sheet that takes a `tabindex="0"`
      // or a `summary` adds it to the list, and one with radio buttons, which Tab takes as one
      // stop, counts only the chosen one of a group.
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const stops = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            'a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex="0"]',
          ),
        ].filter((stop) => stop.getClientRects().length > 0);
        const [first, last] = [stops[0], stops.at(-1)];
        const from = event.shiftKey ? first : last;
        if (from && document.activeElement === from) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
      // A drag inside it goes no further than its own edge, to the page behind.
      className="z-20 m-0 mt-auto max-h-dvh w-full max-w-none overscroll-contain bg-transparent backdrop:bg-ink/30 sm:m-auto sm:max-w-form"
    >
      {/* The card's own room on every side, and under it a phone's home indicator's. */}
      <div className="rounded-t-card bg-surface pb-safe shadow-card sm:rounded-b-card">
        <div className="p-card">{children}</div>
      </div>
    </dialog>
  );
}
