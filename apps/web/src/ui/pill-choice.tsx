import { Check } from 'lucide-react';
import { useId } from 'react';

// The radio button is the pill itself, drawn by the app: white with the edge of a control, and
// black when it is the one chosen, like a chip. So the keyboard's ring is the browser's own, around
// the pill, and the pill is the size of a target.
const pill =
  'peer absolute inset-0 size-full cursor-pointer appearance-none rounded-control border border-line-strong bg-surface ease-brand checked:border-transparent checked:bg-ink hover:bg-line checked:hover:bg-ink-hover motion-safe:transition motion-safe:duration-fast';

export interface PillChoiceProps<Value extends string> {
  /** Always shown, above the pills. */
  label: string;
  /** One line of help under them, where there is something to say that the label does not. */
  hint?: string;
  name: string;
  /** The one chosen, as a form holds it. */
  value: string;
  /**
   * Each choice with its name, in the order they are offered. `fill` is the class that fills a
   * disc before the name, for a choice that is a colour.
   */
  options: Record<Value, { name: string; fill?: string }>;
  /**
   * The pills stand two by two, each as wide as its column, lined up as one control: for choices
   * of one kind and about one length, such as a session's lengths. Otherwise each is as wide as
   * its name, in a row that wraps.
   */
  even?: boolean;
  onChange: (value: Value) => void;
}

/**
 * One of a few choices that are all seen at once, each a pill with its name: the length of a
 * session, a chapter's colour. They are the browser's own radio buttons: Tab reaches the chosen
 * one and the arrow keys move among them. The chosen one is black, and carries a mark that is no
 * colour, for a theme that takes the fills away: a tick on its disc where it has one, and
 * otherwise its name underlined there, as a chosen chip's is.
 */
export function PillChoice<Value extends string>({
  label,
  hint,
  name,
  value,
  options,
  even = false,
  onChange,
}: PillChoiceProps<Value>) {
  const [labelId, note] = [useId(), useId()];
  const offered = Object.entries(options) as [Value, { name: string; fill?: string }][];
  return (
    <div className="grid grid-cols-1 gap-8">
      <p id={labelId} className="text-body-sm">
        {label}
      </p>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={hint ? note : undefined}
        className={even ? 'grid grid-cols-2 gap-8' : 'flex flex-wrap gap-8'}
      >
        {offered.map(([choice, { name: words, fill }]) => (
          <label
            key={choice}
            className={`group relative inline-flex h-control-dense items-center gap-8 px-16 text-body-sm select-none has-[:checked]:text-surface ${even ? 'justify-center' : ''}`}
          >
            <input
              type="radio"
              name={name}
              value={choice}
              checked={value === choice}
              onChange={() => {
                onChange(choice);
              }}
              className={pill}
            />
            {/* Over the pill, and no target of their own: a press on them is a press on the pill. */}
            {fill && (
              <span
                aria-hidden
                className={`pointer-events-none relative flex size-16 items-center justify-center rounded-control text-ink ${fill}`}
              >
                <Check className="hidden size-12 group-has-[:checked]:block" strokeWidth={3} />
              </span>
            )}
            <span
              className={`pointer-events-none relative ${fill ? '' : 'forced-colors:group-has-[:checked]:underline forced-colors:group-has-[:checked]:decoration-2'}`}
            >
              {words}
            </span>
          </label>
        ))}
      </div>
      {hint && (
        <p id={note} className="text-body-sm text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  );
}
