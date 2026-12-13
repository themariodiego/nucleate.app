import type { ReactNode } from 'react';
import { Card } from './card';
import { text } from '../text';
import { Logo } from './logo';

/**
 * A screen that is one card: the logo above it, both in the middle of the window.
 *
 * `tall` is for a card that holds a decision at its foot and, with the logo above it, does not
 * fit the window of a small phone. In a short window such a screen is drawn without the logo and
 * begins at the top, so that what is decided on is on screen with what was read. The type and
 * the controls keep their size.
 */
export function Centred({
  busy = false,
  tall = false,
  footer,
  children,
}: {
  busy?: boolean;
  tall?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    // The space under the card is the room a toast takes: in a short window the card scrolls clear of it.
    <main
      aria-busy={busy || undefined}
      className={`flex min-h-dvh flex-col items-center justify-center gap-16 px-16 pb-96 ${tall ? 'short:pt-8' : ''}`}
    >
      {tall ? (
        <div className="short:hidden">
          <Logo />
        </div>
      ) : (
        <Logo />
      )}
      <Card className="w-full max-w-form">
        {children}
        {/* A screen reader hears that the card is on its way. Nothing is drawn for it. */}
        {busy && <p className="sr-only">{text.load.waiting}</p>}
      </Card>
      {footer && <div className="grid w-full max-w-form">{footer}</div>}
    </main>
  );
}
