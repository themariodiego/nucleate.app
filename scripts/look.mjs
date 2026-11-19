// pnpm look <path> [--as <demo person>]: saves a picture of a screen at phone size and at desktop
// size, for the builder who has just changed it and the reviewer who judges it.
//   pnpm look /                       the sign-in screen
//   pnpm look /alpha/home --as alpha.lead
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { signInAs } from './lib/demo-sign-in.mjs';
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
const folder = 'test-results/look';
const name = path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'start';
mkdirSync(folder, { recursive: true });

// The app that is running, or one started for the moment.
const startedHere = (await appAnswers(origin)) ? undefined : await startDevServer();
const browser = await chromium.launch();
try {
  for (const [size, screen] of Object.entries({ phone, desktop })) {
    const context = await browser.newContext({ ...screen, baseURL: origin });
    if (values.as) await signInAs(context, values.as);
    const page = await context.newPage();
    await page.goto(path, { waitUntil: 'networkidle' });
    const file = `${folder}/${name}.${size}.png`;
    await page.screenshot({ path: file, fullPage: true });
    process.stdout.write(`${file}\n`);
    await context.close();
  }
} finally {
  await browser.close();
  await startedHere?.stop();
}
