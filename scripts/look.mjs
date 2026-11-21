// pnpm look <path> [--as <demo person>]: saves a picture of a screen at phone size and at desktop
// size, for the builder who has just changed it and the reviewer who judges it.
//   pnpm look /                              look/start.phone.png, look/start.desktop.png
//   pnpm look /alpha/home --as alpha.lead    look/alpha-home.alpha.lead.phone.png, and desktop
// The pictures are named by screen and by person, so one person's are not written over another's,
// and are kept in `look/`, which git ignores and no test run clears.
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { NotSignedIn, signInAs } from './lib/demo-sign-in.mjs';
import { appAnswers, startDevServer } from './lib/dev-server.mjs';
import { appOrigin } from './lib/local-settings.mjs';
import { desktop, phone } from './lib/screens.mjs';

const { values, positionals } = parseArgs({
  options: { as: { type: 'string' } },
  allowPositionals: true,
});
const [path] = positionals;
if (!path?.startsWith('/')) {
  process.stderr.write('Usage: pnpm look <path> [--as <demo person>], for example /alpha/home\n');
  process.exit(1);
}

const origin = appOrigin();
const folder = 'look';
const screen = path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'start';
const name = values.as ? `${screen}.${values.as}` : screen;
mkdirSync(folder, { recursive: true });

// The app that is running, or one started for the moment.
const startedHere = (await appAnswers(origin)) ? undefined : await startDevServer();
const browser = await chromium.launch();
try {
  for (const [size, window] of Object.entries({ phone, desktop })) {
    const context = await browser.newContext({ ...window, baseURL: origin });
    if (values.as) await signInAs(context, values.as);
    const page = await context.newPage();
    await page.goto(path, { waitUntil: 'networkidle' });
    const file = `${folder}/${name}.${size}.png`;
    await page.screenshot({ path: file, fullPage: true });
    process.stdout.write(`${file}\n`);
    await context.close();
  }
} catch (error) {
  // A person nobody can be signed in as is the asker's slip, not a fault: the words, and no stack.
  if (!(error instanceof NotSignedIn)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
} finally {
  await browser.close();
  await startedHere?.stop();
}
