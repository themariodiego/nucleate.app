// The brand's symbol, from its vector file as it is, drawn as a picture as the logotype is
// (`logo.tsx` says why). This is the only import of the file. The build reads it whole first, and
// stops at one that holds more than a brand drawing (vite.config.ts).
import symbol from '../../../../brand/nucleate/Nucleate-Symbol-RGB-Positive.svg?inline';

/**
 * The Nucleate symbol, black, at the top of the rail. It stands alone there: the brand allows the
 * symbol beside anything but the full logotype, which a screen with the rail does not show. It
 * brings clear space of its own height on every side. It is decoration: the page's title names
 * the app.
 */
export function Symbol() {
  return (
    <div className="p-24">
      <img src={symbol} alt="" width={206} height={122} decoding="sync" className="h-24 w-auto" />
    </div>
  );
}
