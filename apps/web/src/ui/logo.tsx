// Inlined: the logotype arrives with the script, so it is drawn with the screen and never a request
// behind it. It costs the shell 9 KB compressed, until the brand kit's vector file replaces the PNG.
// This is the only import of the picture: a second one elsewhere would bring that request back.
import logotype from '../../../../brand/nucleate/nucleate-logo-black.png?inline';
import { text } from '../text';

/**
 * The Nucleate logotype, black, for light backgrounds. It brings its own clear space, its height on
 * every side as the brand asks, so nothing can be set closer to it than that.
 */
export function Logo() {
  return (
    <div className="p-32">
      <img
        src={logotype}
        alt={text.logo}
        width={727}
        height={101}
        decoding="sync" // drawn in the same frame as what is around it, not when the browser gets round to it
        className="h-32 w-auto max-w-none"
      />
    </div>
  );
}
