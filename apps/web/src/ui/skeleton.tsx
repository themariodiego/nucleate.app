import { Bar } from '../home-screen';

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
