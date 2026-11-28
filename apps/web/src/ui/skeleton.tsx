/**
 * Words that are on their way, as a grey bar along each line they will take. The words are the
 * screen's own, in their own type, so the bars take exactly their room. Nobody reads them here: they
 * are invisible, and a skeleton is hidden from screen readers.
 */
export function Bar({ children }: { children: string }) {
  return (
    <span className="rounded-field bg-line box-decoration-clone">
      <span className="invisible">{children}</span>
    </span>
  );
}

/**
 * What a form's skeleton is made of (docs/DESIGN.md, section 4): the form's own layout, with a
 * grey bar along each line of its words and a grey block for each control. The words are the
 * form's own, so each bar and block takes exactly the room of what replaces it, at every width.
 */

/** Words on their way: a grey bar along each line they will take, in their own type and room. */
export const waitingLine = (said: string, type = 'text-body-sm') => (
  <p className={type}>
    <Bar>{said}</Bar>
  </p>
);

/** A control on its way: a grey block of its height and corners. */
export const waitingBlock = (shape: string) => <div className={`${shape} bg-line`} />;

/** A quiet button on its way: a grey pill of a button's height, as wide as its own words and in the middle, where a quiet button's words are. */
export const waitingButton = (said: string) => (
  <div className="inline-flex h-control items-center justify-self-center rounded-control bg-line px-24 text-body">
    <span className="invisible">{said}</span>
  </div>
);
