import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page, type Request } from '@playwright/test';
import { suite } from '../scripts/lib/isolation.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, openEvidencePage, run, show } from './support/evidence';
import { test } from './support/fresh-clone';

// Story 2.9 proves whole what stories 2.1 to 2.8 built piece by piece: a chapter's data is its
// own. The demo data is only read here, so a reset that another spec asks for changes nothing.

const title = (page: Page, words: string) => page.getByRole('heading', { level: 1, name: words });
const notFound = 'There is no chapter here for you';
/** Anything that is Beta's to say: its name, its people's family name, its teams. */
const ofBeta = /Beta|Sample|Outreach|Communications/;

/** What a chapter keeps of its own, at Beta's address: its people, its teams, one team of Beta's, and what its leads see. */
const whatBetaKeeps = ['people', 'teams', 'teams/demo-beta-team-1', 'invitations', 'settings'];
/** Every other page a chapter has: its seven places, a member's own profile, and an address of no page. */
const otherPages = [
  ...['home', 'board', 'focus', 'rank', 'events', 'playbooks', 'growth'],
  ...['profile', 'no-such-page'],
];
const pagesOfBeta = [...whatBetaKeeps, ...otherPages].map((page) => `/beta/${page}`);

/** What the page asks the server about a chapter from here on, each with the answer's status. */
function chapterAnswers(page: Page) {
  const answers: string[] = [];
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith('/api/c/')) answers.push(`${response.status()} ${pathname}`);
  });
  return answers;
}

