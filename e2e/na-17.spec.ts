import { execFileSync } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { apiHeaders, notIndexed, pageHeaders } from '@nucleate/shared';
import { lackingOn, passedOn } from '../scripts/lib/board-evidence.mjs';
import { copyWithDemoBoard, demoCheckout } from '../scripts/lib/demo-board.mjs';
import { readerUntil } from '../scripts/lib/failed-run.mjs';
import {
  folderOf,
  indexPage,
  logo as galleryLogo,
  noVideoYet,
  storyPage,
  styles,
} from '../scripts/lib/gallery.mjs';
import { doorOpenedByTheDeploy } from '../scripts/lib/door-proof.mjs';
import { readGitHub, withoutAccount } from '../scripts/lib/github.mjs';
import { appOrigin } from '../scripts/lib/local-settings.mjs';
import {
  actOnGitHub,
  lookedAtWithin,
  pageAsItArrived,
  patience,
  pullRequestNaming,
  type Reading,
  stepOnGitHub,
  verdictOn,
} from '../scripts/lib/outside.mjs';
import { gallery, preview } from '../scripts/lib/published.mjs';
import { phone } from '../scripts/lib/screens.mjs';
import { storyOf } from '../scripts/lib/stories.mjs';
import {
  acceptanceWorkflow,
  jobsIn,
  previewWorkflow,
  saidIn,
  workflowNamed,
} from '../scripts/lib/workflow-files.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import {
  caption,
  hold,
  isRecorded,
  openEvidencePage,
  run,
  show,
  tell,
  test,
} from './support/evidence';
import { linesOf, misfits } from './support/measure';
import { probe } from './support/video';

// The story's note says `staging.nucleate.app`. The preview is at `demo.nucleate.app` (question Q21,
// and answer A25, which moved it there on 24 November 2026).
//
// Every criterion here is about something published: the preview, the gallery, the text of the
// epic's pull request, what GitHub ran. No commit holds those: the preview is deployed by GitHub
// when an epic branch changes (answer A9) and is not there before the first deploy, and a line in
// a pull request is written by a person. So each test has two parts (docs/TEST_STRATEGY.md,
// section 6):
//
// - What this commit holds, proven on this machine in every run. It can fail any run: the app's
//   demo door, the pages the gallery is written with, the workflow's file, the board's page, and
//   the two steps GitHub runs, tried on a demo board with a stand-in for GitHub.
// - The real thing, asked where it is published, with `outside`. A fast run is the check every
//   pull request must pass: it shows what is there, says plainly what is not, and fails for
//   neither. A recording is the proof of the criterion, and fails where the real thing is missing.

const repository = join(import.meta.dirname, '..');
/** Story 1.5 belongs to Epic 1, whose pull request is the one from the branch `epic/1-…`. */
const epic = 1;

// No test here leans on another. A minute each, of which a fast run spends no more than `patience`
// on what is outside its commit.
test.describe.configure({ mode: 'parallel', timeout: 60_000 });

/**
 * When a fast run stops looking at what is outside its commit, for each running test: `patience`
 * after its first look. It is the check every pull request must pass, and nothing outside may turn
 * it red, by being slow or by being more than it was. A recording has no such moment: there the
 * real thing is what is proven, and the test's own time limit holds.
 */
const lastLooks = new Map<string, number>();
function lookingUntil(): number | undefined {
  const running = test.info();
  if (isRecorded(running)) return undefined;
  const until = lastLooks.get(running.testId) ?? Date.now() + patience;
  lastLooks.set(running.testId, until);
  return until;
}

/** GitHub, read with the project's one client, for no longer than the test may look outside. */
const github = () => readerUntil(readGitHub, lookingUntil() ?? Date.now() + 20_000);

/**
 * Of the published stories, those a test visits one by one in the gallery: every one in a
 * recording, and in a fast run the first alone, however many there are by then.
 */
const visited = <Published>(published: Published[]) =>
  isRecorded(test.info()) ? published : published.slice(0, 1);

/** What something that went wrong says first, as a person would read it. */
const firstLineOf = (error: unknown) =>
  stripVTControlCharacters(error instanceof Error ? error.message : String(error))
    .trim()
    .split('\n', 1)[0] ?? '';

/**
 * Looks at something outside this commit, as a step of the test: the preview, the gallery, what
 * GitHub holds. `look` shows it, and may answer with what it read. It throws, or answers that the
 * thing is missing, when the thing is not as the criterion needs it.
 *
 * A recording fails for that. A fast run says it and goes on: in the run's output, beside the test
 * in the report, and on the evidence page when it was read from there. scripts/lib/outside.mjs has
 * the rule. Answers whether the thing was there.
 */
function outside(page: Page, what: string, look: () => Promise<Reading | undefined>) {
  const recording = isRecorded(test.info());
  return test.step(what, async () => {
    const until = lookingUntil();
    const left = until === undefined ? undefined : until - Date.now();
    const { reading, thrown } = await lookedAtWithin(look, left).then(
      (read): { reading: Reading; thrown: boolean } => ({
        reading: read ?? { shows: `Shown: “${what}”.` },
        thrown: false,
      }),
      (error: unknown): { reading: Reading; thrown: boolean } => {
        // In a recording the failure is the test's own, with the place where it happened.
        if (recording) throw error;
        return { reading: { missing: firstLineOf(error) }, thrown: true };
      },
    );
    const { said, fails } = verdictOn(what, reading, recording);
    const criterion = /^AC\d+/.exec(test.info().title)?.[0] ?? test.info().title;
    tell(`${criterion}, outside this commit. ${said}`, 'outside this commit');
    // What was read is shown with the address it was read at. What a look threw is not written
    // into the page it was thrown on, which may be a published one; nor is anything written
    // under a look that ran out of time and may still be turning the page.
    const cutShort = until !== undefined && Date.now() >= until;
    if (!thrown && !cutShort && (reading.at ?? 'missing' in reading)) {
      await show(page, reading.at ? withoutAccount(reading.at) : 'Outside this commit', said);
    }
    // Soft: in a recording, what follows is still worth looking at, and is then said too.
    expect.soft(fails, fails).toBeUndefined();
    return 'shows' in reading;
  });
}

/**
 * Looks at things outside that hang together, in turn. After one that is missing, the rest is not
 * looked for.
 */
async function outsideInTurn(
  page: Page,
  looks: [what: string, look: () => Promise<Reading | undefined>][],
) {
  for (const [what, look] of looks) {
    if (!(await outside(page, what, look))) return;
  }
}

/** The demo boards the running tests made, to be removed when each is over. */
const copies = new Map<string, string>();
test.afterEach(async () => {
  lastLooks.delete(test.info().testId);
  const copy = copies.get(test.info().testId);
  if (copy) await rm(copy, { recursive: true, force: true });
});

/**
 * A folder outside the repository with the project's scripts and a demo board: invented stories,
 * each in a known column. Of its Epic 1, NA-3 and NA-4 wait for acceptance, NA-5 is in QA and NA-6
 * is new. Nothing a test does to it touches the real board: only a person accepts or returns a story.
 */
function demoBoard(): string {
  const copy = copyWithDemoBoard();
  copies.set(test.info().testId, copy);
  return copy;
}

interface Story {
  key: string;
  story: string;
  title: string;
  status: string;
  /** Where the story's published videos are, once `pnpm evidence:publish` has noted it. */
  gallery?: string;
  /** Among them QA's: the result of a criterion each time it was recorded. */
  comments?: {
    author: string;
    role: string;
    body: string;
    attachments?: { ac: number; result: string }[];
  }[];
}

/** The stories as a board has them, read with the board's own command: all, or those of Epic 1. */
function storiesOn(board: string, which: string[] = ['--epic', '1']): Story[] {
  const listed = execFileSync('node', ['scripts/board.mjs', 'list', ...which, '--json'], {
    cwd: board,
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(listed.toString()) as Story[];
}

/** The row of a story on a board page, as the product owner reads it. */
async function rowOf(board: string, key: string): Promise<string> {
  const page = await readFile(join(board, 'docs/tracker/board.md'), 'utf8');
  return page.split('\n').find((line) => line.startsWith(`| ${key} `)) ?? '';
}

/**
 * Everything a page's content security policy refuses from here on, as the browser reports it. A
 * picture or a script that the page's headers do not allow is among it.
 */
async function refusalsOn(page: Page): Promise<string[]> {
  const refused: string[] = [];
  await page.exposeFunction('refusedByThePolicy', (what: string) => refused.push(what));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', ({ violatedDirective, blockedURI }) => {
      const tell = (window as unknown as { refusedByThePolicy: (what: string) => void })
        .refusedByThePolicy;
      tell(`${violatedDirective} refused ${blockedURI} on ${location.pathname}`);
    });
  });
  return refused;
}

