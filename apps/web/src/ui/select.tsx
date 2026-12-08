import type { ComponentProps } from 'react';

const shape =
  'h-control-dense min-w-0 cursor-pointer truncate rounded-field border border-line-strong bg-surface px-8 text-body text-ink ease-brand enabled:hover:border-ink-soft enabled:focus-visible:border-ink motion-safe:transition motion-safe:duration-fast disabled:cursor-not-allowed disabled:border-line disabled:bg-canvas disabled:text-ink-soft';

interface SelectProps<Value extends string> extends Omit<
  ComponentProps<'select'>,
  'className' | 'children' | 'aria-label'
> {
  /** What is chosen here and for what, said to assistive technology: in a row, the row shows the rest. */
  label: string;
  /** Each choice with the words it is offered in, in the order they are offered. */
  options: Record<Value, string>;
}

/**
 * One of a few choices in a row of a list, such as a person's role: the browser's own menu, which
 * every phone and keyboard already knows, in the shape, the type and the states of a field. (A
 * control set smaller than 16 pixels makes a phone's browser zoom the page when it takes focus.)
 */
export function Select<Value extends string>({ label, options, ...rest }: SelectProps<Value>) {
  return (
    <select aria-label={label} className={shape} {...rest}>
      {Object.entries<string>(options).map(([value, words]) => (
        <option key={value} value={value}>
          {words}
        </option>
      ))}
    </select>
  );
}
