import type { ComponentProps } from 'react';

const shape =
  'relative inline-flex cursor-pointer items-center justify-center rounded-control border px-24 text-body ease-brand select-none motion-safe:transition motion-safe:duration-fast unavailable:cursor-not-allowed';

// How each kind looks, and how it answers the pointer and a press. A press changes the fill as well
// as the scale, so it answers with motion off too, and from the keyboard, where nothing hovers first.
const variants = {
  primary: {
    look: 'border-transparent bg-ink text-surface unavailable:bg-line unavailable:text-ink-soft',
    answers: 'enabled:hover:bg-ink-hover enabled:active:bg-ink-soft',
  },
  secondary: {
    look: 'border-line-strong bg-surface text-ink unavailable:border-line unavailable:text-ink-soft',
    answers: 'enabled:hover:bg-line enabled:active:border-ink enabled:active:bg-line',
  },
  quiet: {
    look: 'border-transparent text-ink unavailable:text-ink-soft',
    answers: 'enabled:hover:bg-line enabled:active:border-ink enabled:active:bg-line',
  },
};
const answersAPress = 'motion-safe:enabled:active:scale-pressed';

// The look is the component's: there is no `className` to change it with.
interface ButtonProps extends Omit<ComponentProps<'button'>, 'className'> {
  /** Primary is the one main action of a screen. Secondary stands beside it. Quiet is text only. */
  variant?: keyof typeof variants;
  /** 44 pixels high instead of 52, for rows of controls, or only in short windows (< 664px high). */
  dense?: boolean | 'short';
  /** A chapter or other member-supplied label can take several lines inside its control. */
  wrapLabel?: boolean;
  /** The action is under way: a spinner takes the label's place, and the button keeps still until it is done. */
  loading?: boolean;
}

/** The pill every action is pressed on. A plain button unless `type` says it sends a form. */
export function Button({
  variant = 'primary',
  dense = false,
  wrapLabel = false,
  loading = false,
  type = 'button',
  'aria-disabled': ariaDisabled,
  onClick,
  children,
  ...rest
}: ButtonProps) {
  const { look, answers } = variants[variant];
  const blocked = ariaDisabled === true || ariaDisabled === 'true';
  const interaction = blocked ? '' : `${answers} ${answersAPress}`;
  const height =
    dense === true
      ? wrapLabel
        ? 'min-h-control-dense'
        : 'h-control-dense'
      : dense === 'short'
        ? wrapLabel
          ? 'min-h-control short:min-h-control-dense'
          : 'h-control short:h-control-dense'
        : wrapLabel
          ? 'min-h-control'
          : 'h-control';
  const size = wrapLabel
    ? `${height} max-w-full min-w-0 shrink py-8 whitespace-normal wrap-anywhere`
    : `${height} shrink-0 whitespace-nowrap`;
  return (
    <button
      type={type}
      aria-busy={loading || undefined}
      // Not `disabled`, which would drop the keyboard's focus the moment the action starts.
      aria-disabled={loading || ariaDisabled}
      onClick={(event) => {
        if (loading || blocked) event.preventDefault();
        else onClick?.(event);
      }}
      className={`${shape} ${size} ${look} ${loading ? 'cursor-progress' : interaction}`}
      {...rest}
    >
      {/* The label keeps its place and its name while the spinner shows, so the button keeps its width. */}
      <span
        className={`inline-flex items-center gap-8 ${wrapLabel ? 'max-w-full min-w-0 text-left' : ''} ${loading ? 'opacity-0' : ''}`}
      >
        {children}
      </span>
      {loading && (
        <span
          aria-hidden
          className="absolute inset-0 m-auto size-16 rounded-control border-2 border-current border-r-transparent motion-safe:animate-spin"
        />
      )}
    </button>
  );
}