/**
 * Whether the preview answers at its address as nucleate.app. A look at the preview asks this
 * first and, where it does not, says so in one sentence instead of whatever it tried next.
 */
async function expectThePreviewToAnswer(request: APIRequestContext) {
  const health = await request
    .get(`${preview}/api/health`, { timeout: 10_000 })
    .catch(() => undefined);
  const said = (health?.ok() ? await health.json().catch(() => undefined) : undefined) as
    { app?: string } | undefined;
  expect(
    said?.app,
    `${preview} does not answer as nucleate.app: no deploy has put the preview there, or this machine cannot reach it.`,
  ).toBe('nucleate.app');
}

/** On an app's demo page: the ten people of the demo data to try it as, and nobody else. */
async function expectTheDemoPeopleAlone(page: Page, app: string) {
  await expect(page).toHaveURL(`${app}/demo`);
  await expect(page.getByRole('heading', { name: 'Alpha' })).toBeVisible();
  const offered = await page.getByRole('main').getByRole('button').allTextContents();
  expect(offered).toHaveLength(10);
  // Invented names, every one: Alpha's people are called Example and Beta's Sample.
  for (const person of offered) expect(person).toMatch(/^\w+ (Example|Sample), \w+$/);
}

/** From a page of an app: its demo door opens for nobody who is not in the demo data. */
async function expectTheDoorShutToOthers(page: Page, app: string) {
  const door = `${app}/api/demo/session/somebody.real`;
  const answer = await page.evaluate(
    async (address) => (await fetch(address, { method: 'POST' })).status,
    door,
  );
  expect(answer).toBe(404);
  // Along the bottom: it takes three lines of the frame, which at the top would cut the logotype
  // of the home screen.
  await caption(
    page,
    `POST ${door} from the app’s own page: ${answer}, nobody by that name`,
    'bottom',
  );
}

/**
 * From a page of the preview: without the door's code its door opens for nobody, a demo lead no
 * more than a name that is not in the demo data (answer A18).
 */
async function expectTheDoorShutWithoutTheCode(page: Page, app: string) {
  const door = `${app}/api/demo/session`;
  const answers = await page.evaluate(
    (address) =>
      Promise.all(
        ['alpha.lead', 'somebody.real'].map(
          async (person) => (await fetch(`${address}/${person}`, { method: 'POST' })).status,
        ),
      ),
    door,
  );
  expect(answers).toEqual([401, 401]);
  await caption(
    page,
    `POST ${door}/alpha.lead from the preview’s own page, no code: 401`,
    'bottom',
  );
}

test('AC1: the epic’s pull request links to a preview of the app that holds demo data only', async ({
  page,
  request,
}) => {
  page.setDefaultNavigationTimeout(15_000);
  await openEvidencePage(page, 'The epic’s pull request and the preview');

  await test.step('This commit’s workflow deploys the preview when an epic branch changes, and tells GitHub its address', async () => {
    // GitHub records the environment's address with each deployment, and knows the pull request
    // of the branch a deployment came from. scripts/workflows.test.mjs holds the rest of the file.
    const workflow = workflowNamed(previewWorkflow.file);
    const deploy = jobsIn(workflow).find(({ id }) => id === 'deploy');
    expect(saidIn(workflow)).toContain("on:\n  push:\n    branches: ['epic/**']\n");
    expect(deploy?.head).toContain(`environment:\n  name: preview\n  url: ${preview}`);
    expect(deploy?.steps.at(-1)).toMatch(
      new RegExp(`^name: ${previewWorkflow.deployStep}\nrun: node scripts/deploy-preview.mjs\n`),
    );
    await show(
      page,
      `.github/workflows/${previewWorkflow.file}`,
      `on a push to   epic/**\nenvironment    preview, ${preview}\nits last step  node scripts/deploy-preview.mjs`,
    );
  });

  await outside(page, 'The epic’s pull request on GitHub names the preview', () =>
    pullRequestNaming(github(), epic, preview),
  );
  // Each epic gets its preview because GitHub deploys when an epic branch changes (answer A9).
  await outside(page, 'GitHub deployed it: the preview is what an epic branch last held', () =>
    stepOnGitHub(github(), previewWorkflow.file, previewWorkflow.deployStep),
  );
  // Behind the preview's door no recording can look: the code is in the Cloudflare dashboard and
  // nowhere else (answer A18). The deploy step looks, with the code it holds, and fails unless the
  // ten demo people, a sign-in as a lead of Alpha and 404 for anybody else are there. The line it
  // leaves on GitHub is this criterion's proof of them (question Q45). A deploy that ended well
  // without that line, as every deploy before the door's code did, proves none of it.
  await outside(page, 'That deploy went in with the door’s code, and found the demo people', () =>
    stepOnGitHub(github(), previewWorkflow.file, previewWorkflow.deployStep, doorOpenedByTheDeploy),
  );

  const here = appOrigin();
  await test.step('On this machine, the app of this commit offers the demo people, and nobody else, to try it as', async () => {
    await page.goto(`${here}/demo`);
    await expectTheDemoPeopleAlone(page, here);
    await expectTheDoorShutToOthers(page, here);
  });

  const refused = await refusalsOn(page);
  await outsideInTurn(page, [
    [
      // One line: the logotype is what this shows, and a caption of two lines would cut it.
      'The preview answers: the sign-in screen, with the logo',
      async () => {
        await expectThePreviewToAnswer(request);
        await page.goto(preview);
        await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
        // The logo is a picture carried in the page. The page's headers must let it be drawn.
        const logo = page.getByRole('img', { name: 'Nucleate' });
        await expect(logo).toBeVisible();
        expect(
          await logo.evaluate((image: HTMLImageElement) => image.naturalWidth),
        ).toBeGreaterThan(0);
        return undefined;
      },
    ],
    // Since answer A18 a stranger, which a recording is, goes no further on the preview than this.
    // What is behind the door there is proven above, by the deploy step's own look with the code.
    [
      'Its demo page names nobody: it asks for the code first',
      async () => {
        await page.getByRole('link', { name: 'Try it with demo data' }).click();
        await expect(page).toHaveURL(`${preview}/demo`);
        await expect(page.getByRole('textbox', { name: 'Code' })).toBeVisible();
        await expect(page.getByRole('main').getByRole('button')).toHaveCount(1);
        return undefined;
      },
    ],
    [
      'Without the code its door opens for nobody, a demo lead included',
      async () => {
        await expectTheDoorShutWithoutTheCode(page, preview);
        return undefined;
      },
    ],
    [
      'The components page opens there too, and the orb is drawn',
      async () => {
        await page.goto(`${preview}/components`);
        await expect(page.getByRole('heading', { name: 'Components', level: 1 })).toBeVisible();
        await hold(page);
        // The pages' content security policy refused nothing these screens draw with.
        expect(refused).toEqual([]);
        return undefined;
      },
    ],
  ]);
});

// The same page as on the preview, in the app on this machine, where every run can reach it.
test(
  'The demo page: one press signs a visitor in as a demo person',
  { tag: '@phone' },
  async ({ page }) => {
    await test.step('The sign-in screen leads to the demo page', async () => {
      await page.goto('/');
      await page.getByRole('link', { name: 'Try it with demo data' }).click();
      await expect(page).toHaveURL('/demo');
      await expect(page.getByRole('heading', { name: 'Try it with demo data' })).toBeVisible();
    });

    await test.step('It offers the ten people of the demo data, chapter by chapter', async () => {
      for (const chapter of ['Alpha', 'Beta']) {
        const people = page.getByRole('region', { name: chapter }).getByRole('button');
        await expect(people).toHaveCount(5);
      }
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    });

    await test.step('One press on a person, and their chapter’s home opens', async () => {
      await page.getByRole('button', { name: 'Bodil Sample, lead' }).click();
      await expect(page).toHaveURL('/beta/home');
      await expect(
        page.getByText('You are signed in as Bodil Sample, a lead of Beta.'),
      ).toBeVisible();
    });
  },
);

test('The link to the demo page answers the pointer and a press', async ({ page }) => {
  await page.goto('/');
  const link = page.getByRole('link', { name: 'Try it with demo data' });
  await expect(link).toHaveCSS('text-decoration-line', 'underline');

  await link.hover();
  await expect(link).toHaveCSS('text-decoration-line', 'none');

  await page.mouse.down();
  // The colour of secondary text, `--color-ink-soft`: a press answers with motion off too.
  await expect(link).toHaveCSS('color', 'rgb(91, 97, 110)');
  await page.mouse.up();
  await expect(page).toHaveURL('/demo');
});

