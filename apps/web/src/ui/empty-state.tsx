import type { ReactNode } from 'react';

/**
 * What a list or a place says while it holds nothing: a small still cluster of spheres, one line on
 * what will appear here, and the button for a first step, where it is not on the screen already.
 * The spheres are decoration and hidden from screen readers.
 */
export function EmptyState({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-12 py-8 text-center">
      <div aria-hidden className="flex items-end">
        <span className="size-24 rounded-control bg-accent-tint" />
        <span className="-ml-8 size-32 rounded-control bg-blue-tint mix-blend-multiply" />
        <span className="-ml-4 size-16 rounded-control bg-purple-tint mix-blend-multiply" />
      </div>
      {/* Lines of about one length: a centred line never leaves one word alone under it. A word
          longer than the card, such as a pasted address echoed back, breaks inside it. */}
      <p className="text-body-sm text-balance wrap-anywhere text-ink-soft">{children}</p>
      {action}
    </div>
  );
}