test('AC1: signed in to Alpha, when I change the address to a Beta page I see not found', async ({
  page,
  as,
}) => {
  const answers = chapterAnswers(page);

  await test.step('Asta Example, a lead of Alpha, is at Alpha’s home', async () => {
    await as('alpha.lead');
    await page.goto('/alpha/home');
    await expect(
      closeUp(page.getByText('You are signed in as Asta Example, a lead of Alpha.')),
    ).toBeVisible();
  });

  await test.step('She changes the address to Beta’s home: nothing is found there for her', async () => {
    await page.goto('/beta/home');
    await expect(closeUp(title(page, notFound))).toBeVisible();
    await expect(
      closeUp(page.getByText('Check the address, or go to the chapter you belong to.')),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Go to your chapter' })).toBeVisible();
  });

  await test.step('Nothing of Beta is on the screen, and nothing of a chapter around it', async () => {
    await expect(page.locator('body')).not.toContainText(ofBeta);
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });

  const atBeta = await page.locator('body').ariaSnapshot();
  /** Opens an address, and holds that it is that screen again, to the word, once its button has come. */
  const sameScreenAt = async (address: string) => {
    await page.goto(address);
    await expect(closeUp(title(page, notFound))).toBeVisible();
    await expect(page.getByRole('button', { name: 'Go to your chapter' })).toBeVisible();
    expect(await page.locator('body').ariaSnapshot(), address).toBe(atBeta);
  };

  await test.step('Beta’s people, its teams, one of its teams, its invitations, its settings: that screen each time', async () => {
    for (const kept of whatBetaKeeps) {
      await sameScreenAt(`/beta/${kept}`);
      await caption(page, `/beta/${kept}: not found.`);
    }
  });

  await test.step(`Beta’s ${otherPages.length} other pages, from its home to an address of no page: the same screen`, async () => {
    for (const other of otherPages) await sameScreenAt(`/beta/${other}`);
  });

  await test.step('A person of Beta, by their own address: there is nobody here', async () => {
    await page.goto('/beta/people/member-demo-beta.lead');
    await expect(closeUp(title(page, 'There is nobody here'))).toBeVisible();
    await expect(page.getByRole('button', { name: 'Go to your chapter' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(ofBeta);
  });

  await test.step('The server answered her 404 for Beta each time, and was asked for nothing else of it', async () => {
    const aboutBeta = answers.filter((answer) => answer.includes('/api/c/beta'));
    expect(aboutBeta.length).toBeGreaterThan(pagesOfBeta.length);
    expect([...new Set(aboutBeta)]).toEqual(['404 /api/c/beta/me']);
    await caption(
      page,
      `${aboutBeta.length} times she asked for Beta. Each answer: 404, not found.`,
    );
  });

  await test.step('An address that no chapter has is the same screen, word for word', async () => {
    await sameScreenAt('/no-such-chapter/home');
  });

  await test.step('“Go to your chapter” takes her back to Alpha', async () => {
    await page.getByRole('button', { name: 'Go to your chapter' }).click();
    await expect(page).toHaveURL('/alpha/home');
    await expect(
      closeUp(page.getByText('You are signed in as Asta Example, a lead of Alpha.')),
    ).toBeVisible();
  });
});

test('A screen that is not found lets go of the server’s answer: no request stays open', async ({
  page,
  as,
}) => {
  const open = new Set<Request>();
  page.on('request', (request) => open.add(request));
  page.on('requestfinished', (request) => open.delete(request));
  page.on('requestfailed', (request) => open.delete(request));
  await as('alpha.lead');

  for (const address of ['/beta/home', '/beta/people/member-demo-beta.lead']) {
    await page.goto(address);
    await expect(page.getByRole('button', { name: 'Go to your chapter' })).toBeVisible();
    // A request whose answer nobody reads is never over, and a page with one never comes to rest:
    // `pnpm look` waited for this screen until its time ran out.
    await expect
      .poll(() => [...open].map((request) => new URL(request.url()).pathname), {
        message: `Still open at ${address}`,
      })
      .toEqual([]);
  }
});

interface Report {
  numTotalTests: number;
  testResults: {
    assertionResults: { ancestorTitles: string[]; title: string; status: string }[];
  }[];
}

/** Shows a list a screenful at a time, so that every line of it is on screen once and can be read. */
async function showAll(page: Page, heading: string, lines: string[]) {
  const screenful = 8;
  for (let from = 0; from < lines.length; from += screenful) {
    const upTo = Math.min(from + screenful, lines.length);
    const part = lines.length > screenful ? ` (${from + 1} to ${upTo} of ${lines.length})` : '';
    await show(page, heading + part, lines.slice(from, upTo).join('\n'));
  }
}

test('AC2: a test calls every route and connector tool as an Alpha lead asking for Beta’s records: refused every time', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await openEvidencePage(page, 'The isolation suite');
  const reportFile = testInfo.outputPath('isolation.json');

  const report =
    await test.step('The suite runs: every route the Worker lists, every tool its connector lists', async () => {
      const { exitCode, output } = await run(page, [
        ...['pnpm', 'exec', 'vitest', 'run', '--project', 'worker', suite],
        ...['--reporter', 'default', '--reporter', 'json', `--outputFile.json=${reportFile}`],
      ] as const);
      expect(exitCode).toBe(0);
      expect(output).toMatch(/Tests\s+\d+ passed \(\d+\)/);
      return JSON.parse(await readFile(reportFile, 'utf8')) as Report;
    });

  const tests = report.testResults.flatMap(({ assertionResults }) => assertionResults);
  expect(tests.length).toBe(report.numTotalTests);
  expect(tests.filter(({ status }) => status !== 'passed')).toEqual([]);
  /** The tests of one group, each by what it asked: a route as the Worker lists it, or a tool. */
  const asked = (group: RegExp) =>
    tests
      .filter(({ ancestorTitles }) => ancestorTitles.some((words) => group.test(words)))
      .map(({ title: words }) => words);
  /**
   * A line for each thing asked, for a viewer: a route without the chapter's part, and an address
   * that was asked in all five ways once, not five times.
   */
  const lines = (routes: string[]) => {
    const address = (route: string) => route.split(' ').slice(1).join(' ');
    const inEveryWay = (route: string) =>
      routes.filter((other) => address(other) === address(route)).length === 5;
    const said = routes.map((route) =>
      inEveryWay(route) ? `in all 5 ways ${address(route)}` : route,
    );
    return [...new Set(said)].map((line) => `✓ ${line.replace('/api/c/:chapter', '')}`);
  };

  await test.step('Each route of a chapter, asked at Beta’s address: 404 as for no chapter, no store reached', async () => {
    const atBeta = asked(/at Beta’s address, is answered as at an address of no chapter/);
    for (const route of [
      ...['GET /me', 'PUT /me/photo', 'GET /photos/:id', 'GET /people', 'PATCH /people/:id'],
      ...['POST /invitations', 'DELETE /invitations/:id', 'POST /teams/:team/requests'],
      ...['PATCH /settings', 'POST /connector/consent', 'GET /contents'],
    ]) {
      expect(atBeta).toContain(route.replace(' ', ' /api/c/:chapter'));
    }
    await showAll(page, 'At Beta’s address: 404', lines(atBeta));
  });

  await test.step('Each route that names a record, asked at Alpha’s address for Beta’s record: refused as a record nobody has', async () => {
    const forBetas = asked(
      /at Alpha’s address, is refused a record of Beta’s as one that is nowhere/,
    );
    expect(forBetas).toContain('GET /api/c/:chapter/people/:id');
    expect(forBetas).toContain('POST /api/c/:chapter/invitations/:id/resend');
    expect(forBetas.length).toBeGreaterThanOrEqual(10);
    await showAll(page, 'Beta’s record at Alpha’s address: refused', lines(forBetas));
  });

  await test.step('Every other address, asked for Beta by name and by id: answered as for no chapter, told nothing of Beta’s', async () => {
    const elsewhere = asked(/at every address that is no chapter’s, with Beta’s short name/);
    for (const route of ['GET /api/session', 'POST /api/invitation', 'POST /mcp', 'DELETE /mcp']) {
      expect(elsewhere).toContain(route);
    }
    await showAll(page, 'No chapter’s address: nothing of Beta’s', lines(elsewhere));
  });

  await test.step('Every tool of the connector: refused for Beta, and it says nothing of Beta', async () => {
    const tools = asked(/through the connector/);
    expect(tools.filter((words) => words.startsWith('who_am_i,'))).toHaveLength(2);
    expect(
      tools.some((words) => words.includes('with an approval that names Beta, is refused')),
    ).toBe(true);
    await showAll(page, 'The connector’s tools', lines(tools));
  });

  await test.step('The connector offers a client tools and nothing else: no resources, no prompts', async () => {
    const offered = tests
      .map(({ title: words }) => /^finds the connector offering nothing by (\S+):/.exec(words)?.[1])
      .filter((list) => list !== undefined);
    expect(offered).toEqual(['resources/list', 'resources/templates/list', 'prompts/list']);
    await show(
      page,
      'Asked for, and not there',
      offered.map((list) => `✓ ${list}: nothing`).join('\n'),
    );
  });

  await test.step('All of it passed, and after each ask all that is Beta’s was as before', async () => {
    await show(
      page,
      'The suite, in numbers',
      `${tests.length} tests, ${tests.length} passed.\nAfter each one, every table of Beta’s store, and its and its people’s rows of the directory: unchanged.`,
    );
  });
});

/** A route that reads a chapter's people by the short name in the address. Nothing checks who asks. */
const leak = (
  opensTheStore: string,
) => `  // Added by the test of story 2.9. No membership check stands before this route.
  .get('/c/:chapter/roster', async (c) => {
    const slug = c.req.param('chapter');
    const store = ${opensTheStore};
    return c.json(await store.listMembers());
  })
`;
const mounted = "  .route('/c/:chapter', chapter);";
/** The suite's test of that route at Beta's address, as a failed run names it. */
const theRoute = /FAIL .*at Beta’s address.* > GET \/api\/c\/:chapter\/roster/;
const lineOf = (output: string, said: RegExp) =>
  output.split('\n').find((line) => said.test(line)) ?? '';

/**
 * A route outside every chapter's address, which reads from the directory who a chapter has
 * invited, by the chapter's short name. It opens no store, so only what it answers gives it away.
 */
const outside = `  // Added by the test of story 2.9. Whoever is signed in reads who a chapter invited.
  .get('/chapters/:slug/invited', signedIn, async (c) => {
    const directory = openDirectory(c.env);
    const named = eq(directory_.chapters.slug, c.req.param('slug'));
    const found = await directory.select().from(directory_.chapters).where(named).get();
    const waiting = eq(directory_.invitations.chapterId, found?.id ?? '');
    const { email } = directory_.invitations;
    return c.json(await directory.select({ email }).from(directory_.invitations).where(waiting));
  })
`;
const outsideNeeds = `import { eq } from 'drizzle-orm';
import { openDirectory } from '../directory/directory';
import * as directory_ from '../directory/schema';
`;
const theRouteOutside =
  /FAIL .*at every address that is no chapter’s.* > GET \/api\/chapters\/:slug\/invited/;

test('AC3: pnpm check:isolation passes, and fails when a route reaches chapter data without checking membership', async ({
  page,
  freshClone,
}) => {
  test.setTimeout(360_000);
  await openEvidencePage(page, 'pnpm check:isolation');
  const clone = await test.step('Clone the repository into an empty folder', freshClone);
  const api = join(clone.cwd, 'apps/worker/src/api/api.ts');
  const asCommitted = await readFile(api, 'utf8');
  expect(asCommitted).toContain(mounted);
  /** Puts the route before the chapter's own routes, where the membership check has not yet run. */
  const addRoute = async (route: string, imported = '') => {
    await writeFile(api, imported + asCommitted.replace(mounted, route + mounted));
    await show(page, 'Added to apps/worker/src/api/api.ts', route);
  };

  await test.step('Install its packages', async () => {
    expect((await run(page, ['pnpm', 'install'], clone)).exitCode).toBe(0);
  });

  await test.step('pnpm check:isolation passes on the code as it is', async () => {
    const { exitCode, output } = await run(page, ['pnpm', 'check:isolation'], clone);
    expect(exitCode).toBe(0);
    expect(output).toContain('Each chapter is on its own.');
  });

  await test.step('A route is added that opens a chapter’s store by the name in the address, unchecked', async () => {
    await addRoute(
      leak('storeWithoutMembership(c.env, `demo-${slug}`)'),
      "import { storeWithoutMembership } from '../chapter/doors';\n",
    );
  });

  await test.step('pnpm check:isolation fails: it names the file, and the route that answered for Beta', async () => {
    const { exitCode, output } = await run(page, ['pnpm', 'check:isolation'], clone);
    expect(exitCode).toBe(1);
    const inTheSource =
      /^.*apps\/worker\/src\/api\/api\.ts calls storeWithoutMembership once, and is not a place that may.*$/m.exec(
        output,
      )?.[0];
    expect(inTheSource).toBeDefined();
    expect(output).toMatch(theRoute);
    expect(output).toContain('Each chapter is not on its own.');
    // Its first sentence, which names the file: the rest says what the rule is.
    await show(page, 'What it said of the source', inTheSource?.split('. ')[0] ?? '');
    await show(page, 'And of the route, asked as Alpha’s lead', lineOf(output, theRoute));
  });

  await test.step('The same route through the members’ door, with a chapter it made up itself', async () => {
    await addRoute(leak('chapterStore(c.env, { id: `demo-${slug}`, slug, name: slug })'));
  });

  await test.step('The door does not open, and pnpm check:isolation fails again, by that route', async () => {
    const { exitCode, output } = await run(page, ['pnpm', 'check:isolation'], clone);
    expect(exitCode).toBe(1);
    expect(output).toMatch(theRoute);
    // The door threw, so the route answered with a fault where the suite holds it to 404.
    expect(output).toContain('expected [ 500, 500 ] to deeply equal [ 404, 404 ]');
    expect(output).toContain('Each chapter is not on its own.');
    await show(page, 'What it said of the route', lineOf(output, theRoute));
  });

  await test.step('Another route, outside every chapter’s address: who a chapter invited, read from the directory by its name', async () => {
    await addRoute(outside, outsideNeeds);
  });

  await test.step('It opens no store. The suite asks it for Beta, is told Beta’s guest, and pnpm check:isolation fails', async () => {
    const { exitCode, output } = await run(page, ['pnpm', 'check:isolation'], clone);
    expect(exitCode).toBe(1);
    expect(output).not.toContain('The Worker’s source reaches a chapter’s store');
    expect(output).toMatch(theRouteOutside);
    // What the route answered Alpha's lead, as the suite read it: the address Beta's lead invited.
    const toldHer = /expected '.*guest@nucleate\.test.*' not to match/;
    expect(output).toMatch(toldHer);
    expect(output).toContain('Each chapter is not on its own.');
    await show(page, 'What it said of the route', lineOf(output, theRouteOutside));
    await show(page, 'And of its answer', lineOf(output, toldHer).split(' not to match')[0] ?? '');
  });
});
