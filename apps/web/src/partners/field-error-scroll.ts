/**
 * Scrolls an invalid field's full labelled wrapper (including its `[role="alert"]` message) into
 * view inside its scroll container so error text is never hidden below a sheet's pinned actions.
 */
export function scrollFieldErrorIntoView(target: HTMLElement | null) {
  if (!target) return;
  const wrapper = target.closest<HTMLElement>('[data-field]') ?? target.parentElement ?? target;
  wrapper.scrollIntoView({ block: 'nearest' });
  wrapper.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView({ block: 'nearest' });
}
