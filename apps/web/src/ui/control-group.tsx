import { useId, type ReactNode } from 'react';

/**
 * One group of controls under what a page says, parted from what is above by a line and, where
 * two groups stand together, named by a small heading, so that a holder's two ways with their
 * task, handing it in and giving it back, and a lead's way with somebody else's, read as groups
 * and not as one long run of controls (story 3.4). It is a group of controls, not a region of the
 * page: a landmark for each would make a task's page three landmarks longer to walk. The heading
 * is a level 2 under a page's title; the components page, whose blocks are level 2, shows one at
 * level 3.
 */
export function ControlGroup({
  title,
  level = 2,
  children,
}: {
  title?: string;
  level?: 2 | 3;
  children: ReactNode;
}) {
  const id = useId();
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <div
      role={title ? 'group' : undefined}
      aria-labelledby={title ? id : undefined}
      className="grid grid-cols-1 justify-items-start gap-16 border-t border-line pt-24"
    >
      {title && (
        <Heading id={id} className="text-body-sm text-ink-soft">
          {title}
        </Heading>
      )}
      {children}
    </div>
  );
}
