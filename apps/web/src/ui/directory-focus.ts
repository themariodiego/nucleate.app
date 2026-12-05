/** Restore a verified directory's native modal, its surviving control, or the screen's fallback. */
export function directoryFocus(host: HTMLElement, previous?: HTMLElement) {
  // Removing a modal from the document takes it out of the top layer but leaves it open.
  const dialog = host.querySelector<HTMLDialogElement>('dialog[open]');
  if (dialog && !dialog.matches(':modal')) {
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
