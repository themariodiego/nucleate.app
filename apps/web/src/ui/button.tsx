import type { ComponentProps } from 'react';

const shape =
  'relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-control border px-24 text-body whitespace-nowrap ease-brand select-none motion-safe:transition motion-safe:duration-fast disabled:cursor-not-allowed';

// How each kind looks, and how it answers the pointer and a press. A press changes the fill as well
// as the scale, so it answers with motion off too, and from the keyboard, where nothing hovers first.
const variants = {
  primary: {
    look: 'border-transparent bg-ink text-surface disabled:bg-line disabled:text-ink-soft',
    answers: 'enabled:hover:bg-ink-hover enabled:active:bg-ink-soft',
  },
  secondary: {
    look: 'border-line-strong bg-surface text-ink disabled:border-line disabled:text-ink-soft',
    answers: 'enabled:hover:bg-line enabled:active:border-ink enabled:active:bg-line',
  },
  quiet: {
    look: 'border-transparent text-ink disabled:text-ink-soft',
    answers: 'enabled:hover:bg-line enabled:active:border-ink enabled:active:bg-line',
  },
};
const answersAPress = 'motion-safe:enabled:active:scale-pressed';

// The look is the component's: there is no `className` to change it with.
interface ButtonProps extends Omit<ComponentProps<'button'>, 'className'> {
  /** Primary is the one main action of a screen. Secondary stands beside it. Quiet is text only. */
  variant?: keyof typeof variants;
  /** 44 pixels high instead of 52, for rows of controls. */
  dense?: boolean;
  /** The action is under way: a spinner takes the label's place, and the button keeps still until it is done. */
  loading?: boolean;
}

/** The pill every action is pressed on. A plain button unless `type` says it sends a form. */
export function Button({
  variant = 'primary',
  dense = false,
  loading = false,
  type = 'button',
  onClick,
  children,
  ...rest
}: ButtonProps) {
  const { look, answers } = variants[variant];
  return (
    <button
      type={type}
      aria-busy={loading || undefined}
      // Not `disabled`, which would drop the keyboard's focus the moment the action starts.
      aria-disabled={loading || undefined}
      onClick={(event) => {
        if (loading) event.preventDefault();
        else onClick?.(event);
      }}
      className={`${shape} ${dense ? 'h-control-dense' : 'h-control'} ${look} ${loading ? 'cursor-progress' : `${answers} ${answersAPress}`}`}
      {...rest}
    >
      {/* The label keeps its place and its name while the spinner shows, so the button keeps its width. */}
      <span className={`inline-flex items-center gap-8 ${loading ? 'opacity-0' : ''}`}>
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
