import type { ComponentProps } from 'react';

const shape =
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-8 rounded-control border px-24 text-body whitespace-nowrap ease-brand select-none motion-safe:transition motion-safe:duration-fast motion-safe:enabled:active:scale-pressed disabled:cursor-not-allowed aria-busy:cursor-progress';

// A press darkens or lightens the control as well as scaling it, so it answers with motion off too.
const variants = {
  primary:
    'border-transparent bg-ink text-surface enabled:hover:bg-ink-hover enabled:active:bg-ink-soft disabled:bg-line disabled:text-ink-soft',
  secondary:
    'border-line-strong bg-surface text-ink enabled:hover:bg-line enabled:active:border-ink disabled:border-line disabled:text-ink-soft',
  quiet:
    'border-transparent text-ink enabled:hover:bg-line enabled:active:border-ink disabled:text-ink-soft',
};

// The look is the component's: there is no `className` to change it with.
interface ButtonProps extends Omit<ComponentProps<'button'>, 'className'> {
  /** Primary is the one main action of a screen. Secondary stands beside it. Quiet is text only. */
  variant?: keyof typeof variants;
  /** 44 pixels high instead of 52, for rows of controls. */
  dense?: boolean;
  /** The action is under way: a spinner shows, and a further press does nothing. */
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
      className={`${shape} ${dense ? 'h-control-dense' : 'h-control'} ${variants[variant]}`}
      {...rest}
    >
      {loading && (
        <span
          aria-hidden
          className="size-16 rounded-control border-2 border-current border-r-transparent motion-safe:animate-spin"
        />
      )}
      {children}
    </button>
  );
}
