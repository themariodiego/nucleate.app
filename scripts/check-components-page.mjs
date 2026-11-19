// Part of pnpm check: the components page is for the local app and the preview only. `pnpm build`
// builds for no named environment, as a production build without its name would, so what it made
// must not carry the page: not its code, not its address. See scripts/lib/build-switches.mjs.
import { readFileSync, readdirSync } from 'node:fs';

const client = new URL('../apps/web/dist/client/', import.meta.url);
const marks = ['components-page', '/components'];

const files = readdirSync(client, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => new URL(`${entry.parentPath}/${entry.name}`, 'file://'));
const carrying = files.filter((file) => {
  const contents = readFileSync(file, 'utf8');
  return marks.some((mark) => file.pathname.includes(mark) || contents.includes(mark));
});

if (carrying.length === 0) {
  process.stdout.write(`  ok       no components page in the ${files.length} files of the build\n`);
} else {
  for (const file of carrying) {
    process.stdout.write(`  found    the components page in ${file.pathname}\n`);
  }
  process.exitCode = 1;
}
