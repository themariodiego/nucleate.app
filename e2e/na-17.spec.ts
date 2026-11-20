import { execFileSync } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { apiHeaders, notIndexed, pageHeaders } from '@nucleate/shared';
import { copyWithDemoBoard } from '../scripts/lib/demo-board.mjs';
import { readerUntil } from '../scripts/lib/failed-run.mjs';
import { folderOf, indexPage, storyPage, styles } from '../scripts/lib/gallery.mjs';
import { readGitHub, withoutAccount } from '../scripts/lib/github.mjs';
import { appOrigin } from '../scripts/lib/local-settings.mjs';
import {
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
import { misfits } from './support/measure';
import { probe } from './support/video';

// The story's note says `staging.nucleate.app`. The preview is at `dk.nucleate.app` (question Q21).
//
// Every criterion here is about something published: the preview, the gallery, the text of the
// epic's pull request, what GitHub ran. No commit holds those: the preview is deployed by GitHub
// when an epic branch changes (answer A9) and is not there before the first deploy, and a line in
// a pull request is written by a person. So each test has two parts (docs/TEST_STRATEGY.md,
// section 6):
//
// - What this commit holds, proven on this machine in every run. It can fail any run: the app's
//   demo door, the pages the gallery is written with, the workflow's file, the board's page, and
//   the two steps GitHub runs, tried on a copy of the board.
// - The real thing, asked where it is published, with `outside`. A fast run is the check every
//   pull request must pass: it shows what is there, says plainly what is not, and fails for
//   neither. A recording is the proof of the criterion, and fails where the real thing is missing.

const repository = join(import.meta.dirname, '..');
/** Story 1.5 belongs to Epic 1, whose pull request is the one from the branch `epic/1-…`. */
const epic = 1;

// No test here leans on another. A minute each: what is outside may take its time to say no.
test.describe.configure({ mode: 'parallel', timeout: 60_000 });

/** GitHub, read with the project's one client, for no longer than a test can spare. */
const github = () => readerUntil(readGitHub, Date.now() + 20_000);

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
    const { reading, thrown } = await look().then(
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
    // into the page it was thrown on, which may be a published one.
    if (!thrown && (reading.at ?? 'missing' in reading)) {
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
  comments?: { author: string; role: string; body: string }[];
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

/** The part of a board page that is Epic 1: its heading and the rows of its stories. */
async function epicOnPage(board: string): Promise<string> {
  const page = await readFile(join(board, 'docs/tracker/board.md'), 'utf8');
  return (page.split('\n## ')[1] ?? '').trim();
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
  await caption(page, `POST ${door} from the app’s own page: ${answer}, nobody by that name`);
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
      new RegExp(`^name: ${previewWorkflow.deployStep}\nrun: pnpm deploy:preview\n`),
    );
    await show(
      page,
      `.github/workflows/${previewWorkflow.file}`,
      `on a push to   epic/**\nenvironment    preview, ${preview}\nits last step  pnpm deploy:preview`,
    );
  });

  await outside(page, 'The epic’s pull request on GitHub names the preview', () =>
    pullRequestNaming(github(), epic, preview),
  );
  // Each epic gets its preview because GitHub deploys when an epic branch changes (answer A9).
  await outside(page, 'GitHub deployed it: the preview is what an epic branch last held', () =>
    stepOnGitHub(github(), previewWorkflow.file, previewWorkflow.deployStep),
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
      'The preview answers at its address: the sign-in screen with the Nucleate logo',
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
    [
      'It offers the people of the demo data, and nobody else, to try it as',
      async () => {
        await page.getByRole('link', { name: 'Try it with demo data' }).click();
        await expectTheDemoPeopleAlone(page, preview);
        return undefined;
      },
    ],
    [
      'One press, and the preview is open as a demo lead of Alpha',
      async () => {
        await page.getByRole('button', { name: 'Asta Example, lead' }).click();
        await expect(page).toHaveURL(`${preview}/alpha/home`);
        await expect(
          page.getByText('You are signed in as Asta Example, a lead of Alpha.'),
        ).toBeVisible();
        return undefined;
      },
    ],
    [
      'Its door opens for nobody who is not in the demo data',
      async () => {
        await expectTheDoorShutToOthers(page, preview);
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
});

/** A story as the gallery shows it: its criteria in the product owner's words. */
type Shown = ReturnType<typeof storyOf>;

/** The stories the real board says are published, each as the product owner wrote it. */
const publishedOnTheBoard = () =>
  storiesOn(repository, [])
    .filter((story) => story.gallery)
    .map(({ key }) => storyOf(key));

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
 * From a gallery's first page to a story's page: each criterion in the story's order, with a video
 * a phone plays in the page. `posterOf` asks whoever serves the gallery for a video's still picture.
 */
async function expectTheStoryPage(
  page: Page,
  at: string,
  { key, number, title, criteria }: Shown,
  posterOf?: (address: string) => Promise<string | undefined>,
) {
  await page.goto(at);
  await page.getByRole('link', { name: `${key} ${number} ${title}` }).click();
  await expect(page.getByRole('heading', { name: `${number} ${title}`, level: 1 })).toBeVisible();
  const listed = page.getByRole('listitem');
  await expect(listed).toHaveCount(criteria.length);
  for (const [at, criterion] of criteria.entries()) {
    const item = listed.nth(at);
    await expect(item).toContainText(criterion);
    const video = item.locator('video');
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

  await test.step('The gallery’s pages as this commit writes them, on a phone-sized screen: each criterion with its video', async () => {
    // The pages as `pnpm evidence:publish` writes them, for two stories with every criterion on
    // video. They are handed to the browser here, at an address that is nowhere. That the gallery's
    // function serves a video in the pieces a phone asks for is tried in apps/gallery/worker.test.mjs.
    const written = 'https://gallery.invalid';
    const stories = ['NA-13', 'NA-17'].map(storyOf);
    const withVideos = stories.map((story) => ({
      ...story,
      criteria: story.criteria.map((text, at) => ({
        text,
        video: { file: `ac${at + 1}.mp4`, poster: `ac${at + 1}.jpg`, test: `AC${at + 1}` },
      })),
    }));
    const pages = new Map([
      ['/', indexPage(withVideos)],
      ...withVideos.map((story) => [`/${folderOf(story.key)}/`, storyPage(story)] as const),
    ]);
    await page.route(`${written}/**`, (route) => {
      const { pathname } = new URL(route.request().url());
      const html = pages.get(pathname);
      if (html) return route.fulfill({ contentType: 'text/html', body: html });
      if (pathname === '/styles.css')
        return route.fulfill({ contentType: 'text/css', body: styles });
      if (pathname === '/logo.png') {
        return route.fulfill({ path: join(repository, 'brand/nucleate/nucleate-logo-black.png') });
      }
      return route.fulfill({ status: 404 });
    });
    await expectTheGalleryToList(page, written, stories);
    for (const story of stories) await expectTheStoryPage(page, written, story);
    await page.unroute(`${written}/**`);
  });

  const refused = await refusalsOn(page);
  // The first four stories of Epic 1 are published, and whatever else the board says is.
  const stories = publishedOnTheBoard();
  expect(stories.map(({ key }) => key)).toEqual(
    expect.arrayContaining(['NA-13', 'NA-14', 'NA-15', 'NA-16']),
  );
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
    ...stories.map(
      (story) =>
        [
          `${story.key}: a page with each of its ${story.criteria.length} criteria and the video that proves it`,
          async () => {
            await expectTheStoryPage(
              page,
              gallery,
              story,
              async (poster) => (await request.get(poster)).headers()['content-type'],
            );
            return undefined;
          },
        ] satisfies [string, () => Promise<undefined>],
    ),
    [
      'A press on play, and the video plays in the page; moved near its end, it plays on from there',
      async () => {
        const video = page.getByRole('listitem').first().locator('video');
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
        const source = page.getByRole('listitem').first().locator('source');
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

  await outside(page, 'Each of those links answers', async () => {
    const answers: string[] = [];
    for (const { gallery: link = '' } of published) {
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

/** What the step GitHub runs is told: what happened on the pull request of Epic 1, and who did it. */
const happened = (event: 'merge' | 'comment', comment = '') => ({
  ACCEPTANCE_EVENT: event,
  ACCEPTANCE_BRANCH: 'epic/1-foundations',
  ACCEPTANCE_BY: 'demo-owner',
  ACCEPTANCE_COMMENT: comment,
});

test('AC4: merging an epic’s pull request moves its stories waiting for acceptance to Done under my name', async ({
  page,
}) => {
  await openEvidencePage(page, 'A merge accepts the stories of its epic');
  const board = demoBoard();

  await test.step('On a demo board, two stories of Epic 1 wait for acceptance', async () => {
    const waiting = storiesOn(board).filter(({ status }) => status === 'In Acceptance');
    expect(waiting.map(({ key }) => key)).toEqual(['NA-3', 'NA-4']);
    execFileSync('node', ['scripts/board.mjs', 'render'], { cwd: board });
    await show(page, 'The demo board’s page, Epic 1', await epicOnPage(board));
  });

  await test.step('The step GitHub runs when a person merges the pull request of Epic 1', async () => {
    const step = await run(page, ['node', 'scripts/acceptance.mjs'], {
      cwd: board,
      env: happened('merge'),
    });
    expect(step.exitCode).toBe(0);
  });

  await test.step('Both are Done, under that person’s name, and no other story moved', async () => {
    const after = storiesOn(board);
    expect(after.map(({ key, status }) => `${key} ${status}`)).toEqual([
      'NA-3 Done',
      'NA-4 Done',
      'NA-5 In QA',
      'NA-6 New',
    ]);
    for (const { comments } of after.slice(0, 2)) {
      expect(comments?.at(-1)).toMatchObject({ author: 'demo-owner', role: 'PO' });
    }
    await show(page, 'The demo board’s page, Epic 1, afterwards', await epicOnPage(board));
  });

  await outside(page, 'GitHub has run that step', () =>
    stepOnGitHub(github(), acceptanceWorkflow.file, acceptanceWorkflow.mergeStep),
  );
});

test('AC5: a comment `send back NA-<number>: <reason>` on the pull request returns that story to In Progress with my reason', async ({
  page,
}) => {
  await openEvidencePage(page, 'A comment returns one story');
  const board = demoBoard();
  const reason = 'The door sticks on my phone.';
  const comment = (words: string) =>
    run(page, ['node', 'scripts/acceptance.mjs'], { cwd: board, env: happened('comment', words) });
  const statusOf = (key: string) => storiesOn(board).find((story) => story.key === key)?.status;

  await test.step('On a demo board, a comment that is no such command changes nothing', async () => {
    expect((await comment('Looks good so far.')).exitCode).toBe(0);
    expect(statusOf('NA-3')).toBe('In Acceptance');
  });

  await test.step(`The comment "send back NA-3: ${reason}" returns that story`, async () => {
    expect((await comment(`send back NA-3: ${reason}`)).exitCode).toBe(0);
    expect(statusOf('NA-3')).toBe('In Progress');
    expect(await rowOf(board, 'NA-3')).toContain('| In Progress |');
    // The reason is the last word on the ticket, signed: the builder's to-do list.
    const last = storiesOn(board)[0]?.comments?.at(-1);
    expect(last).toMatchObject({ author: 'demo-owner', role: 'PO' });
    expect(last?.body).toContain(reason);
    await show(page, 'The last comment on the ticket of NA-3', last?.body ?? '');
  });

  await test.step('A story that is not waiting for acceptance is not returned', async () => {
    expect((await comment('send back NA-5: Too stiff.')).exitCode).toBe(1);
    expect(statusOf('NA-5')).toBe('In QA');
  });

  await outside(page, 'GitHub has run that step', () =>
    stepOnGitHub(github(), acceptanceWorkflow.file, acceptanceWorkflow.commentStep),
  );
});
