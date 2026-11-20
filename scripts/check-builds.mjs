// Part of pnpm check: what is for the local app and the preview only stays out of every other
// build, no build can go to an environment it was not made for, and a build's pages can be drawn
// under the headers they are served with.
//
// The components page, the demo page and the Worker's demo routes are for the local app and the
// preview (scripts/lib/build-switches.mjs). A build for no named environment, as a production
// build without its name would be, must carry none of them: not their code, not their addresses,
// not the demo people. Nor may it say which environment it runs in, least of all `local`.
//
// A check that looks for marks proves nothing once the marks are stale: rename a folder or an
// address and every build passes. So there is a control. The app is first built for the preview,
// and in that build each mark must be found. The control is built first and removed before the
// real build is made, so that the build this check leaves behind, and the note that tells a deploy
// which build to send, are the real one's whenever the check ends, and however.
import { chromium } from '@playwright/test';
import {
  build,
  builtConfig,
  builtFiles,
  refusalToDeployToPreview,
  serveBuild,
} from './lib/builds.mjs';
import { wrangler } from './lib/wrangler.mjs';

/** What a build that carries them has in it, for each part of a build. */
const marks = {
  // The components page and the demo page: the names of their code, and the addresses they use.
  client: ['components-page', '/components', 'demo-door', '/api/demo'],
  // The demo routes: the door of the demo sign-in, and the domain of the demo people's emails.
  // Both are written in the demo module alone. (The Worker's first file names `/api/demo`, and a
  // source map quotes that file whole, so that address would be found in a build without the routes.)
  nucleate_app: ['/session/:person', 'nucleate.test'],
};

/** Each mark with the files of the build that carry it, by the file's name or by what is in it. */
function marksInBuild() {
  const files = builtFiles();
  return Object.entries(marks).flatMap(([part, wanted]) =>
    wanted.map((mark) => ({
      mark,
      in: files
        .filter(({ name }) => name.startsWith(`${part}/`))
        .filter(({ name, contents }) => name.includes(mark) || contents.includes(mark))
        .map(({ name }) => name),
    })),
  );
}

/**
 * Opens pages of the build in a browser, served as Cloudflare would serve them, and answers with
 * everything their content security policy refused. The logo and the orb's grain are pictures
 * carried in the page: a policy that refused those would leave an empty band where the logo is.
 * @param {string[]} paths
 */
async function refusedByThePolicy(paths) {
  const served = await serveBuild('preview');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    /** @type {string[]} */
    const refused = [];
    await page.exposeFunction('refused', (/** @type {string} */ what) => refused.push(what));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (event) => {
        // @ts-expect-error `refused` is the function exposed above
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        window.refused(
          `${event.violatedDirective} refused ${event.blockedURI} on ${location.pathname}`,
        );
      });
    });
    for (const path of paths)
      await page.goto(`${served.origin}${path}`, { waitUntil: 'networkidle' });
    await page.goto(served.origin);
    const logo = page.getByRole('img', { name: 'Nucleate' });
    const drawn = await logo.evaluate(
      (/** @type {HTMLImageElement} */ image) => image.naturalWidth,
    );
    if (drawn === 0) refused.push('the logo is not drawn');
    return refused;
  } finally {
    await browser.close();
    await served.stop();
  }
}

/** @param {'ok' | 'found' | 'blind' | 'wrong' | 'refused'} verdict @param {string} words */
function say(verdict, words) {
  process.stdout.write(`  ${verdict.padEnd(8)} ${words}\n`);
  if (verdict !== 'ok') process.exitCode = 1;
}

// The control: a build for the preview.
build('preview');
const control = builtConfig();
for (const { mark, in: files } of marksInBuild()) {
  if (files.length > 0) continue;
  say(
    'blind',
    `"${mark}" is not in a build for the preview: this check no longer knows what to look for`,
  );
}
const refusal = refusalToDeployToPreview(control);
if (refusal) say('wrong', `a build for the preview could not be deployed to it: ${refusal}`);
// Wrangler itself must refuse to send this build anywhere else. A dry run: nothing is sent.
const elsewhere = wrangler(['deploy', '--dry-run', '--env', 'elsewhere', '--cwd', '../web'], {
  quiet: true,
});
if (elsewhere.ok || !elsewhere.output.includes('does not match the target environment "preview"')) {
  say('wrong', `Wrangler did not refuse a build for the preview to another environment`);
}

for (const what of await refusedByThePolicy(['/', '/demo', '/components'])) {
  say('refused', `the content security policy of the pages: ${what}`);
}

// The real build, in the control's place.
build();
const real = builtConfig();
for (const { mark, in: files } of marksInBuild()) {
  for (const file of files) {
    say('found', `"${mark}" in ${file}: this build carries what is for local and preview only`);
  }
}
if (real.targetEnvironment !== undefined || real.vars?.ENVIRONMENT !== undefined) {
  say(
    'wrong',
    `a build for no named environment says it is for ${JSON.stringify(real.targetEnvironment)} and runs in ${JSON.stringify(real.vars?.ENVIRONMENT)}`,
  );
}
// Wrangler does not refuse a build for no environment to an environment. The deploy command must.
if (!refusalToDeployToPreview(real)) {
  say('wrong', 'pnpm deploy:preview would send a build for no named environment to the preview');
}

if (!process.exitCode) {
  say(
    'ok',
    'the build for no named environment has no components page, no demo page and no demo routes, and names no environment',
  );
  say(
    'ok',
    'a build for the preview has all three, says it runs in "preview", and Wrangler refuses it to any other environment',
  );
  say(
    'ok',
    'its pages draw the logo and the orb under their content security policy, which refused nothing',
  );
}