test('The demo page says what went wrong in words that fit it', async ({ page, context }) => {
  const door = '**/api/demo/session/**';
  const press = () => page.getByRole('button', { name: 'Asta Example, lead' }).click();
  await page.goto('/demo');
  await expect(page.getByRole('heading', { name: 'Alpha' })).toBeVisible();

  await test.step('The server fails: it says so, and that trying again may help', async () => {
    await page.route(door, (route) => route.fulfill({ status: 500 }));
    await press();
    await expect(page.getByText('The server failed. Try again.')).toBeVisible();
    await page.unroute(door);
  });

  await test.step('The person is not in the demo data: it says that, not that something broke', async () => {
    await page.route(door, (route) => route.fulfill({ status: 404 }));
    await press();
    await expect(page.getByText('Not in the demo data. Reload.')).toBeVisible();
    await page.unroute(door);
  });

  await test.step('The browser is offline: it says to connect first', async () => {
    await context.setOffline(true);
    await press();
    await expect(page.getByText('Offline. Connect, then try again.')).toBeVisible();
    await context.setOffline(false);
  });

  await test.step('And then the same press signs in', async () => {
    await press();
    await expect(page).toHaveURL('/alpha/home');
  });
});

// On the preview the demo page asks for the door's code first (answer A18). The app on this machine
// asks for none, so here the page is handed the preview's answers: 401 until the code is right.
// That the Worker gives those answers, and to whom, is held by apps/worker/src/demo/door-code.test.ts.
test(
  'The demo page asks for the code where the door has one, and says what is wrong with a try',
  { tag: '@phone' },
  async ({ page, context }) => {
    const [people, code] = ['**/api/demo/people', '**/api/demo/code'];
    const field = page.getByRole('textbox', { name: 'Code' });
    const open = page.getByRole('button', { name: 'Open the preview' });
    /** What is wrong with a try, as it is said aloud: an alert is read out when it is drawn. */
    const said = page.getByRole('alert');
    const card = page.getByRole('main').locator('> :last-child');
    const logo = page.getByRole('img', { name: 'Nucleate' });
    /** Where the logo and the card stand: what must not move when a screen's content arrives. */
    const standing = async () => [await logo.boundingBox(), await card.boundingBox()];
    const hint = 'DEMO_CODE, like xxxx-xxxx-xxxx';
    /** The presses on a person that reached the server. */
    const signIns: string[] = [];
    page.on('request', (asked) => {
      if (asked.url().includes('/api/demo/session/')) signIns.push(asked.url());
    });
    const notTheCode = 'That is not the code. Check it and try again.';
    const sent: unknown[] = [];
    /** An answer that is held back until it is told to arrive. */
    const held = () => {
      const answer: { arrives?: () => void } = {};
      const until = new Promise<void>((resolve) => (answer.arrives = resolve));
      return { until, arrive: () => answer.arrives?.() };
    };
    /** From now on a typed code is noted and answered with this status, once `until` is over. */
    const answerWith = (status: number, until?: Promise<unknown>) =>
      page.route(code, async (route) => {
        sent.push(route.request().postDataJSON());
        await until;
        await route.fulfill({ status });
      });
    /** How far down the button stands. The line above it changes with every state, and it must not move. */
    const buttonAt = async () => Math.round((await open.boundingBox())?.y ?? Number.NaN);
    const firstAnswer = held();
    await page.route(people, async (route) => {
      await firstAnswer.until;
      await route.fulfill({ status: 401 });
    });
    await answerWith(401);

    await test.step('Before it knows who asks: the logo and an empty card', async () => {
      await page.goto('/demo');
      await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'true');
      // Not the people's page in grey, which a browser without the code never gets.
      await expect(page.getByText('Choose who to be.')).toHaveCount(0);
      const waiting = await standing();
      firstAnswer.arrive();
      await expect(field).toBeVisible();
      // The card had the form's size already: nothing moved when the form came.
      expect(await standing()).toEqual(waiting);
    });

    await test.step('No code yet: it names nobody and asks for the code', async () => {
      await expect(page.getByRole('main').getByRole('button')).toHaveCount(1);
      await expect(page.getByRole('link', { name: 'Back to sign-in' })).toHaveAttribute(
        'href',
        '/',
      );
      // What a code looks like and what it is called where it is kept, and a key on a phone
      // that says it sends.
      await expect(field).toHaveAccessibleDescription(hint);
      await expect(field).toHaveAttribute('enterkeyhint', 'go');
      await expectNoAccessibilityViolations(page);
    });
    const atRest = await buttonAt();

    await test.step('Nothing typed: it says so, and sends nothing', async () => {
      await open.click();
      await expect(said).toHaveText('Enter the code first.');
      await expect(field).toBeFocused();
      // Asked again with nothing typed, it is said again: the alert is a new one each time.
      await said.evaluate((alert) => {
        alert.setAttribute('data-heard', '');
      });
      await field.press('Enter');
      await expect(said).not.toHaveAttribute('data-heard');
      await expect(said).toHaveText('Enter the code first.');
      expect(sent).toEqual([]);
    });

    const refusals = [
      [500, 'The server fails', 'The server failed. Try again.'],
      [0, 'Offline', 'Offline. Connect, then try again.'],
      [401, 'A wrong code', notTheCode],
    ] as const;
    for (const [at, [status, what, sentence]] of refusals.entries()) {
      await test.step(`${what}: it says what to do, on the field`, async () => {
        await (status ? answerWith(status) : context.setOffline(true));
        await field.fill('k7mq-x2vd-9hpm');
        // Sent by Enter, which is the Go key of a phone's keyboard, and by the button, in turn.
        await (at % 2 ? open.click() : field.press('Enter'));
        // Said aloud whichever way it was sent; in red under the field and read out with it; and
        // the keyboard is on the field for the next try.
        await expect(said).toHaveText(sentence);
        await expect(field).toHaveAccessibleDescription(sentence);
        await expect(field).toHaveAttribute('aria-invalid', 'true');
        await expect(field).toBeFocused();
        expect(await buttonAt()).toBe(atRest);
        await context.setOffline(false);
      });
    }

    await test.step('The same wrong code again: it is said again', async () => {
      const again = held();
      await answerWith(401, again.until);
      await field.press('Enter');
      // While a try is on its way nothing is said of the try before, so the sentence is drawn
      // anew when the answer comes, and is read out a second time.
      await expect(said).toHaveCount(0);
      again.arrive();
      await expect(said).toHaveText(notTheCode);
      await expect(field).toBeFocused();
    });

    await test.step('On the narrowest phone, 320 wide, all of it is in the window', async () => {
      // With the longest of the sentences under the field.
      await page.setViewportSize({ width: 320, height: phone.viewport.height });
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    });

    await test.step('The right code, sent once: the people of the demo data', async () => {
      const narrow = await buttonAt();
      const where = await open.boundingBox();
      const taken = held();
      await answerWith(204, taken.until);
      // From here the app on this machine answers, as the preview does for a browser with a proof.
      await page.unroute(people);
      sent.length = 0;
      // Typed as a person may leave it: a capital, a space where a hyphen belongs, and the
      // letters o, i and l, which no code holds, for the digits 0 and 1.
      await field.fill(' K7mq-xOvd ihpl ');
      await open.click();
      await expect(open).toHaveAttribute('aria-busy', 'true');
      // What was wrong with the try before is not said of this one, and the button has not moved.
      // The hint is back, on one line even here, at 320.
      await expect(field).toHaveAccessibleDescription(hint);
      expect(await linesOf(page.getByText(hint))).toEqual([hint]);
      expect(await buttonAt()).toBe(narrow);
      // A press and Enter while the code is on its way send nothing more. The press is forced:
      // Playwright would wait for a busy button, and a person need not.
      await open.click({ force: true });
      await field.press('Enter');
      taken.arrive();
      await expect(page.getByRole('heading', { name: 'Alpha' })).toBeVisible();
      // The keyboard is on the new screen, where the app puts it when a screen is replaced:
      // on its main content, with the ring, from where Tab goes to the first person.
      await expect(page.getByRole('main')).toBeFocused();
      // A second press where the button stood, as a thumb makes it, lands on a person now. It
      // signs nobody in: for a moment after they are drawn, the people take no press.
      const point = { x: (where?.x ?? 0) + 40, y: (where?.y ?? 0) + 20 };
      const under = await page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.textContent,
        point,
      );
      expect(under, 'a person’s button is where the form’s button stood').toMatch(/Example|Sample/);
      await page.mouse.click(point.x, point.y);
      await page.mouse.click(point.x, point.y);
      await expect(page).toHaveURL('/demo');
      expect(signIns).toEqual([]);
      expect(sent).toEqual(['k7mq-x0vd-1hp1']);
      await expect(page.getByRole('link', { name: 'Back to sign-in' })).toBeVisible();
      expect(await misfits(page)).toEqual([]);
    });

    await test.step('Opened again, this browser is drawn the people’s room at once', async () => {
      // It has typed the code, so the people follow: their page in grey, and nothing moves.
      const again = held();
      await page.route(people, async (route) => {
        await again.until;
        await route.continue();
      });
      await page.reload();
      await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'true');
      const waiting = await standing();
      again.arrive();
      await expect(page.getByRole('heading', { name: 'Alpha' })).toBeVisible();
      expect(await standing()).toEqual(waiting);
      await page.unroute(people);
    });

    await test.step('The code has changed since: a press on a name leads back to the field', async () => {
      for (const address of [people, '**/api/demo/session/**']) {
        await page.route(address, (route) => route.fulfill({ status: 401 }));
      }
      await page.getByRole('button', { name: 'Asta Example, lead' }).click();
      // It says why, where a wrong try is said, and the keyboard is in the field.
      await expect(said).toHaveText('The code has changed. Enter the new one.');
      await expect(field).toBeFocused();
      // And no toast says that something failed: nothing did.
      await expect(page.getByRole('status')).toBeEmpty();
    });
  },
);

