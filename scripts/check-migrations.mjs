// pnpm db:check: the migrations run on an empty database, and they hold every change to the schema.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const migrations = new URL('../apps/worker/migrations/', import.meta.url);
const files = () => readdirSync(migrations, { recursive: true }).map(String);

/** Runs one of the Worker's commands and says whether it ended well. Its output is its own. */
const worker = (/** @type {string[]} */ ...command) =>
  spawnSync('pnpm', ['--filter', '@nucleate/worker', ...command], {
    stdio: ['ignore', 'inherit', 'inherit'],
  }).status === 0;

// A database nobody has used: the one `pnpm dev` keeps may be ahead of a fresh one.
const empty = mkdtempSync(join(tmpdir(), 'nucleate-empty-database-'));
const applied = worker('db:migrate', '--persist-to', empty);
rmSync(empty, { recursive: true, force: true });
if (!applied) {
  process.stderr.write('\nThe migrations did not run on an empty database. See above.\n');
  process.exit(1);
}

// Generating migrations writes a new one only when the schema has a change that none of them holds.
const before = files();
if (!worker('db:generate')) {
  process.stderr.write('\nThe schema could not be compared with the migrations. See above.\n');
  process.exit(1);
}
const written = files().filter((file) => !before.includes(file));
if (written.length > 0) {
  process.stderr.write(
    `\nThe schema had a change that no migration held. It has been written now:\n` +
      written.map((file) => `  apps/worker/migrations/${file}\n`).join('') +
      'Read it, commit it with the change to the schema, and run `pnpm db:check` again.\n',
  );
  process.exit(1);
}
process.stdout.write('\nThe migrations run on an empty database and match the schema.\n');
