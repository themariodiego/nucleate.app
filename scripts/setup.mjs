// pnpm app:setup: installs, writes local settings and loads demo data. Safe to run again.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { appOrigin, exampleFile, readSettings, settingsFile } from './lib/local-settings.mjs';

/** @param {string} title @param {string} [command] */
function step(title, command = '') {
  process.stdout.write(`\n${title}\n`);
  const [file, ...args] = command.split(' ');
  if (!file) return;
  execFileSync(file, args, {
    cwd: new URL('..', import.meta.url),
    // No input: a step that would stop to ask (Wrangler, before a migration) goes ahead.
    stdio: ['ignore', 'inherit', 'inherit'],
  });
}

try {
  step('Installing packages', 'pnpm install');

  step('Writing local settings');
  // Every name in the example file gets a value: the one already there, a fresh secret, or the default.
  const existing = readSettings();
  const lines = Object.entries(readSettings(exampleFile)).map(([name, fallback]) => {
    const fresh = /_(SECRET|TOKEN)$/.test(name) ? randomBytes(32).toString('hex') : fallback;
    return `${name}=${existing[name] ?? fresh ?? ''}`;
  });
  writeFileSync(settingsFile, `# Written by pnpm app:setup. Never commit.\n${lines.join('\n')}\n`);

  step('Preparing the local directory database', 'pnpm --filter @nucleate/worker db:migrate');
  step('Loading the demo chapters', 'node scripts/seed.mjs');

  process.stdout.write(`\nReady. Start the app with \`pnpm dev\` and open ${appOrigin()}\n`);
} catch {
  // The step that failed has already said why, in its own output above.
  process.stderr.write('\nSetup stopped. `pnpm app:doctor` says what this machine is missing.\n');
  process.exitCode = 1;
}
