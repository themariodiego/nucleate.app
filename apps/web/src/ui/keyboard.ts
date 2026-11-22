import type { KeyboardEvent, MouseEvent } from 'react';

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

/**
 * For a row that is about to leave its list with the button that was pressed in it: puts the
 * keyboard on the same button of the row after it, or of the row before it for the last row, and
 * leaves the window where it is. Answers false for the only row: the list will be empty, and the
 * caller knows where the keyboard goes then.
 */
export function keyboardToNeighbourOf(pressed: HTMLElement): boolean {
  const row = pressed.closest('li');
  const neighbour = row?.nextElementSibling ?? row?.previousElementSibling;
  if (!row || !neighbour) return false;
  const at = [...row.querySelectorAll('button')].findIndex((button) => button === pressed);
  neighbour.querySelectorAll('button')[at]?.focus({ preventScroll: true });
  return true;
}

/**
 * What a button takes whose press removes its own row: the press, once for each gesture. The row
 * that takes the place then stands where the press was, with the keyboard on the same button
 * (`keyboardToNeighbourOf`), so the second click of a double click or of two quick taps, and a
 * key that is held down and repeats, would take that row as well. Neither does anything here. A
 * press of its own, a moment later, works as ever. `act` is handed the button that was pressed.
 */
export const oncePerGesture = (act: (pressed: HTMLElement) => void) => ({
  // A browser counts the clicks of one gesture: the second of a double click or tap is 2.
  onClick: (event: MouseEvent<HTMLElement>) => {
    if (event.detail <= 1) act(event.currentTarget);
  },
  // Enter held down presses a button again with every repeat: a repeat presses nothing.
  onKeyDown: (event: KeyboardEvent) => {
    if (event.repeat) event.preventDefault();
  },
});
