// pnpm seed: resets the demo chapters Alpha and Beta.
import { appForTheMoment } from './lib/dev-server.mjs';
import { readSettings } from './lib/local-settings.mjs';

const token = readSettings().SEED_TOKEN;
if (!token) {
  process.stderr.write('There are no local settings yet. Run `pnpm app:setup` first.\n');
  process.exit(1);
}

const { origin, stop } = await appForTheMoment('the demo data was not reset');
try {
  const headers = { Authorization: `Bearer ${token}` };
  const response = await fetch(`${origin}/api/demo/reset`, { method: 'POST', headers });
  if (response.ok) {
    process.stdout.write(`Demo data reset. Chapters Alpha and Beta are loaded at ${origin}.\n`);
  } else {
    process.stderr.write(
      `The app at ${origin} refused to reset the demo data (status ${response.status}).\n` +
        'Run `pnpm app:setup`, and check that no other checkout is running on this address.\n',
    );
    process.exitCode = 1;
  }
} finally {
  await stop();
}
