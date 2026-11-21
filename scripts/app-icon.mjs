// node scripts/app-icon.mjs
// Makes the app's icon from the brand's symbol, in place of the files that are there
// (scripts/lib/app-icon.mjs says how it looks and why). Run it when the brand's file changes: a
// test holds the drawing in the repository to what this makes, and a browser test holds the
// bitmaps to the drawing. Needs Chromium, as the browser tests do.
import { served, written } from './lib/app-icon.mjs';

for (const name of await written()) {
  process.stdout.write(`  wrote ${new URL(name, served).pathname}\n`);
}
