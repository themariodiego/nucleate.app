/**
 * A label that cannot be pressed, such as the team on a board card: its words in a box of their
 * own, on the quiet fill. It is no control and takes no keyboard: what switches something on or
 * off is a chip.
 *
 * A tag is one line high, whatever its label is made of. A label too long for the room the tag is
 * given is cut with an ellipsis inside the tag, so that the box ends where the label is shown to
 * end and nothing of the label is drawn outside it. The label keeps its own direction of writing,
 * which changes nothing around the tag.
 *
 * Its edge is a line in the fill's own colour, inside the box, so that it takes no room and is not
 * seen: a contrast theme, which takes every fill away, draws that line in a colour of its own,
 * and the tag is still a box there.
 */
export function Tag({ children }: { children: string }) {
  return (
    <span
      dir="auto"
      className="inline-block max-w-full min-w-0 truncate rounded-control bg-line px-8 py-4 text-body-sm text-ink outline-1 -outline-offset-1 outline-line outline-solid"
    >
      {children}
    </span>
  );
}