test('The demo page opens in a browser that keeps nothing for it: the form’s room, then the people', async ({
  page,
}) => {
  // Some browsers refuse a page its storage. The page then cannot know that it last showed the
  // people, and must not fail for it.
  const faults: string[] = [];
  page.on('pageerror', (fault) => faults.push(fault.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('Storage is refused.', 'SecurityError');
      },
    });
  });
  const card = page.getByRole('main').locator('> :last-child');
  let arrive: (() => void) | undefined;
  await page.route('**/api/demo/people', async (route) => {
    await new Promise<void>((resolve) => (arrive = resolve));
    await route.continue();
  });

  await page.goto('/demo');
  await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'true');
  const waiting = (await card.boundingBox())?.height ?? 0;
  arrive?.();
  await expect(page.getByRole('heading', { name: 'Alpha' })).toBeVisible();

  // The empty card was the form's, which is the shorter one, and nothing threw on the way.
  expect(waiting).toBeLessThan(((await card.boundingBox())?.height ?? 0) / 2);
  expect(faults).toEqual([]);
});

/**
 * How wide a sentence of the page would be drawn in full, against the room its own box gives it. A
 * toast is one line and cuts what does not fit, so a sentence that needs more than it has ends in
 * "…" and loses its last words: the next step.
 */
function roomFor(sentence: Locator): Promise<{ needs: number; has: number }> {
  return sentence.evaluate((line) => {
    // A box that cuts its words says so in whole pixels.
    if (line.scrollWidth > line.clientWidth) {
      return { needs: line.scrollWidth, has: line.clientWidth };
    }
    // One that looks whole is measured again to a hundredth, the words against their box: a
    // sentence a fraction of a pixel too long is cut as well.
    const words = document.createRange();
    words.selectNodeContents(line);
    const hundredths = (pixels: number) => Math.round(pixels * 100) / 100;
    return {
      needs: hundredths(words.getBoundingClientRect().width),
      has: hundredths(line.getBoundingClientRect().width),
    };
  });
}

// The words of a failure are the only place its next step is said, and they stay four seconds. So
// each is measured where a line is shortest: at four widths of a phone, from 320 to 430.
test(
  'The demo page’s failure toasts show every word on a phone, the next step included',
  { tag: '@phone' },
  async ({ page, context }) => {
    const door = '**/api/demo/session/**';
    const press = () => page.getByRole('button', { name: 'Asta Example, lead' }).click();
    // How each failure is brought about, and how it is ended once its words are on the page.
    const failures: {
      sentence: string;
      begin: () => Promise<unknown>;
      end: () => Promise<unknown>;
    }[] = [
      {
        sentence: 'The server failed. Try again.',
        begin: () => page.route(door, (route) => route.fulfill({ status: 500 })),
        end: () => page.unroute(door),
      },
      {
        sentence: 'Not in the demo data. Reload.',
        begin: () => page.route(door, (route) => route.fulfill({ status: 404 })),
        end: () => page.unroute(door),
      },
      {
        sentence: 'Offline. Connect, then try again.',
        begin: () => context.setOffline(true),
        end: () => context.setOffline(false),
      },
    ];
    await page.goto('/demo');
    await expect(page.getByRole('heading', { name: 'Alpha' })).toBeVisible();

    for (const width of [320, 360, 390, 430]) {
      await test.step(`${width} wide: each of the three failures is said whole, to its last word`, async () => {
        await page.setViewportSize({ width, height: phone.viewport.height });
        for (const { sentence, begin, end } of failures) {
          await begin();
          await press();
          const said = page.getByRole('status').getByText(sentence, { exact: true });
          await expect(said).toBeVisible();
          await end();
          const { needs, has } = await roomFor(said);
          expect(
            needs,
            `At ${width} wide “${sentence}” needs ${needs} pixels and has ${has}: it is cut off.`,
          ).toBeLessThanOrEqual(has);
          // And the pill itself is all in the window.
          expect(await misfits(page)).toEqual([]);
        }
      });
    }
  },
);

/** Asks an app as a stranger would, and keeps each answer's status for the evidence page. */
function strangerAt(request: APIRequestContext, app: string) {
  const answers: string[] = [];
  const ask = async (
    method: 'GET' | 'POST',
    path: string,
    headers: Record<string, string> = {},
  ) => {
    const answer = await request.fetch(`${app}${path}`, { method, headers, timeout: 10_000 });
    answers.push(
      `${answer.status()}  ${method} ${path}  ${Object.keys(headers).join(', ')}`.trim(),
    );
    return answer;
  };
  return { ask, answers };
}

/** A token nobody was given: sixty-four zeros. */
const guessed = { Authorization: `Bearer ${'0'.repeat(64)}` };
const elsewhere = { Origin: 'https://elsewhere.example' };
/**
 * What a browser says it takes when it opens a page. Cloudflare writes its script into a page only
 * for a request that says so: asked for without it, a page arrives as the app sent it.
 */
