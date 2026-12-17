// Part of pnpm check: what is for the local app and the preview only stays out of every other
// build, no build can go to an environment it was not made for, and a build is served with its
// headers, under which its pages can be drawn.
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
// The one list of headers, read as Node reads a TypeScript file: with its types left out (22.18 on).
import {
  apiHeaders,
  fileHeaders,
  forbidsChange,
  notIndexed,
  pageHeaders,
  pwaFileHeaders,
} from '../packages/shared/src/headers.ts';
import {
  build,
  buildFolder,
  builtConfig,
  builtFiles,
  refusalToDeployToPreview,
  serveBuild,
} from './lib/builds.mjs';
import { demoCodeName, deployOfThePreview } from './lib/demo-code.mjs';
import { measureClientBundle } from './lib/perf-budget.mjs';
import { production } from './lib/published.mjs';
import { wrangler } from './lib/wrangler.mjs';

/** What a build that carries them has in it, for each part of a build. */
const marks = {
  // The components page and the demo page: the names of their code, and the addresses they use.
  // The last two are of what the demo page puts on the product's own screens, the way to its
  // inbox and its words: that code is loaded with those screens, not with the demo page, so only
  // a mark of its own would see it in the first file of a build that must not have it.
  client: [
    'components-page',
    '/components',
    'demo-door',
    '/api/demo',
    '/demo/inbox',
    'Open the demo inbox',
  ],
  // The demo routes: the door of the demo sign-in, the domain of the demo people's emails, and the
  // variable of the door's code. Each is written in the demo module alone. (The Worker's first file
  // names `/api/demo`, and a source map quotes that file whole, so that address would be found in a
  // build without the routes.)
  nucleate_app: ['/session/:person', 'nucleate.test', 'DEMO_CODE'],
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
 * Each address of a build with the headers it must be answered with: every header of the one list.
 * A page's, at the first address, at addresses that only the app knows, and at any other that is no
 * file's. A file's, for each file of the build that is not the page: what a page loads. The API's,
 * for an answer of the Worker. Only a page forbids changing it on the way (`no-transform`).
 * @returns {{ path: string, as: 'a page' | 'a file' | 'an answer of the API', wanted: Record<string, string> }[]}
 */
function addressesWithTheirHeaders() {
  const ofAPage = { ...pageHeaders, ...notIndexed };
  const ofAFile = { ...ofAPage, ...fileHeaders };
  const files = builtFiles()
    .map(({ name }) => /^client(\/.+)$/.exec(name)?.[1])
    .filter((path) => path !== undefined)
    // The page itself, and the two files beside it that tell Cloudflare how to serve the rest.
    .filter((path) => !['/index.html', '/_headers', '/.assetsignore'].includes(path));
  return [
    ...['/', '/demo', '/demo/inbox', '/components', '/alpha/home', '/no/such/address'].map(
      (path) => ({
        path,
        as: /** @type {const} */ ('a page'),
        wanted: ofAPage,
      }),
    ),
    ...files.map((path) => ({
      path,
      as: /** @type {const} */ ('a file'),
      wanted: { ...ofAFile, ...pwaFileHeaders[path] },
    })),
    {
      path: '/api/health',
      as: /** @type {const} */ ('an answer of the API'),
      wanted: { ...apiHeaders, ...notIndexed },
    },
  ];
}

/**
 * What a build for the preview is not served with, of the headers it must carry. A policy that
 * refuses nothing proves little by itself: no policy at all refuses nothing too. Each address must
 * also be answered by what it is taken for: an address that is no file's answers with the page, so
 * a script's headers would pass unseen if its address were wrong.
 * @param {string} origin where the build is served
 */
async function headersNotServedAt(origin) {
  const addresses = addressesWithTheirHeaders();
  /** @type {string[]} */
  const missing = [];
  if (!addresses.some(({ as }) => as === 'a file')) {
    missing.push('has no file beside its page: this check no longer knows what a page loads');
  }
  for (const { path, as, wanted } of addresses) {
    const answer = await fetch(`${origin}${path}`);
    const isAPage = (answer.headers.get('Content-Type') ?? '').startsWith('text/html');
    if (isAPage !== (as === 'a page')) {
      missing.push(
        `${path} is ${as}, and is answered ${isAPage ? 'with the page' : 'with a file'}`,
      );
      continue;
    }
    for (const [name, value] of Object.entries(wanted)) {
      const sent = answer.headers.get(name);
      if (sent === value) continue;
      missing.push(
        `${path}, ${as}, is served ${sent === null ? 'without' : 'with another'} ${name}${sent === null ? '' : `: ${sent}`}`,
      );
    }
    // Held here whatever the list says: a page, and nothing else, forbids changing it on the way.
    const keeping = answer.headers.get('Cache-Control');
    if (forbidsChange(keeping) !== (as === 'a page')) {
      missing.push(
        `${path}, ${as}, ${as === 'a page' ? 'does not forbid' : 'forbids'} changing it on the way: Cache-Control is ${keeping ?? 'not sent'}`,
      );
    }
  }
  return missing;
}

/**
 * Hands a page the two answers a signed-in lead of Alpha gets. Nobody goes in on a build that is
 * served here, so they are stood in for; the page, its files and the policy that judges what the
 * page does are the build's own.
 * @param {import('@playwright/test').Page} page
 */
async function asALeadOfAlpha(page) {
  const alpha = { slug: 'alpha', name: 'Alpha' };
  const profile = { id: 'member-1', email: 'alpha.lead@nucleate.test', photo: null, line: '' };
  const said = { work: '', skills: [], wants: [], timeZone: null };
  const shown = { showEmail: false, showWorking: true };
  const me = {
    chapter: { ...alpha, accent: 'green' },
    member: { ...profile, ...said, ...shown, name: 'Asta Example', role: 'lead' },
  };
  await page.route('**/api/session', (route) => route.fulfill({ json: { chapters: [alpha] } }));
  await page.route('**/api/c/alpha/me', (route) => route.fulfill({ json: me }));
  // The chapter bell verifies the same lead as the invitation list.
  await page.route('**/api/c/alpha/notifications/count', (route) =>
    route.fulfill({ json: { count: 0 } }),
  );
}

/**
 * Opens More on a chapter's screen and answers whether the sheet leads a lead to Invitations: it
 * does where an invitation can be kept, and nowhere else (question Q49, answer A20). A sheet that
 * does not open is told apart from one without the link: Sign out is in every sheet.
 * @param {import('@playwright/test').Page} page
 */
async function offersInvitations(page) {
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Sign out' }).waitFor({ timeout: 5000 });
  return (await page.getByRole('link', { name: 'Invitations', exact: true }).count()) > 0;
}

/**
 * Serves the build as Cloudflare would serve it and answers with what is wrong there: a header a
 * page or an answer is not served with (`unserved`), and everything the pages' content security
 * policy refused when a browser drew them (`refused`). The logo and the orb's grain are pictures
 * carried in the page: a policy that refused those would leave an empty band where the logo is.
 * @param {string[]} paths
 */
async function servedUnderItsHeaders(paths) {
  const served = await serveBuild('preview');
  const browser = await chromium.launch();
  try {
    const unserved = await headersNotServedAt(served.origin);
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
    // Sign-in by link answers on the preview since its demo inbox (answer A20): the build offers
    // the form and the demo page. Asking needs the demo door's code there, and nobody has typed
    // one into this build, which has none: the Worker must refuse, and the screen must say that
    // the preview is closed and promise no email.
    // The logo also appears while the session is loading. Check the offers on the sign-in form.
    await page.getByLabel('Email').waitFor({ state: 'visible' });
    const wayIn = await page.getByRole('link', { name: 'Try it with demo data' }).isVisible();
    if (!wayIn || (await page.getByLabel('Email').count()) !== 1) {
      unserved.push('its sign-in screen does not offer a link by email and the demo page');
    }
    await page.getByLabel('Email').fill('alpha.lead@nucleate.test');
    await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
    const closed = page.getByRole('heading', { name: 'This preview is closed to visitors' });
    await closed.waitFor({ timeout: 5000 }).catch(() => undefined);
    if (!(await closed.isVisible()) || (await page.getByText('Check your email').count()) > 0) {
      unserved.push('it takes a request for a sign-in link from a browser without the door’s code');
    }
    // Neither does the demo inbox show such a browser anything but the door's form.
    await page.goto(`${served.origin}/demo/inbox`, { waitUntil: 'networkidle' });
    const asksForCode = await page.getByRole('textbox', { name: 'Code' }).isVisible();
    if (!asksForCode || (await page.getByRole('heading', { name: 'Demo inbox' }).count()) > 0) {
      unserved.push('its demo inbox opens for a browser without the door’s code');
    }
    // A signed-in screen too (question Q45). Nobody goes in on a build for the preview without
    // the door's code, so the two answers a signed-in browser gets are stood in for. The page,
    // its files and the policy that judges what the page does are the build's own.
    await asALeadOfAlpha(page);
    await page.goto(`${served.origin}/alpha/home`, { waitUntil: 'networkidle' });
    const home = page.getByText('You are signed in as Asta Example, a lead of Alpha.');
    await home.waitFor({ timeout: 5000 }).catch(() => undefined);
    if (!(await home.isVisible())) refused.push('the home of a signed-in person is not drawn');
    if (!(await offersInvitations(page))) {
      unserved.push('its More sheet does not offer a lead the way to Invitations');
    }
    // An invitation is an email too, and the preview keeps it in the demo inbox: a lead's page
    // offers the form there, and says that no email is sent (answer A20). The list is stood in for.
    await page.route('**/api/c/alpha/invitations', (route) =>
      route.fulfill({ json: { invitations: [] } }),
    );
    await page.goto(`${served.origin}/alpha/invitations`, { waitUntil: 'networkidle' });
    const noEmail = page.getByText('This is a preview: no email is sent.', { exact: false });
    if (!(await noEmail.isVisible()) || (await page.getByLabel('Email addresses').count()) !== 1) {
      unserved.push('its invitations page does not offer to invite and say where the email is');
    }
    return { unserved, refused };
  } finally {
    await browser.close();
    await served.stop();
  }
}

/**
 * Serves the build for no named environment and answers with what its screens promise that only
 * a place with an outbox can keep. Where no email can be sent or kept, which is everywhere but
 * the local app and the preview until a provider sends (question Q49), the sign-in screen says
 * that sign-in links are not switched on and offers no field and no demo page, and a lead's
 * invitations page says the same of invitations. The answers of a signed-in lead are stood in for.
 */
async function promisedWithoutAnOutbox() {
  const served = await serveBuild();
  const browser = await chromium.launch();
  try {
    /** @type {string[]} */
    const promised = [];
    const page = await browser.newPage();
    await page.goto(served.origin, { waitUntil: 'networkidle' });
    const saysSo = await page.getByText('Sign-in links are not switched on yet.').isVisible();
    if (!saysSo || (await page.getByLabel('Email').count()) > 0) {
      promised.push('its sign-in screen offers a link by email');
    }
    if ((await page.getByRole('link', { name: 'Try it with demo data' }).count()) > 0) {
      promised.push('its sign-in screen leads to a demo page');
    }
    await asALeadOfAlpha(page);
    await page.goto(`${served.origin}/alpha/home`, { waitUntil: 'networkidle' });
    if (await offersInvitations(page)) {
      promised.push('its More sheet offers a lead the way to Invitations');
    }
    await page.goto(`${served.origin}/alpha/invitations`, { waitUntil: 'networkidle' });
    const notHere = page.getByText('Invitations are not switched on yet.', { exact: false });
    if (!(await notHere.isVisible()) || (await page.getByLabel('Email addresses').count()) > 0) {
      promised.push('its invitations page offers to invite');
    }
    return promised;
  } finally {
    await browser.close();
    await served.stop();
  }
}

/**
 * Serves the production build (`CLOUDFLARE_ENV=production`) and verifies that sign-in links and
 * invitations are enabled, zero preview/demo notices or links appear, production pages are not
 * marked `noindex`, and the CSP refuses nothing.
 */
async function servedProductionBuild() {
  const served = await serveBuild('production');
  const browser = await chromium.launch();
  try {
    /** @type {string[]} */
    const issues = [];
    /** @type {string[]} */
    const refused = [];
    const pageAnswer = await fetch(`${served.origin}/`);
    if (pageAnswer.headers.get('X-Robots-Tag') !== null) {
      issues.push(`production / sent X-Robots-Tag: ${pageAnswer.headers.get('X-Robots-Tag')}`);
    }
    const apiAnswer = await fetch(`${served.origin}/api/health`);
    if (apiAnswer.headers.get('X-Robots-Tag') !== null) {
      issues.push(
        `production /api/health sent X-Robots-Tag: ${apiAnswer.headers.get('X-Robots-Tag')}`,
      );
    }
    const demoAnswer = await fetch(`${served.origin}/api/demo/people`);
    if (demoAnswer.status !== 404) {
      issues.push(`production /api/demo/people answered ${demoAnswer.status}, not 404`);
    }
    const page = await browser.newPage();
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
    await page.goto(served.origin, { waitUntil: 'networkidle' });
    const logo = page.getByRole('img', { name: 'Nucleate' });
    const drawn = await logo.evaluate(
      (/** @type {HTMLImageElement} */ image) => image.naturalWidth,
    );
    if (drawn === 0) refused.push('the logo is not drawn in production');
    await page
      .getByLabel('Email')
      .waitFor({ state: 'visible', timeout: 5000 })
      .catch(() => undefined);
    if ((await page.getByLabel('Email').count()) !== 1) {
      issues.push('production sign-in screen does not offer the Email field');
    }
    if ((await page.getByRole('button', { name: 'Email me a sign-in link' }).count()) !== 1) {
      issues.push('production sign-in screen does not offer “Email me a sign-in link”');
    }
    if ((await page.getByText('Sign-in links are not switched on yet.').count()) > 0) {
      issues.push('production sign-in screen says sign-in links are not switched on');
    }
    if ((await page.getByRole('link', { name: 'Try it with demo data' }).count()) > 0) {
      issues.push('production sign-in screen leads to a demo page');
    }
    await asALeadOfAlpha(page);
    await page.goto(`${served.origin}/alpha/home`, { waitUntil: 'networkidle' });
    if (!(await offersInvitations(page))) {
      issues.push('production More sheet does not offer a lead the way to Invitations');
    }
    await page.route('**/api/c/alpha/invitations', (route) =>
      route.fulfill({ json: { invitations: [] } }),
    );
    await page.goto(`${served.origin}/alpha/invitations`, { waitUntil: 'networkidle' });
    if ((await page.getByLabel('Email addresses').count()) !== 1) {
      issues.push('production invitations page does not offer the Email addresses field');
    }
    if (
      (await page.getByText('Invitations are not switched on yet.', { exact: false }).count()) > 0
    ) {
      issues.push('production invitations page says invitations are not switched on');
    }
    if (
      (await page.getByText('This is a preview: no email is sent.', { exact: false }).count()) > 0
    ) {
      issues.push('production invitations page still carries the preview no-email notice');
    }
    return { issues, refused };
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
// The demo door's code reaches the preview on Wrangler's command line and in no file. A dry run
// of the very words a deploy uses, with a code that opens nothing: Wrangler must take them, name
// the variable among the Worker's, and print no value.
const anExample = 'k7mq-x2vd-9hpn';
const handed = wrangler(deployOfThePreview(anExample, '--dry-run'), { quiet: true });
if (!handed.ok || !handed.output.includes(`env.${demoCodeName}`)) {
  say('wrong', `Wrangler did not take ${demoCodeName} from its command line as a deploy hands it`);
}
if (handed.output.includes(anExample)) {
  say('wrong', `Wrangler printed the value of ${demoCodeName}, which a deploy must never show`);
}

const { unserved, refused } = await servedUnderItsHeaders([
  '/',
  '/demo',
  '/demo/inbox',
  '/components',
]);
for (const what of unserved) say('wrong', `a build for the preview: ${what}`);
for (const what of refused) say('refused', `the content security policy of the pages: ${what}`);

// The production build: zero demo/components marks, live Resend config, sign-in & invitations on.
build('production');
const prod = builtConfig();
for (const { mark, in: files } of marksInBuild()) {
  for (const file of files) {
    say(
      'found',
      `"${mark}" in ${file}: a production build carries what is for local and preview only`,
    );
  }
}
const prodHost = new URL(production).host;
const prodRoutes = (prod.routes ?? []).map(({ pattern }) => pattern);
if (
  prod.targetEnvironment !== 'production' ||
  prod.vars?.ENVIRONMENT !== 'production' ||
  prod.vars.APP_ORIGIN !== production ||
  prod.vars.EMAIL_PROVIDER !== 'resend' ||
  prod.workers_dev !== false ||
  prod.preview_urls !== false ||
  prodRoutes.length !== 1 ||
  prodRoutes[0] !== prodHost
) {
  say(
    'wrong',
    `a build for production has unexpected config: env=${JSON.stringify(prod.targetEnvironment)} vars=${JSON.stringify(prod.vars)} routes=${JSON.stringify(prodRoutes)}`,
  );
}
if (!refusalToDeployToPreview(prod)) {
  say('wrong', 'pnpm deploy:preview would send a production build to the preview');
}
const prodToPreview = wrangler(['deploy', '--dry-run', '--env', 'preview', '--cwd', '../web'], {
  quiet: true,
});
if (
  prodToPreview.ok ||
  !prodToPreview.output.includes('does not match the target environment "production"')
) {
  say('wrong', 'Wrangler did not refuse a production build to the preview environment');
}
const prodDryRun = wrangler(['deploy', '--dry-run', '--env', 'production', '--cwd', '../web'], {
  quiet: true,
});
if (!prodDryRun.ok) {
  say('wrong', `Wrangler dry-run for production failed: ${prodDryRun.output.trim()}`);
}
const prodBundle = measureClientBundle(new URL('client/', buildFolder));
if (!prodBundle.ok) {
  say('wrong', `a production build exceeded bundle budgets: ${prodBundle.errors.join('; ')}`);
}
const { issues: prodIssues, refused: prodRefused } = await servedProductionBuild();
for (const what of prodIssues) say('wrong', `a build for production: ${what}`);
for (const what of prodRefused) {
  say('refused', `the content security policy of production pages: ${what}`);
}

// The real build for no named environment, in the earlier builds' place.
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
for (const what of await promisedWithoutAnOutbox()) {
  say(
    'wrong',
    `a build for no named environment: ${what}, which no place without an outbox can keep`,
  );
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
    'a build for production has no components page, no demo page and no demo routes, targets dk.nucleate.app with Resend, enables sign-in and invitations without preview notices, stays within bundle budgets, and cannot be deployed to preview',
  );
  say(
    'ok',
    `Wrangler takes the demo door’s code as a deploy hands it over, names ${demoCodeName} and prints no value (a dry run with an example)`,
  );
  say(
    'ok',
    'its pages, the files they load and its API are served with every one of their headers, a page alone forbids changing it on the way, and the pages draw the logo, the orb and the home of a signed-in person (its two answers stood in for) under their content security policy, which refused nothing',
  );
  say(
    'ok',
    'a build for the preview offers sign-in by link and invitations, with the way to them in a lead’s More sheet, refuses a request for a link from a browser without the demo door’s code and shows it no demo inbox; the build for no named environment says that neither is switched on, and its sheet has no such way',
  );
}
