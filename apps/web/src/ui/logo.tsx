// The brand's vector file as it is, so the logotype is sharp at any size and on any screen. It is
// inlined: the drawing arrives with the script, in an address of its own (`data:`), so it is drawn
// with the screen and never a request behind it. It costs the shell about 1 KB compressed.
//
// It is drawn as a picture, in an <img>, and never written into the page as markup. A browser
// draws a picture's file shut off from the page: nothing in it can run, fetch anything or be
// reached by the page's styles, and the page's content security policy has only to allow a picture
// carried in the page (`img-src data:`, packages/shared/src/headers.ts). The build reads the file
// whole before it takes it, and stops at one that holds more than a brand drawing (vite.config.ts).
//
// This is the only import of the picture: a second one elsewhere would bring that request back.
import logotype from '../../../../brand/nucleate/Nucleate-Logotype-RGB-Positive.svg?inline';
import { text } from '../text';

/**
 * The Nucleate logotype, black, for light backgrounds. It brings its own clear space, its height on
 * every side as the brand asks, so nothing can be set closer to it than that. Its width and height
 * here are the file's own, 870 by 122: they give the box its proportions, and the class its size.
 */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? 'p-24' : 'p-32'}>
      <img
        src={logotype}
        alt={text.logo}
        width={870}
        height={122}
        decoding="sync" // drawn in the same frame as what is around it, not when the browser gets round to it
        className={compact ? 'h-24 w-auto max-w-none' : 'h-32 w-auto max-w-none'}
      />
    </div>
  );
}
