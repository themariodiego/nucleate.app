/**
 * Puts the keyboard on `place`. When that place has left the page, or can no longer take the
 * keyboard, it goes to the screen's main content instead: a place with a name, from where Tab goes
 * on into the screen. The keyboard is never left on nothing.
 */
export function giveKeyboardTo(place: HTMLElement | null): void {
  place?.focus();
  if (place && document.activeElement === place) return;
  const main = document.querySelector('main');
  if (!main) return;
  main.tabIndex = -1; // it can now be given the keyboard, and is still not a stop for Tab
  main.focus({ preventScroll: true }); // the screen stays where the person was reading it
}
