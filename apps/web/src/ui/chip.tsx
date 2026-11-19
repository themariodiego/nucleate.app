import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Icon } from './icon';

const shape =
  'inline-flex h-control-dense shrink-0 cursor-pointer items-center gap-8 rounded-control border px-16 text-body-sm whitespace-nowrap ease-brand select-none motion-safe:transition motion-safe:duration-fast motion-safe:enabled:active:scale-pressed disabled:cursor-not-allowed disabled:text-ink-soft';
// Switched off, a chip still shows which way it was switched.
const unselected =
  'border-line-strong bg-surface text-ink enabled:hover:bg-line enabled:active:border-ink enabled:active:bg-line disabled:border-line';
const chosen =
  'border-transparent bg-ink text-surface enabled:hover:bg-ink-hover enabled:active:bg-ink-soft disabled:bg-line';

interface ChipProps extends Omit<ComponentProps<'button'>, 'type' | 'className'> {
  icon: LucideIcon;
  /** Whether this filter is on. Said to assistive technology as a pressed button. */
  selected?: boolean;
}

/**
 * A pill with a line icon and a label that switches one filter on or off. It is a control. A label
 * that cannot be pressed, such as the team on a board card, is a tag: another component, which
 * arrives with the first story that needs it.
 */
export function Chip({ icon, selected = false, children, ...rest }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`${shape} ${selected ? chosen : unselected}`}
      {...rest}
    >
      <Icon icon={icon} />
      {children}
    </button>
  );
}
