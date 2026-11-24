import { Check } from 'lucide-react';
import { useId } from 'react';

// The radio button is the pill itself, drawn by the app: white with the edge of a control, and
// black when it is the one chosen, like a chip. So the keyboard's ring is the browser's own, around
// the pill, and the pill is the size of a target.
const pill =
  'peer absolute inset-0 size-full cursor-pointer appearance-none rounded-control border border-line-strong bg-surface ease-brand checked:border-transparent checked:bg-ink hover:bg-line checked:hover:bg-ink-hover motion-safe:transition motion-safe:duration-fast';

interface ColourChoiceProps<Value extends string> {
  /** Always shown, above the pills. */
  label: string;
  /** One line of help under them. */
  hint: string;
  name: string;
  /** The colour chosen, as a form holds it. */
  value: string;
  /** Each colour with its name and the class that fills its disc, in the order they are offered. */
  options: Record<Value, { name: string; fill: string }>;
  onChange: (value: Value) => void;
}

/**
 * One of a few colours: each a pill with a disc of the colour and its name, so that colour never
 * carries the choice alone. They are the browser's own radio buttons: Tab reaches the chosen one
 * and the arrow keys move among them. The chosen one's disc carries a tick, a mark that is no
 * colour: a theme that takes the fills away, the pill's black and the disc's colour with it,
 * leaves the tick.
 */
export function ColourChoice<Value extends string>({
  label,
  hint,
  name,
  value,
  options,
  onChange,
}: ColourChoiceProps<Value>) {
  const [labelId, note] = [useId(), useId()];
  const offered = Object.entries(options) as [Value, { name: string; fill: string }][];
  return (
    <div className="grid grid-cols-1 gap-8">
      <p id={labelId} className="text-body-sm">
        {label}
      </p>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={note}
        className="flex flex-wrap gap-8"
      >
        {offered.map(([colour, { name: words, fill }]) => (
          <label
            key={colour}
            className="group relative inline-flex h-control-dense items-center gap-8 px-16 text-body-sm select-none has-[:checked]:text-surface"
          >
            <input
              type="radio"
              name={name}
              value={colour}
              checked={value === colour}
              onChange={() => {
                onChange(colour);
              }}
              className={pill}
            />
            {/* Over the pill, and no target of their own: a press on them is a press on the pill. */}
            <span
              aria-hidden
              className={`pointer-events-none relative flex size-16 items-center justify-center rounded-control text-ink ${fill}`}
            >
              <Check className="hidden size-12 group-has-[:checked]:block" strokeWidth={3} />
            </span>
            <span className="pointer-events-none relative">{words}</span>
          </label>
        ))}
      </div>
      <p id={note} className="text-body-sm text-ink-soft">
        {hint}
      </p>
    </div>
  );
}
