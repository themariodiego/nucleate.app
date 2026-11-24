import { useId } from 'react';
import { Select } from './select';

/** A choice from the browser's own menu, with its label above it and a line of help under it. */
export function Choice<Value extends string>({
  label,
  hint,
  ...rest
}: {
  label: string;
  hint: string;
  name: string;
  value: Value;
  options: Record<Value, string>;
  onChange: (value: Value) => void;
}) {
  const [id, note] = [useId(), useId()];
  return (
    <div className="grid grid-cols-1 gap-8">
      <label htmlFor={id} className="text-body-sm">
        {label}
      </label>
      <Select
        id={id}
        label={label}
        aria-describedby={note}
        name={rest.name}
        value={rest.value}
        options={rest.options}
        onChange={(event) => {
          rest.onChange(event.target.value as Value);
        }}
      />
      {/* A hint can hold an address, which breaks inside the card. */}
      <p id={note} className="text-body-sm break-words text-ink-soft">
        {hint}
      </p>
    </div>
  );
}
