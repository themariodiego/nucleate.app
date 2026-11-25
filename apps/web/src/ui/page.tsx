import type { ReactNode } from 'react';
import { Logo } from './logo';

/**
 * A screen of cards under the logo, from the top of the window, in a column as wide as a form: for
 * a screen that is longer than one card, so that nothing above what grows moves when it does. The
 * space under the cards is the room a toast takes.
 */
export function Page({ busy = false, children }: { busy?: boolean; children: ReactNode }) {
  return (
    <main
      aria-busy={busy || undefined}
      className="flex min-h-dvh flex-col items-center gap-16 px-16 pb-96"
    >
      <Logo />
      <div className="grid w-full max-w-form grid-cols-1 gap-16">{children}</div>
    </main>
  );
}
