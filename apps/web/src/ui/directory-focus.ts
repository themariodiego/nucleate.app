import { keyboardIsOnPage } from './keyboard';

/** Native close result used when the reader already chose a control outside the directory. */
export const movedOutside = 'focus-moved';

/** Restore a verified directory's native modal, its surviving control, or the screen's fallback. */
export function directoryFocus(host: HTMLElement, previous?: HTMLElement) {
  // Removing a modal from the document takes it out of the top layer but leaves it open.
  const dialog = host.querySelector<HTMLDialogElement>('dialog[open]');
  if (dialog && !dialog.matches(':modal')) {
    if (!keyboardIsOnPage()) {
      dialog.close(movedOutside);
      return;
    }
    dialog.close();
    dialog.showModal();
  }
  if (!previous) return;
  const scope = dialog ?? host;
  if (scope.contains(previous)) return previous;
  const key = previous.dataset.memberFocus;
  const sameControl = key
    ? scope.querySelector<HTMLElement>(`[data-member-focus="${CSS.escape(key)}"]`)
    : null;
  const target =
    sameControl ??
    scope.querySelector<HTMLElement>(dialog ? 'button' : '[data-directory-fallback]') ??
    scope.querySelector('h1');
  if (target?.tagName === 'H1') target.tabIndex = -1;
  return target;
}
