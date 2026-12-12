import { useId, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';

const look =
  'w-full min-w-0 rounded-field border bg-surface px-16 text-body text-ink ease-brand motion-safe:transition motion-safe:duration-fast disabled:cursor-not-allowed disabled:border-line disabled:bg-canvas disabled:text-ink-soft';
const edges = {
  // The keyboard's black wins over the pointer's grey when a field has both.
  fine: 'border-line-strong enabled:hover:border-ink-soft enabled:focus-visible:border-ink',
  // An error keeps its red edge under the pointer and the keyboard: the ring shows where the keyboard is.
  wrong: 'border-red-ink',
};

interface Noted {
  /** Always shown, above the control. */
  label: string;
  /** One line of help under the control. */
  hint?: string | undefined;
  /** A sentence that says what is wrong and what to do. It takes the hint's place, and is read out when it is drawn. */
  error?: string | undefined;
  /** Which error this is, as whoever shows it counts them: with a new number the same sentence is read out again. */
  errorNumber?: number | undefined;
  /**
   * Keeps the room of two lines under the control on a phone, where a sentence may take one line
   * or two. A narrow form column can need the same room at every viewport width ('always'). With
   * 'line' the room of one line is kept also while nothing is said there: for a field with no
   * hint, in a card that must not move when its error comes.
   */
  steady?: boolean | 'always' | 'line' | undefined;
}

/** A typed control under its label, with its hint or its error under it: what a field of either kind is made of. */
function Labelled({
  id,
  label,
  hint,
  error,
  errorNumber,
  steady = false,
  children,
}: Noted & { id: string; children: ReactNode }) {
  const room =
    steady === 'always' ? 'min-h-two-lines' : steady === true ? 'max-sm:min-h-two-lines' : '';
  return (
    <div data-field className="grid gap-8">
      <label htmlFor={id} className="text-body-sm">
        {label}
      </label>
      {children}
      {/* An error is an alert: a screen reader says it when its line is drawn, wherever the
          keyboard is. The line is a new one whenever the error or its number changes (its key),
          and not otherwise: the same sentence under the same number is said once. */}
      {error ? (
        <p
          key={`${error} ${errorNumber}`}
          id={`${id}-note`}
          role="alert"
          className={`text-body-sm text-red-ink ${room}`}
        >
          {error}
        </p>
      ) : hint ? (
        <p key="hint" id={`${id}-note`} className={`text-body-sm text-ink-soft ${room}`}>
          {hint}
        </p>
      ) : (
        steady === 'line' && (
          <p key="room" aria-hidden className="text-body-sm">
            {' '}
          </p>
        )
      )}
    </div>
  );
}

/** What a control is told of its label's notes: that it is wrong, and where its hint or error stands. */
const noted = (id: string, { hint, error }: Noted) => ({
  id,
  'aria-invalid': error ? true : undefined,
  'aria-describedby': (error ?? hint) ? `${id}-note` : undefined,
  className: `${look} ${error ? edges.wrong : edges.fine}`,
});

type Own<Control extends 'input' | 'textarea'> = Noted &
  Omit<ComponentProps<Control>, 'id' | 'aria-describedby' | 'className'>;

/** One line of typed text with its label, and its hint or its error under it. */
export function Field({ label, hint, error, errorNumber, steady, ...rest }: Own<'input'>) {
  const notes = { label, hint, error, errorNumber, steady };
  const { className, ...told } = noted(useId(), notes);
  return (
    <Labelled {...notes} id={told.id}>
      <input {...told} className={`h-control text-ellipsis ${className}`} {...rest} />
    </Labelled>
  );
}

/**
 * For a `TextArea` of one line, whose words are one line though its field may show them on
 * several: Enter in it breaks no line and presses the form's primary button, as in every field
 * of one line. Once for each press: Enter held down, or still down from the button that brought
 * the field, sends nothing more.
 */
export function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
  event.preventDefault();
  if (!event.repeat) event.currentTarget.form?.requestSubmit();
}

/**
 * Typed text that may take several lines, set in the line height long text is read in: a field of
 * three lines for a few sentences, such as what done looks like, or with `lines={1}` a field as
 * high as any, for one line of words that may be long, such as a task's title, which is then shown
 * whole and never cut at the field's edge. It grows with what is typed where the browser can size
 * a field by its content; where it cannot, its writer drags it taller.
 */
export function TextArea({
  label,
  hint,
  error,
  errorNumber,
  steady,
  lines = 3,
  ...rest
}: Own<'textarea'> & { lines?: 1 | 3 }) {
  const notes = { label, hint, error, errorNumber, steady };
  const { className, ...told } = noted(useId(), notes);
  return (
    <Labelled {...notes} id={told.id}>
      <textarea
        // The least height is the class's, in every browser: the rows only say how much is shown
        // where a browser cannot size a field by its content.
        rows={lines === 1 ? 1 : 2}
        {...told}
        className={`block field-sizing-content resize-y py-12 leading-reading ${lines === 1 ? 'min-h-control' : 'min-h-96'} ${className}`}
        {...rest}
      />
    </Labelled>
  );
}
