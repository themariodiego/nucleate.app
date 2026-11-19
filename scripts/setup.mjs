// pnpm app:setup: installs, writes local settings and loads demo data. Safe to run again.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { appOrigin, exampleFile, readSettings, settingsFile } from './lib/local-settings.mjs';

/** @param {string} title @param {string} [command] */
function step(title, command = '') {
  process.stdout.write(`\n${title}\n`);
  const [file, ...args] = command.split(' ');
  if (!file) return;
  const { error, status } = spawnSync(file, args, {
    cwd: new URL('..', import.meta.url),
    // No input: a step that would stop to ask (Wrangler, before a migration) goes ahead.
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (error)
    throw new Error(`\`${file}\` could not be started. Is it installed? (${error.message})`);
  if (status !== 0) throw new Error(`"${title}" failed. Its output above says why.`);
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
} catch (error) {
  // A step that ran and failed has said why in its own output. Anything else says it here.
  process.stderr.write(
    `\nSetup stopped. ${error instanceof Error ? error.message : String(error)}\n` +
      'If something is missing on this machine, `pnpm app:doctor` says what and how to fix it.\n',
  );
  process.exitCode = 1;
}
