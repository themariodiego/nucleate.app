import type { KeyboardEvent, MouseEvent } from 'react';

/** An activating control has left the page, or handed focus to main while its answer is pending. */
export function keyboardIsOnPage() {
  const active = document.activeElement;
  return active === document.body || active?.tagName === 'MAIN';
}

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
 * leaves the window where it is. The same button is the one that does the same, known by its
 * words: rows of one list need not have the same buttons, as a team coordinator's row has no
 * "Make team coordinator". Answers false where it put the keyboard nowhere: for the only row, the
 * list will be empty, and for a neighbour with no such button; the caller knows where it goes then.
 */
export function keyboardToNeighbourOf(pressed: HTMLElement): boolean {
  const row = pressed.closest('li');
  const neighbour = row?.nextElementSibling ?? row?.previousElementSibling;
  const same = [...(neighbour?.querySelectorAll('button') ?? [])].find(
    (button) => button.textContent === pressed.textContent,
  );
  same?.focus({ preventScroll: true });
  return same !== undefined;
}

/**
 * What a button takes whose press removes its own row, or that something else may come to stand
 * under: the press, once for each gesture. The row that takes the place stands where the press was,
 * with the keyboard on the same button (`keyboardToNeighbourOf`), and when the last row leaves, the
 * button under the list moves up under the pointer. The second click of a double click or of two
 * quick taps, and a key that is held down and repeats, would press that one as well. Neither does
 * anything here: not `act`, and not what the button does of itself, such as sending its form. A
 * press of its own, a moment later, works as ever. `act` is handed the button that was pressed; a
 * button that sends its form needs none.
 *
 * Which to use: this one on every button that can be pressed twice in one gesture, where the
 * second press would land on the same button or on what comes to stand in its place on the page.
 * Where the press takes away the very surface the button stands on, as a sheet's answer does, the
 * second click lands on the page under it, which this button never sees: that button uses this one
 * for a held key, and `restOfGestureGoesNowhere` as it acts, for the click.
 */
export const oncePerGesture = (act?: (pressed: HTMLElement) => void) => ({
  // A browser counts the clicks of one gesture: the second of a double click or tap is 2. A click
  // from the keyboard counts none.
  onClick: (event: MouseEvent<HTMLElement>) => {
    if (event.detail > 1) event.preventDefault();
    else act?.(event.currentTarget);
  },
  // Enter held down presses a button again with every repeat: a repeat presses nothing.
  onKeyDown: (event: KeyboardEvent) => {
    if (event.repeat) event.preventDefault();
  },
});

/** How long after a click the browser may still count the next one as the same gesture's. */
const gestureTime = 600;

/**
 * For a press that takes away the control that was pressed and all around it, as a sheet's answer
 * does: the rest of that gesture presses nothing anywhere. The second click of a double click or
 * of two quick taps would land on whatever stood under the sheet, a link or another row's button;
 * here it is let go of. A press of its own, a moment later, works as ever.
 *
 * Which to use: only for such a press, called as it acts, beside `oncePerGesture` on the same
 * button, which keeps a held key from pressing it again. Everywhere else `oncePerGesture` alone:
 * this one lets go of every second click on the page for a moment, which is right only when the
 * place that was pressed is gone.
 */
export function restOfGestureGoesNowhere(): void {
  const rest = (event: globalThis.MouseEvent) => {
    if (event.detail < 2) return;
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener('click', rest, { capture: true });
  setTimeout(() => {
    window.removeEventListener('click', rest, { capture: true });
  }, gestureTime);
}
