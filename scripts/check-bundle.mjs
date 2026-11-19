// Part of pnpm check: fails when the built app is heavier than docs/ENGINEERING.md, section 4, allows.
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const budgets = { shell: 180, route: 60 }; // kilobytes of compressed JavaScript
const client = new URL('../apps/web/dist/client/', import.meta.url);

/** @param {string[]} files */
const compressed = (files) =>
  files.reduce((sum, file) => sum + gzipSync(readFileSync(new URL(file, client))).length / 1024, 0);

// The shell is the JavaScript the first page asks for. Every other file is a route that loads later.
const page = readFileSync(new URL('index.html', client), 'utf8');
const shell = Array.from(page.matchAll(/="\/(assets\/[^"]+\.js)"/g), ([, file = '']) => file);
const routes = readdirSync(new URL('assets/', client))
  .map((file) => `assets/${file}`)
  .filter((file) => file.endsWith('.js') && !shell.includes(file));

const sizes = [
  { name: 'shell', size: compressed(shell), budget: budgets.shell },
  ...routes.map((file) => ({ name: file, size: compressed([file]), budget: budgets.route })),
];
for (const { name, size, budget } of sizes) {
  const verdict = size <= budget ? 'ok     ' : 'too big';
  process.stdout.write(`  ${verdict}  ${name}: ${size.toFixed(1)} KB of ${budget} KB\n`);
}
process.exitCode = sizes.every(({ size, budget }) => size <= budget) ? 0 : 1;
