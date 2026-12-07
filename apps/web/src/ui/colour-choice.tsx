import { PillChoice, type PillChoiceProps } from './pill-choice';

interface ColourChoiceProps<Value extends string> extends PillChoiceProps<Value> {
  /** One line of help under the pills. */
  hint: string;
  /** Each colour with its name and the class that fills its disc, in the order they are offered. */
  options: Record<Value, { name: string; fill: string }>;
}

/**
 * One of a few colours: each a pill with a disc of the colour and its name, so that colour never
 * carries the choice alone (`PillChoice`). The chosen one's disc carries a tick, a mark that is no
 * colour: a theme that takes the fills away, the pill's black and the disc's colour with it,
 * leaves the tick.
 */
export function ColourChoice<Value extends string>(props: ColourChoiceProps<Value>) {
  return <PillChoice {...props} />;
}
