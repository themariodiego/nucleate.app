import type { ReactNode } from 'react';
import { Card } from './card';
import { Logo } from './logo';

/** A screen that is one short card: the logo above it, both in the middle of the window. */
export function Centred({ busy = false, children }: { busy?: boolean; children: ReactNode }) {
  return (
    // The space under the card is the room a toast takes: in a short window the card scrolls clear of it.
    <main
      aria-busy={busy || undefined}
      className="flex min-h-dvh flex-col items-center justify-center gap-16 px-16 pb-96"
    >
      <Logo />
      <Card className="w-full max-w-form">{children}</Card>
    </main>
  );
}
