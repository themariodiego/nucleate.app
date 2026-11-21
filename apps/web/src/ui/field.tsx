import { useId, type ComponentProps } from 'react';

const shape =
  'h-control w-full min-w-0 rounded-field border bg-surface px-16 text-body text-ink text-ellipsis ease-brand motion-safe:transition motion-safe:duration-fast disabled:cursor-not-allowed disabled:border-line disabled:bg-canvas disabled:text-ink-soft';
const edges = {
  // The keyboard's black wins over the pointer's grey when a field has both.
  fine: 'border-line-strong enabled:hover:border-ink-soft enabled:focus-visible:border-ink',
  // An error keeps its red edge under the pointer and the keyboard: the ring shows where the keyboard is.
  wrong: 'border-red-ink',
};

interface FieldProps extends Omit<
  ComponentProps<'input'>,
  'id' | 'aria-describedby' | 'className'
> {
  /** Always shown, above the input. */
  label: string;
  /** One line of help under the input. */
  hint?: string;
  /** A sentence that says what is wrong and what to do. It takes the hint's place, and is read out when it is drawn. */
  error?: string | undefined;
  /**
   * Keeps the room of two lines under the input on a phone, where a sentence may take one line or
   * two: nothing under the field moves when the hint and an error take each other's place.
   */
  steady?: boolean;
}

/** One line of typed text with its label, and its hint or its error under it. */
export function Field({ label, hint, error, steady = false, ...rest }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  const room = steady ? 'max-sm:min-h-two-lines' : '';
  return (
    <div className="grid gap-8">
      <label htmlFor={id} className="text-body-sm">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className={`${shape} ${error ? edges.wrong : edges.fine}`}
        {...rest}
      />
      {/* An error is an alert, and a line of its own each time it is drawn (its key): a screen
          reader says it then, wherever the keyboard is, and says it again for the next try. */}
      {error ? (
        <p
          key="error"
          id={`${id}-note`}
          role="alert"
          className={`text-body-sm text-red-ink ${room}`}
        >
          {error}
        </p>
      ) : (
        hint && (
          <p key="hint" id={`${id}-note`} className={`text-body-sm text-ink-soft ${room}`}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}