const asABrowser = { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' };

test('The preview keeps shut what must be shut, and says so in its headers', async ({
  page,
  request,
}) => {
  await openEvidencePage(page, 'The app, asked as a stranger would ask it');

  await test.step('This commit’s app, on this machine: without the seed token nothing resets, and nothing is listed', async () => {
    const { ask, answers } = strangerAt(request, appOrigin());
    expect((await ask('POST', '/api/demo/reset')).status()).toBe(401);
    expect((await ask('POST', '/api/demo/reset', guessed)).status()).toBe(401);
    // On this machine the routes that read exist, behind the seed token. The preview has none.
    expect((await ask('GET', '/api/demo/chapters', guessed)).status()).toBe(401);
    expect((await ask('GET', '/api/demo/chapters/alpha/roster', guessed)).status()).toBe(401);
    expect((await ask('POST', '/api/demo/session/alpha.lead')).status()).toBe(403);
    expect((await ask('POST', '/api/demo/session/alpha.lead', elsewhere)).status()).toBe(403);
    expect((await ask('GET', '/api/session')).status()).toBe(401);
    // What the Worker answers carries its headers here too. A page gets its own from Cloudflare,
    // which `pnpm check` draws a build under.
    const anAnswer = await ask('GET', '/api/health');
    for (const [name, value] of Object.entries({ ...apiHeaders, ...notIndexed })) {
      expect(anAnswer.headers()[name.toLowerCase()], `${name} of ${anAnswer.url()}`).toBe(value);
    }
    await show(page, 'The app on this machine', answers.join('\n'));
  });

  const { ask, answers } = strangerAt(request, preview);
  await outsideInTurn(page, [
    [
      'On the preview, without the seed token nothing resets, and nothing lists what it holds',
      async () => {
        await expectThePreviewToAnswer(request);
        expect((await ask('POST', '/api/demo/reset')).status()).toBe(401);
        expect((await ask('POST', '/api/demo/reset', guessed)).status()).toBe(401);
        // The routes that read are not on the preview at all. Were its environment `local`, they
        // would answer 401 here.
        expect((await ask('GET', '/api/demo/chapters', guessed)).status()).toBe(404);
        expect((await ask('GET', '/api/demo/chapters/alpha/roster', guessed)).status()).toBe(404);
        // The door answers the preview's own page only.
        expect((await ask('POST', '/api/demo/session/alpha.lead')).status()).toBe(403);
        expect((await ask('POST', '/api/demo/session/alpha.lead', elsewhere)).status()).toBe(403);
        // And a caller that says it is that page, as any program can, is asked for the door's
        // code, and is not told who the demo people are (answer A18).
        const asItsOwnPage = { Origin: preview };
        expect((await ask('POST', '/api/demo/session/alpha.lead', asItsOwnPage)).status()).toBe(
          401,
        );
        expect((await ask('GET', '/api/demo/people')).status()).toBe(401);
        // Nor is a code taken from anything but that page: asked without saying where from.
        expect((await ask('POST', '/api/demo/code')).status()).toBe(403);
        expect((await ask('GET', '/api/session')).status()).toBe(401);
        await show(page, preview, answers.join('\n'));
        return undefined;
      },
    ],
    [
      'A page and an answer of the API carry their headers, and neither is to be indexed',
      async () => {
        const [aPage, anAnswer] = [await ask('GET', '/'), await ask('GET', '/api/health')];
        for (const [answer, wanted] of [
          [aPage, { ...pageHeaders, ...notIndexed }],
          [anAnswer, { ...apiHeaders, ...notIndexed }],
        ] as const) {
          for (const [name, value] of Object.entries(wanted)) {
            expect(answer.headers()[name.toLowerCase()], `${name} of ${answer.url()}`).toBe(value);
          }
        }
        const shown = (answer: typeof aPage) =>
          Object.entries(answer.headers())
            .filter(([name]) =>
              /security|options|robots|cache-control|referrer|permissions/.test(name),
            )
            .map(([name, value]) => `${name}: ${value}`)
            .join('\n');
        await show(page, `GET ${preview}/`, shown(aPage));
        await show(page, `GET ${preview}/api/health`, shown(anAnswer));
        return undefined;
      },
    ],
  ]);
  // Looked at by itself, whatever the headers were: a page that says `no-transform` and holds
  // Cloudflare's script all the same is the one thing no run on this machine can rule out.
  await outside(
    page,
    'A page of the preview, asked for as a browser asks, holds no script but the app’s own: nothing was added on its way',
    async () => {
      await expectThePreviewToAnswer(request);
      const aPage = await ask('GET', '/', asABrowser);
      return pageAsItArrived({
        at: aPage.url(),
        html: await aPage.text(),
        cacheControl: aPage.headers()['cache-control'],
      });
    },
  );
  // Since the demo inbox (answer A20). Looked at last and by itself, so that a preview from
  // before that change, which answers 404 here, still shows everything above.
  await outside(
    page,
    'On the preview, the demo inbox and asking for a sign-in link are for a browser that has typed the code',
    async () => {
      await expectThePreviewToAnswer(request);
      const before = answers.length;
      // What each answer must be is said with it: a preview from before the inbox says 404 here.
      const inbox = await ask('GET', '/api/demo/inbox');
      expect(inbox.status(), 'The demo inbox, asked without the code, answers 401').toBe(401);
      // Asked as the preview's own page would ask, as any program can, and whatever the address.
      const link = await ask('POST', '/api/sign-in/links', { Origin: preview });
      expect(link.status(), 'Asking for a sign-in link without the code answers 401').toBe(401);
      // The outbox that the seed token reads on a builder's machine is not on the preview at all.
      const outbox = await ask('GET', '/api/demo/outbox?to=alpha.lead@nucleate.test', guessed);
      expect(outbox.status(), 'The outbox of the seed token is not there: 404').toBe(404);
      await show(page, preview, answers.slice(before).join('\n'));
      return undefined;
    },
  );
});

/**
 * A story as its page in a gallery must show it: its criteria in the product owner's words, and
 * for each whether a passed video of it is published.
 */
type Shown = ReturnType<typeof storyOf> & { onVideo: boolean[] };

/** A story as the product owner wrote it, with a video published for the criteria named, or for each. */
function storyWithVideos(key: string, which?: Iterable<number>): Shown {
  const story = storyOf(key);
  const named = which && new Set(which);
  return { ...story, onVideo: story.criteria.map((_, at) => named?.has(at + 1) ?? true) };
}

/**
 * The criteria a finished story may lack a passed video of. One story has one, by the product
 * owner's own answers (A14 and question Q42 in docs/handoff/questions.md): this one. Its criterion
 * 4 was recorded as passed after he merged Epic 1. Nothing can prove criterion 5 before his first
 * real comment that returns a story, so the story is accepted with that one named as not proven.
 * Once it is recorded as passed, the board says so, and this line and its case below go.
 */
const notProvenBeforeTheMerge: Record<string, number[] | undefined> = { 'NA-17': [5] };

/**
 * A story as its page in the gallery must show it, by what a board says of the story: a video for
 * each criterion that passed when QA last recorded it, and for no other.
 *
 * A story the board has In Acceptance or Done is held in full. QA passes a story on when every
 * criterion has passed, so its page shows every video, and a board that has such a story with a
 * criterion that did not pass is refused here, by the story's name, before any page is looked at.
 * A story in any other column, such as one that was returned and recorded again with a criterion
 * failed, is held to exactly what the board says of each criterion.
 */
function asTheBoardHas(story: Story): Shown {
  const asked = storyWithVideos(story.key, passedOn(story));
  const excused = notProvenBeforeTheMerge[story.key] ?? [];
  expect(
    lackingOn(story, asked.criteria.length).filter((criterion) => !excused.includes(criterion)),
    `${story.key} is ${story.status} on the board: every criterion passed, each with a video`,
  ).toEqual([]);
  return asked;
}

/**
 * The stories the real board says are published, each with what is published of it: the criteria
 * that passed when QA last recorded them.
 *
 * That is asked of the board, and never of the gallery whose page is judged by it. QA posts each
 * criterion's result on the board and then publishes, and `pnpm evidence:publish` sends the passed
 * videos of that same recording: so between two recordings the board and the gallery speak of the
 * same one, and while the next is being made, both still speak of the one before. The gallery's
 * list and its index are written with the page, by the same command from the same story, and a
 * video lost on the way would be missing from all three alike. Nor does a video's file in the
 * bucket say it: one stays there after a later recording of its criterion failed, when the page
 * rightly shows none.
 */
const publishedOnTheBoard = () =>
  storiesOn(repository, [])
    .filter((story) => story.gallery)
    .map(asTheBoardHas);

/** The address of a gallery that is nowhere: the browser is handed its pages there (`handOver`). */
const written = 'https://gallery.invalid';

/** The pages of a gallery that holds these stories, as `pnpm evidence:publish` writes them, by address. */
function pagesOf(stories: Shown[]) {
  const held = stories.map(({ onVideo, ...story }) => ({
    ...story,
    criteria: story.criteria.map((text, at) => {
      if (!onVideo[at]) return { text };
      const [file, poster, test] = [`ac${at + 1}.mp4`, `ac${at + 1}.jpg`, `AC${at + 1}`];
      return { text, video: { file, poster, test, recorded: '2026-11-20' } };
    }),
  }));
  return new Map([
    ['/', indexPage(held)],
    ...held.map((story) => [`/${folderOf(story.key)}/`, storyPage(story)] as const),
  ]);
}

/**
 * Hands the browser a gallery's pages at `written`, with the gallery's own styles and logo:
 * whatever `pages` holds at the moment one is asked for. That the gallery's function serves a
 * video in the pieces a phone asks for is tried in apps/gallery/worker.test.mjs.
 */
async function handOver(page: Page, pages: Map<string, string>) {
  await page.route(`${written}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const html = pages.get(pathname);
    if (html) return route.fulfill({ contentType: 'text/html', body: html });
    if (pathname === '/styles.css') return route.fulfill({ contentType: 'text/css', body: styles });
    if (pathname === '/logo.svg') {
      return route.fulfill({ contentType: 'image/svg+xml', body: galleryLogo.file });
    }
    return route.fulfill({ status: 404 });
  });
}

/** On a gallery's first page: a link for each story that has videos. */
async function expectTheGalleryToList(page: Page, at: string, stories: Shown[]) {
  await page.goto(at);
  await expect(page.getByRole('heading', { name: 'Evidence', level: 1 })).toBeVisible();
  for (const { key, number, title } of stories) {
    await expect(page.getByRole('link', { name: `${key} ${number} ${title}` })).toBeVisible();
  }
  expect(await misfits(page)).toEqual([]);
}

/**
 * On a page of the gallery: the logo is a link to the first page, and a link is tapped. So its box
 * is at least 44 high and wide (docs/DESIGN.md, section 8), while the logotype and what follows it
 * stand where they stood: the logotype 32 high with its own height clear above it, and the page's
 * first words 48 under it. The picture is there: a box keeps its place without one.
 */
async function expectTheLogoToBeTappable(page: Page) {
  const home = page.getByRole('link', { name: 'Nucleate' });
  const box = (part: Locator) =>
    part.evaluate((one) => {
      const { top, bottom, width, height } = one.getBoundingClientRect();
      return { top, bottom, width, height };
    });
  const link = await box(home);
  const logo = await box(home.getByRole('img'));
  const drawn = await home
    .getByRole('img')
    .evaluate((image: HTMLImageElement) => image.naturalWidth);
  expect(drawn, 'the logotype’s picture has arrived').toBeGreaterThan(0);
  const next = await box(page.locator('main > :nth-child(2)'));
  const top = await page.evaluate(() => window.scrollY);
  expect(link.height, 'the height of the logo’s link').toBeGreaterThanOrEqual(44);
  expect(link.width, 'the width of the logo’s link').toBeGreaterThanOrEqual(44);
  expect({ top: logo.top + top, height: logo.height }).toEqual({ top: 32, height: 32 });
  expect(next.top - logo.bottom, 'from the logotype down to the page’s first words').toBe(48);
  await expect(home).toHaveAttribute('href', '/');
}

/** From a gallery's first page to a story's page, by the story's link. */
async function openTheStoryPage(page: Page, at: string, { key, number, title }: Shown) {
  await page.goto(at);
  await page.getByRole('link', { name: `${key} ${number} ${title}` }).click();
  await expect(page.getByRole('heading', { name: `${number} ${title}`, level: 1 })).toBeVisible();
}

/**
 * From a gallery's first page to a story's page: each criterion in the story's order. One that
 * has a passed video published is shown with it, as a video a phone plays in the page. One that
 * has none says so, and shows none. `posterOf` asks whoever serves the gallery for a video's still
 * picture.
 */
async function expectTheStoryPage(
  page: Page,
  at: string,
  story: Shown,
  posterOf?: (address: string) => Promise<string | undefined>,
) {
  const { key, criteria, onVideo } = story;
  await openTheStoryPage(page, at, story);
  const listed = page.getByRole('listitem');
  await expect(listed).toHaveCount(criteria.length);
  // The way back is at the top and at the foot of a page that is some screens long on a phone.
  // Once the one at the foot is there, the list above it is whole.
  await expect(page.getByRole('link', { name: 'All stories' })).toHaveCount(2);
  // Read in one look and compared whole, before anything is waited for: a page that is wrong
  // fails at once, and what it says shows for which criteria.
  const withVideo = await listed.evaluateAll((items) =>
    items.map((item) => item.querySelector('video') !== null),
  );
  expect(
    withVideo,
    `${key}: a video for each criterion that has one published, and for no other`,
  ).toEqual(onVideo);
  for (const [at, criterion] of criteria.entries()) {
    const item = listed.nth(at);
    const video = item.locator('video');
    // A command the product owner wrote between backticks is set as a command, without them.
    await expect(item).toContainText(criterion.replaceAll('`', ''));
    await expect(item.locator('code')).toHaveCount((criterion.match(/`/g) ?? []).length / 2);
    if (!onVideo[at]) {
      // No passed video of it is published: the page says so in the gallery's own words.
      await expect(
        item,
        `${key}, criterion ${at + 1}: “${noVideoYet}” where it has no video`,
      ).toContainText(noVideoYet);
      await expect(video).toHaveCount(0);
      continue;
    }
    // Only a test that passed is published, and the page says so beside its video.
    await expect(item, `${key}, criterion ${at + 1}: “Passed” beside its video`).toContainText(
      'Passed',
    );
    // What lets a phone play it in the page: its own controls, no jump to full screen, and a
    // picture to show before anything is loaded.
    await expect(video).toHaveJSProperty('controls', true);
    await expect(video).toHaveAttribute('playsinline');
    await expect(video.locator('source')).toHaveAttribute('type', 'video/mp4');
    const poster = new URL((await video.getAttribute('poster')) ?? '', page.url()).href;
    expect(poster, `poster of criterion ${at + 1}`).toMatch(/\/ac\d+\.jpg$/);
    if (posterOf)
      expect(await posterOf(poster), `poster of criterion ${at + 1}`).toBe('image/jpeg');
  }
  expect(await misfits(page)).toEqual([]);
}

test('AC2: each story’s evidence videos can be watched on a phone from a link in the pull request', async ({
  page,
  request,
}, testInfo) => {
  page.setDefaultNavigationTimeout(15_000);
  await openEvidencePage(page, 'The epic’s pull request and the evidence gallery');
  await outside(page, 'The epic’s pull request on GitHub names the gallery', () =>
    pullRequestNaming(github(), epic, gallery),
  );
  await page.setViewportSize(phone.viewport);

  await test.step('The gallery’s pages as this commit writes them, on a phone-sized screen: each criterion with its video, or “No video yet”', async () => {
    // The pages as `pnpm evidence:publish` writes them, for a story with every criterion on video
    // and for one as this story is until Epic 1 is merged: its first three on video, and none yet
    // for the two that only the merge can prove.
    const stories = [storyWithVideos('NA-13'), storyWithVideos('NA-17', [1, 2, 3])];
    await handOver(page, pagesOf(stories));
    await expectTheGalleryToList(page, written, stories);
    await expectTheLogoToBeTappable(page);
    // A story's card answers the pointer: it gets the edge of a control, `--line-strong`.
    const [first] = stories;
    const card = page.getByRole('link', { name: `${first?.key} ${first?.number} ${first?.title}` });
    await card.hover();
    await expect(card).toHaveCSS('border-top-color', 'rgb(135, 141, 154)');
    for (const story of stories) {
      await expectTheStoryPage(page, written, story);
      await expectTheLogoToBeTappable(page);
    }
    // And each criterion that has a video says when it was recorded.
    await expect(page.getByRole('listitem').first()).toContainText(
      'Passed · recorded on 20 November 2026',
    );
    await page.unroute(`${written}/**`);
  });

  const refused = await refusalsOn(page);
  // A published story that the board has In Acceptance or Done is asked for in full, and one in
  // any other column for what the board says of each criterion (`asTheBoardHas`).
  const stories = publishedOnTheBoard();
  // The video that is played and measured: the first of the last story visited that has one. The
  // newest story's page may show none yet for its first criterion, or for any.
  const withAVideo = visited(stories).findLast(({ onVideo }) => onVideo.includes(true));
  const itsFirstVideo = page
    .getByRole('listitem')
    .nth(withAVideo?.onVideo.indexOf(true) ?? 0)
    .locator('video');
  await outsideInTurn(page, [
    [
      'On a phone-sized screen, the gallery lists each story that has videos',
      async () => {
        const answers = await request.get(gallery, { timeout: 10_000 }).catch(() => undefined);
        expect(answers?.status(), `${gallery} does not answer.`).toBe(200);
        await expectTheGalleryToList(page, gallery, stories);
        return undefined;
      },
    ],
    // One by one: every story in a recording, one in a fast run.
    ...visited(stories).map(
      (story) =>
        [
          `${story.key}: a page with each of its ${story.criteria.length} criteria, and the video that proves it for the ${story.onVideo.filter(Boolean).length} that passed`,
          async () => {
            await expectTheStoryPage(
              page,
              gallery,
              story,
              async (poster) =>
                (await request.get(poster, { timeout: 10_000 })).headers()['content-type'],
            );
            return undefined;
          },
        ] satisfies [string, () => Promise<undefined>],
    ),
    [
      'A press on play, and the video plays in the page; moved near its end, it plays on from there',
      async () => {
        if (!withAVideo) {
          throw new Error(
            'No story visited has a criterion that passed, by the board: no video is published to play.',
          );
        }
        await openTheStoryPage(page, gallery, withAVideo);
        const video = itsFirstVideo;
        const now = () => video.evaluate((film: HTMLVideoElement) => film.currentTime);
        await video.focus();
        await page.keyboard.press('Space');
        await expect.poll(now, 'the video’s clock after a press on play').toBeGreaterThan(1);
        const { width, seconds } = await video.evaluate((film: HTMLVideoElement) => {
          // To a place the browser has not loaded: it must ask the gallery for that piece.
          film.currentTime = film.duration - 3;
          return { width: film.videoWidth, seconds: film.duration };
        });
        expect(width).toBe(1280);
        await expect.poll(now, 'the video’s clock after the move').toBeGreaterThan(seconds - 2);
        expect(await video.evaluate((film: HTMLVideoElement) => film.error)).toBeNull();
        await hold(page);
        // Nothing the gallery's pages draw or play with was refused by their content security policy.
        expect(refused).toEqual([]);
        return undefined;
      },
    ],
    [
      'A video is an MP4 that every phone plays: H.264, served in pieces as a phone asks for it',
      async () => {
        const source = itsFirstVideo.locator('source');
        const address = new URL((await source.getAttribute('src')) ?? '', page.url()).href;
        // A phone asks for a video a piece at a time, and plays nothing from a server that cannot do that.
        const piece = await request.get(address, { headers: { Range: 'bytes=0-99' } });
        expect(piece.status()).toBe(206);
        expect(piece.headers()['content-range']).toMatch(/^bytes 0-99\/\d+$/);
        expect(piece.headers()['content-type']).toBe('video/mp4');
        // Neither a video nor a page of the gallery is for a search engine.
        expect(piece.headers()['x-robots-tag']).toBe('noindex, nofollow');
        expect((await request.get(page.url())).headers()['x-robots-tag']).toBe('noindex, nofollow');
        const file = testInfo.outputPath('from-the-gallery.mp4');
        await writeFile(file, await (await request.get(address)).body());
        const { codec, pixels, width, height, seconds } = await probe(file);
        expect({ codec, pixels, width, height }).toEqual({
          codec: 'h264',
          pixels: 'yuv420p',
          width: 1280,
          height: 720,
        });
        expect(seconds).toBeGreaterThan(5);
        await caption(
          page,
          `${address.replace(gallery, '')}: H.264, 1280 by 720, ${Math.round(seconds)} seconds`,
          'bottom',
        );
        return undefined;
      },
    ],
  ]);
});

test('What is asked of a story’s page in the gallery fails on a page that is wrong', async ({
  page,
}) => {
  // The test of criterion 2 asks of each story's page what the board says is published of it.
  // Here the same is asked of pages this commit writes, and what is published is what each line
  // says it is: a page that shows anything else must be refused, by the line that refuses it.
  await page.setViewportSize(phone.viewport);
  const pages = new Map<string, string>();
  await handOver(page, pages);
  const all = storyWithVideos('NA-17');
  const firstThree = storyWithVideos('NA-17', [1, 2, 3]);
  const firstAndThird = storyWithVideos('NA-17', [1, 3]);
  const itPassed = 'It passed.';
  const wrongVideosOf = (key: string) =>
    `${key}: a video for each criterion that has one published, and for no other`;
  const wrongVideos = wrongVideosOf('NA-17');
  /**
   * Draws the story's page for what `drawn` has on video, changed by `spoilt` where a page is
   * wrong in its words, and asks of it what `asked` has. Answers with what the refusal says first.
   */
  const judged = (drawn: Shown, asked: Shown, spoilt = (html: string) => html) => {
    for (const [address, html] of pagesOf([drawn])) pages.set(address, spoilt(html));
    return expectTheStoryPage(page, written, asked).then(() => itPassed, firstLineOf);
  };

  await test.step('A page with every video that is published passes, and so does one that says “No video yet” where none is', async () => {
    expect(await judged(all, all)).toBe(itPassed);
    expect(await judged(firstAndThird, firstAndThird)).toBe(itPassed);
  });

  await test.step('A page that says “No video yet” for a criterion whose video is published fails', async () => {
    expect(await judged(firstAndThird, firstThree)).toBe(wrongVideos);
    // A story whose every criterion is published is asked for every one, as it always was.
    expect(await judged(firstThree, all)).toBe(wrongVideos);
  });

  await test.step('A page that shows a video for a criterion that has none published fails', async () => {
    expect(await judged(firstThree, firstAndThird)).toBe(wrongVideos);
  });

  await test.step('A page whose video says anything but “Passed” fails', async () => {
    const failed = (html: string) => html.replace('<strong>Passed</strong>', 'Failed');
    expect(await judged(all, all, failed)).toBe('NA-17, criterion 1: “Passed” beside its video');
  });

  await test.step('A page that shows no video and does not say so fails', async () => {
    const silent = (html: string) => html.replace(noVideoYet, '');
    expect(await judged(firstAndThird, firstAndThird, silent)).toBe(
      `NA-17, criterion 2: “${noVideoYet}” where it has no video`,
    );
  });

  // What is asked of a page comes from a board. These are stories as a board would have them:
  // the real board is not read here, and not changed.
  const onABoard = (key: string, status: string, ...results: ('pass' | 'fail')[]): Story => {
    const { number, title } = storyOf(key);
    const comments = results.map((result, at) => ({
      author: 'A test',
      role: 'AI QA',
      body: `AC${at + 1}: ${result}`,
      attachments: [{ ac: at + 1, result }],
    }));
    return { key, story: number, title, status, comments };
  };
  /** What the board's reading of a story is refused with, before any page of it is looked at. */
  const refusalOf = (story: Story) => {
    try {
      asTheBoardHas(story);
      return itPassed;
    } catch (error) {
      return firstLineOf(error);
    }
  };

  await test.step('A story that was returned is asked for what the board says of each criterion, no more and no less', async () => {
    // Story 1.4 as it would stand had its second criterion failed in a later recording.
    const returned = asTheBoardHas(
      onABoard('NA-16', 'In Progress', 'pass', 'fail', 'pass', 'pass'),
    );
    expect(returned.onVideo).toEqual([true, false, true, true]);
    expect(await judged(storyWithVideos('NA-16', [1, 3, 4]), returned)).toBe(itPassed);
    expect(await judged(storyWithVideos('NA-16'), returned)).toBe(wrongVideosOf('NA-16'));
    expect(await judged(storyWithVideos('NA-16', [1, 4]), returned)).toBe(wrongVideosOf('NA-16'));
  });

  await test.step('A story In Acceptance or Done is held in full: one that lacks a criterion is refused by name', () => {
    for (const status of ['In Acceptance', 'Done']) {
      const whole = asTheBoardHas(onABoard('NA-16', status, 'pass', 'pass', 'pass', 'pass'));
      expect(whole.onVideo).toEqual([true, true, true, true]);
      const heldInFull = `NA-16 is ${status} on the board: every criterion passed, each with a video`;
      expect(refusalOf(onABoard('NA-16', status, 'pass', 'fail', 'pass', 'pass'))).toBe(heldInFull);
      // A criterion that was never recorded is lacking too.
      expect(refusalOf(onABoard('NA-16', status, 'pass', 'pass', 'pass'))).toBe(heldInFull);
    }
  });

  await test.step('This story alone may wait with its criterion 5 not passed, and with no other', () => {
    // Answer A14: nothing can prove it before the product owner returns a story with a comment.
    const waiting = asTheBoardHas(
      onABoard('NA-17', 'Done', 'pass', 'pass', 'pass', 'pass', 'fail'),
    );
    expect(waiting.onVideo).toEqual([true, true, true, true, false]);
    // Criterion 4 was recorded as passed after the merge of Epic 1, and is excused no longer.
    expect(refusalOf(onABoard('NA-17', 'Done', 'pass', 'pass', 'pass', 'fail', 'fail'))).toBe(
      'NA-17 is Done on the board: every criterion passed, each with a video',
    );
  });
});

test('AC3: the board page shows every story’s status and evidence links, and changes with each move', async ({
  page,
  request,
}) => {
  await openEvidencePage(page, 'docs/tracker/board.md');
  const boardPage = await readFile(join(repository, 'docs/tracker/board.md'), 'utf8');
  const all = storiesOn(repository, []);
  const published = all.filter((story) => story.gallery);

  await test.step('The board page has a row for every story, with its status', async () => {
    expect(all.length).toBeGreaterThan(70);
    for (const { key, story, title, status } of all) {
      expect(boardPage).toContain(`| ${key} | ${story} ${title} | ${status} |`);
    }
    const epic1 = boardPage.split('\n## ')[1] ?? '';
    await show(page, 'The board page, Epic 1', epic1.replaceAll(/\(https:[^)]+\)/g, ''));
  });

  await test.step('The row of a story whose videos are published links to them in the gallery', async () => {
    // The first four stories of Epic 1 are published, and whatever else the board says is.
    expect(published.map(({ key }) => key)).toEqual(
      expect.arrayContaining(['NA-13', 'NA-14', 'NA-15', 'NA-16']),
    );
    for (const { key, gallery: link } of published) {
      expect(link, `Where the videos of ${key} are`).toBe(`${gallery}/${folderOf(key)}/`);
      expect(await rowOf(repository, key)).toContain(`[watch](${link})`);
    }
    await show(page, 'The row of story 1.1', await rowOf(repository, 'NA-13'));
  });

  const asked = visited(published);
  const which =
    asked.length === published.length ? 'Each of those links' : 'The first of those links';
  await outside(page, `${which} answers`, async () => {
    const answers: string[] = [];
    for (const { gallery: link = '' } of asked) {
      const answer = await request.get(link, { timeout: 10_000 });
      answers.push(`${answer.status()}  ${link}`);
      expect(answer.status(), link).toBe(200);
    }
    return { at: gallery, shows: answers.join('\n') };
  });

  await test.step('A move changes the page: on a demo board, a new story is started', async () => {
    const board = demoBoard();
    execFileSync('node', ['scripts/board.mjs', 'render'], { cwd: board });
    const before = await rowOf(board, 'NA-6');
    expect(before).toContain('| New |');
    const move = ['NA-6', 'In Progress', '--from', 'New', '--role', 'Developer'] as const;
    const moved = await run(page, ['node', 'scripts/board.mjs', 'move', ...move], { cwd: board });
    expect(moved.exitCode).toBe(0);
    // Nobody ran `render`: the move wrote the page.
    const after = await rowOf(board, 'NA-6');
    expect(after).toContain('| In Progress |');
    await show(page, 'Its row on the demo board’s page, before and after', `${before}\n${after}`);
  });
});

// Criteria 4 and 5: what their tests prove, and what their videos can show before Epic 1 is accepted.
//
// In every run, on this machine: the step GitHub runs, on a demo board in a checkout whose `origin`
// is a stand-in for GitHub in a folder of this machine. The step changes the board, writes the
// change to a branch of the stand-in, and says what the product owner is told.
//
// Outside this commit: that GitHub did the same because a person merged an epic's pull request, or
// commented on one. Only such a run counts. The rehearsal that a push starts runs the same step on
// GitHub's machine, on a demo board, and proves the step there and nothing of the criterion: when
// nothing else has run, the test says "Only a rehearsal has run", a fast run goes on, and a
// recording fails.
//
// So until the product owner has merged Epic 1's pull request, a recording of criterion 4 ends
// failed, and its video shows the demo board, the step, and that sentence. No merge of an epic can
// happen before that one, which is itself the acceptance of this story. The same holds for
// criterion 5 until `.github/workflows/acceptance.yml` is on the main branch and he has returned a
// story with a comment: GitHub starts a workflow for a comment from the main branch alone.
// Neither can be recorded as passed before then, and nothing here pretends otherwise.

/** The demo board's Epic 1, by the name its branch must have, and a repository that is nowhere. */
const demoEpic = 'epic/1-first-things';
const demoRepository = 'https://github.example/demo/nucleate.app';

/**
 * A demo board in a checkout of its own, with a stand-in for GitHub beside it, which holds the
 * branch `main` and the branch of Epic 1. Removed when the test is over.
 */
function demoOnAStandIn() {
  const demo = demoCheckout();
  copies.set(test.info().testId, demo.home);
  return demo;
}

/** A file as a branch of a stand-in for GitHub holds it. */
const heldOn = (origin: string, branch: string, file: string) =>
  execFileSync('git', ['show', `${branch}:${file}`], {
    cwd: origin,
    maxBuffer: 64 * 1024 * 1024,
  }).toString();

/** The stories of Epic 1 on the board that a branch of a stand-in holds. */
function storiesHeldOn(origin: string, branch: string): Story[] {
  const board = JSON.parse(heldOn(origin, branch, 'docs/tracker/board.json')) as {
    items: (Story & { type: string; parent: string })[];
  };
  return board.items.filter(({ type, parent }) => type === 'Story' && parent === 'NA-1');
}

/** The part of the board page on a branch of a stand-in that is Epic 1. */
const epicHeldOn = (origin: string, branch: string) =>
  (heldOn(origin, branch, 'docs/tracker/board.md').split('\n## ')[1] ?? '').trim();

/**
 * What the step GitHub runs is told: what happened on the pull request of the demo board's Epic 1,
 * and who did it. The step is told that it is not on GitHub, wherever the test runs, so that
 * nothing of it lands in the summary of a real run.
 */
const happened = (event: 'merge' | 'comment', state: 'open' | 'merged', comment = '') => ({
  ACCEPTANCE_EVENT: event,
  ACCEPTANCE_BRANCH: demoEpic,
  ACCEPTANCE_STATE: state,
  ACCEPTANCE_OWN: 'true',
  ACCEPTANCE_BY: 'demo-owner',
  ACCEPTANCE_COMMENT: comment,
  ACCEPTANCE_MAIN: 'main',
  ACCEPTANCE_AT: demoRepository,
  GITHUB_ACTIONS: '',
  GITHUB_STEP_SUMMARY: '',
});

/** Which of the workflow's runs prove an act of acceptance: those a person's own act started. */
const { file: workflow, rehearsalJob: rehearsal } = acceptanceWorkflow;
const aRealMerge = {
  workflow,
  event: 'pull_request',
  job: acceptanceWorkflow.mergeJob,
  step: acceptanceWorkflow.mergeStep,
  rehearsal,
  act: 'a merge of an epic’s pull request',
};
const aRealComment = {
  workflow,
  event: 'issue_comment',
  job: acceptanceWorkflow.commentJob,
  step: acceptanceWorkflow.commentStep,
  rehearsal,
  act: 'a comment on an epic’s pull request',
};

test('AC4: merging an epic’s pull request moves its stories waiting for acceptance to Done under my name', async ({
  page,
}) => {
  await openEvidencePage(page, 'A merge accepts the stories of its epic');
  const { checkout, origin } = demoOnAStandIn();
  const main = heldOn(origin, 'main', 'docs/tracker/board.json');

  await test.step('On a demo board, two stories of Epic 1 wait for acceptance', async () => {
    const waiting = storiesHeldOn(origin, 'main').filter(
      ({ status }) => status === 'In Acceptance',
    );
    expect(waiting.map(({ key }) => key)).toEqual(['NA-3', 'NA-4']);
    await show(page, 'The demo board’s page on main, Epic 1', epicHeldOn(origin, 'main'));
  });

  await test.step('The step GitHub runs when a person merges the pull request of Epic 1', async () => {
    const step = await run(page, ['node', 'scripts/acceptance.mjs'], {
      cwd: checkout,
      env: happened('merge', 'merged'),
    });
    expect(step.exitCode).toBe(0);
    // What the product owner is told, with the one link that opens the pull request.
    expect(step.output).toContain(
      `[Open its pull request](${demoRepository}/compare/main...accept/epic-1?quick_pull=1&title=Accept+the+stories+of+Epic+1&`,
    );
  });

  await test.step('Both are Done under that person’s name, on a branch of their own: main takes nothing but a pull request', async () => {
    const after = storiesHeldOn(origin, 'accept/epic-1');
    expect(after.map(({ key, status }) => `${key} ${status}`)).toEqual([
      'NA-3 Done',
      'NA-4 Done',
      'NA-5 In QA',
      'NA-6 New',
    ]);
    for (const { comments } of after.slice(0, 2)) {
      expect(comments?.at(-1)).toMatchObject({ author: 'demo-owner', role: 'PO' });
    }
    // Nothing was written to the main branch: its board is as it was.
    expect(heldOn(origin, 'main', 'docs/tracker/board.json')).toBe(main);
    await show(
      page,
      'The demo board’s page on the branch accept/epic-1, Epic 1',
      epicHeldOn(origin, 'accept/epic-1'),
    );
  });

  await outside(page, 'GitHub has done this because a person merged an epic’s pull request', () =>
    actOnGitHub(github(), aRealMerge),
  );
});

test('AC5: a comment `send back NA-<number>: <reason>` on the pull request returns that story to In Progress with my reason', async ({
  page,
}) => {
  await openEvidencePage(page, 'A comment returns one story');
  const { checkout, origin } = demoOnAStandIn();
  const reason = 'The door sticks on my phone.';
  const comment = (words: string) =>
    run(page, ['node', 'scripts/acceptance.mjs'], {
      cwd: checkout,
      env: happened('comment', 'open', words),
    });
  // While the epic's pull request is open, the board's truth is on the epic's own branch.
  const statusOf = (key: string) =>
    storiesHeldOn(origin, demoEpic).find((story) => story.key === key)?.status;

  await test.step('On a demo board, a comment that is no such command changes nothing', async () => {
    expect((await comment('Looks good so far.')).exitCode).toBe(0);
    expect(statusOf('NA-3')).toBe('In Acceptance');
  });

  await test.step('A command without its reason fails, so that nobody believes the story went back', async () => {
    expect((await comment('send back NA-3')).exitCode).toBe(1);
    expect(statusOf('NA-3')).toBe('In Acceptance');
  });

  await test.step(`The comment "send back NA-3: ${reason}" returns that story, on the epic’s branch`, async () => {
    expect((await comment(`send back NA-3: ${reason}`)).exitCode).toBe(0);
    expect(statusOf('NA-3')).toBe('In Progress');
    expect(epicHeldOn(origin, demoEpic)).toContain('| NA-3 | 1.1 Open the door | In Progress |');
    // The reason is the last word on the ticket, signed: the builder's to-do list.
    const last = storiesHeldOn(origin, demoEpic)[0]?.comments?.at(-1);
    expect(last).toMatchObject({ author: 'demo-owner', role: 'PO' });
    expect(last?.body).toContain(reason);
    await show(page, 'The last comment on the ticket of NA-3', last?.body ?? '');
  });

  await test.step('A story that is not waiting for acceptance is not returned', async () => {
    expect((await comment('send back NA-5: Too stiff.')).exitCode).toBe(1);
    expect(statusOf('NA-5')).toBe('In QA');
  });

  await outside(
    page,
    'GitHub has done this because a person commented on an epic’s pull request',
    () => actOnGitHub(github(), aRealComment),
  );
});
