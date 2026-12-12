import { useId, type Ref } from 'react';
import { Select } from './select';

/**
 * A choice from the browser's own menu, with its label above it and a line of help under it,
 * where there is something to say that the label does not. `ref` is the menu itself, for a form
 * that puts the keyboard on it when a control beside it leaves (story 3.8).
 */
export function Choice<Value extends string>({
  label,
  hint,
  error,
  errorNumber,
  steady = false,
  ref,
  ...rest
}: {
  label: string;
  hint?: string;
  error?: string | undefined;
  errorNumber?: number | undefined;
  ref?: Ref<HTMLSelectElement>;
  /**
   * Keeps the room of two lines under the menu on a phone, as a field does: nothing under it moves
   * when one sentence of help takes another's place.
   */
  steady?: boolean;
  name: string;
  value: Value;
  options: Record<Value, string>;
  onChange: (value: Value) => void;
}) {
  const [id, note] = [useId(), useId()];
  const described = error ?? hint;
  return (
    <div className="grid grid-cols-1 gap-8">
      <label htmlFor={id} className="text-body-sm">
        {label}
      </label>
      <Select
        ref={ref}
        id={id}
        label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={described ? note : undefined}
        name={rest.name}
        value={rest.value}
        options={rest.options}
        onChange={(event) => {
          rest.onChange(event.target.value as Value);
        }}
      />
      {error ? (
        <p
          key={`${error} ${errorNumber}`}
          id={note}
          role="alert"
          className={`text-body-sm break-words text-red-ink ${steady ? 'max-sm:min-h-two-lines' : ''}`}
        >
          {error}
        </p>
      ) : (
        hint && (
          <p
            id={note}
            className={`text-body-sm break-words text-ink-soft ${steady ? 'max-sm:min-h-two-lines' : ''}`}
          >
            {hint}
          </p>
        )
      )}
    </div>
  );
}
