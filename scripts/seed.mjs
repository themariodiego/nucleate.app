// pnpm seed: resets the demo chapters Alpha and Beta.
import { appAnswers, DevServerDidNotStart, startDevServer } from './lib/dev-server.mjs';
import { appOrigin, readSettings } from './lib/local-settings.mjs';

const origin = appOrigin();
const token = readSettings().SEED_TOKEN;
if (!token) {
  process.stderr.write('There are no local settings yet. Run `pnpm app:setup` first.\n');
  process.exit(1);
}

/** Starts the app for the moment. If it does not start, says so in plain words and stops. */
async function startApp() {
  try {
    return await startDevServer();
  } catch (error) {
    if (!(error instanceof DevServerDidNotStart)) throw error;
    process.stderr.write(
      `The app did not start at ${origin}, so the demo data was not reset.\n` +
        'Run `pnpm dev` to see why. If another program is using that address, stop it, ' +
        'or set APP_ORIGIN to a free address.\n',
    );
    process.exit(1);
  }
}

// The stores belong to the running app. When it is not running, it is started just for this.
const startedHere = (await appAnswers(origin)) ? undefined : await startApp();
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
  await startedHere?.stop();
}
