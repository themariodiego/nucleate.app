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
    // A balanced 3-row grid keeps the logo and card in the same vertical centre whether or not a
    // quiet footer link sits below the card. The bottom padding leaves room for a toast.
    <main
      aria-busy={busy || undefined}
      className={`grid-rows-centred grid min-h-dvh grid-cols-1 justify-items-center px-16 pb-96 ${tall ? 'short:pt-8' : ''}`}
    >
      <div className="row-start-2 flex w-full max-w-form flex-col items-center gap-16">
        {tall ? (
          <div className="short:hidden">
            <Logo />
          </div>
        ) : (
          <Logo />
        )}
        <Card className="w-full">
          {children}
          {/* A screen reader hears that the card is on its way. Nothing is drawn for it. */}
          {busy && <p className="sr-only">{text.load.waiting}</p>}
        </Card>
      </div>
      {footer && (
        <div className="row-start-3 grid w-full max-w-form self-start pt-16">{footer}</div>
      )}
    </main>
  );
}
