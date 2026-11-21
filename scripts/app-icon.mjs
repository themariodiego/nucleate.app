// node scripts/app-icon.mjs
// Makes the app's icon from the brand's logotype, in place of the files that are there
// (scripts/lib/app-icon.mjs says how it looks and why). Run it when the brand's file changes: a
// test holds the files in the repository to what this makes. Needs ffmpeg.
import { written } from './lib/app-icon.mjs';

for (const file of written()) process.stdout.write(`  wrote ${file}\n`);
