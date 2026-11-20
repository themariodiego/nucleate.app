import { execFileSync } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { apiHeaders, notIndexed, pageHeaders } from '@nucleate/shared';
import { copyWithDemoBoard } from '../scripts/lib/demo-board.mjs';
import { gallery, preview } from '../scripts/lib/published.mjs';
import { phone } from '../scripts/lib/screens.mjs';
import { storyOf } from '../scripts/lib/stories.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, hold, openEvidencePage, run, show, test as base } from './support/evidence';
import { misfits } from './support/measure';
import { probe } from './support/video';

// The story's note says `staging.nucleate.app`. The preview is at `dk.nucleate.app` (question Q21).
// Criteria 1 to 3 are proven on what is really published: the tests ask the preview, the gallery
// and GitHub. The preview is deployed by GitHub (answer A9), so the first also asks GitHub whether
// it has. Criteria 4 and 5 are two steps GitHub runs: their tests try the steps on a copy of the
// board, and then ask GitHub whether it has run them (question Q3). A test here passes on the real
// thing only: where that is not there yet, it fails and shows what it was told instead.

const repository = join(import.meta.dirname, '..');
/** Story 1.5 belongs to Epic 1, whose pull request is the one from the branch `epic/1-…`. */
const epicBranch = 'epic/1-';
/** The step of `.github/workflows/preview.yml` that runs `pnpm deploy:preview`. */
const deployStep = 'Deploy the preview';

// No test here leans on another.
base.describe.configure({ mode: 'parallel' });

/** Reads this repository's state from GitHub. A cloud session's proxy signs the request; elsewhere a token in `GITHUB_TOKEN` does. */
async function github(request: APIRequestContext, path: string) {
  const origin = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: repository });
  const [, name = ''] = /github\.com[:/](.+?)(?:\.git)?\s*$/.exec(origin.toString()) ?? [];
  const token = process.env.GITHUB_TOKEN;
  return request.get(`https://api.github.com/repos/${name}/${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

interface PullRequest {
  html_url: string;
  body: string | null;
  head: { ref: string };
}

const test = base.extend<{
  /** The lines of the epic's pull request that name an address, shown on the evidence page. */
  linesOfThePullRequest: (address: string) => Promise<string>;
}>({
  linesOfThePullRequest: async ({ page, request }, use) => {
    await use(async (address) => {
      const answer = await github(request, 'pulls?state=all&base=main&per_page=100');
      expect(answer.status(), 'GitHub lists the pull requests').toBe(200);
      const all = (await answer.json()) as PullRequest[];
      const epic = all.find(({ head }) => head.ref.startsWith(epicBranch));
      if (!epic) throw new Error('GitHub has no pull request from the branch of Epic 1.');
      const lines = (epic.body ?? '').split('\n').filter((line) => line.includes(address));
      await show(page, epic.html_url, lines.join('\n') || `No line of it names ${address} yet.`);
      return lines.join('\n');
    });
  },
});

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
  status: string;
  comments?: { author: string; role: string; body: string }[];
}

/** The stories of Epic 1 as a board has them, read with the board's own command. */
function storiesOn(board: string): Story[] {
  const listed = execFileSync('node', ['scripts/board.mjs', 'list', '--epic', '1', '--json'], {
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
 * Whether the preview answers at its address as nucleate.app. A test of the preview asks this
 * first and, where it does not, fails in one sentence instead of on whatever it tried next.
 */
async function expectThePreviewToAnswer(request: APIRequestContext) {
  const health = await request.get(`${preview}/api/health`).catch(() => undefined);
  const said = (health?.ok() ? await health.json().catch(() => undefined) : undefined) as
    { app?: string } | undefined;
  expect(
    said?.app,
    `${preview} does not answer as nucleate.app: nothing has deployed the preview there yet.`,
  ).toBe('nucleate.app');
}

test('AC1: the epic’s pull request links to a preview of the app that holds demo data only', async ({
  page,
  request,
  linesOfThePullRequest,
}) => {
  await openEvidencePage(page, 'The epic’s pull request and the preview');
  await test.step('The epic’s pull request on GitHub names the preview', async () => {
    // Soft: without the link the criterion is not met, and the preview is still worth showing.
    expect
      .soft(
        await linesOfThePullRequest(preview),
        `The epic’s pull request does not name ${preview} yet.`,
      )
      .toContain(preview);
  });

  await test.step('GitHub deployed it: the preview is what an epic branch last held', async () => {
    // Each epic gets its preview because GitHub deploys when an epic branch changes (answer A9).
    // Soft, for the same reason: a preview that got there some other way is still worth showing.
    const { concluded, said } = await whatGitHubRan(page, request, 'preview.yml', deployStep);
    expect.soft(concluded, said).toBe('success');
  });

  const refused = await refusalsOn(page);
  await test.step('The preview answers there: the sign-in screen with the Nucleate logo', async () => {
    await expectThePreviewToAnswer(request);
    await page.goto(preview);
    await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
    // The logo is a picture carried in the page. The page's headers must let it be drawn.
    const logo = page.getByRole('img', { name: 'Nucleate' });
    await expect(logo).toBeVisible();
    expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  });

  await test.step('It offers the people of the demo data, and nobody else, to try it as', async () => {
    await page.getByRole('link', { name: 'Try it with demo data' }).click();
    await expect(page).toHaveURL(`${preview}/demo`);
    await expect(page.getByRole('heading', { name: 'Alpha' })).toBeVisible();
    const offered = await page.getByRole('main').getByRole('button').allTextContents();
    expect(offered).toHaveLength(10);
    // Invented names, every one: Alpha's people are called Example and Beta's Sample.
    for (const person of offered) expect(person).toMatch(/^\w+ (Example|Sample), \w+$/);
  });

  await test.step('One press, and the preview is open as a demo lead of Alpha', async () => {
    await page.getByRole('button', { name: 'Asta Example, lead' }).click();
    await expect(page).toHaveURL(`${preview}/alpha/home`);
    await expect(
      page.getByText('You are signed in as Asta Example, a lead of Alpha.'),
    ).toBeVisible();
  });

  await test.step('Its door opens for nobody who is not in the demo data', async () => {
    const door = `${preview}/api/demo/session/somebody.real`;
    const answer = await page.evaluate(
      async (address) => (await fetch(address, { method: 'POST' })).status,
      door,
    );
    expect(answer).toBe(404);
    await caption(page, `POST ${door} from the preview’s own page: ${answer}, nobody by that name`);
  });

  await test.step('The components page opens there too, and the orb is drawn', async () => {
    await page.goto(`${preview}/components`);
    await expect(page.getByRole('heading', { name: 'Components', level: 1 })).toBeVisible();
    await hold(page);
    // The pages' content security policy refused nothing these screens draw with.
    expect(refused).toEqual([]);
  });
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

test('The preview keeps shut what must be shut, and says so in its headers', async ({
  page,
  request,
}) => {
  await openEvidencePage(page, 'The preview, asked as a stranger would ask it');
  const answers: string[] = [];
  const ask = async (
    method: 'GET' | 'POST',
    path: string,
    headers: Record<string, string> = {},
  ) => {
    const answer = await request.fetch(`${preview}${path}`, { method, headers });
    answers.push(
      `${answer.status()}  ${method} ${path}  ${Object.keys(headers).join(', ')}`.trim(),
    );
    return answer;
  };

  await test.step('Without the seed token nothing resets, and nothing lists what it holds', async () => {
    await expectThePreviewToAnswer(request);
    const guessed = { Authorization: `Bearer ${'0'.repeat(64)}` };
    expect((await ask('POST', '/api/demo/reset')).status()).toBe(401);
    expect((await ask('POST', '/api/demo/reset', guessed)).status()).toBe(401);
    // The routes that read are not on the preview at all. Were its environment `local`, they
    // would answer 401 here.
    expect((await ask('GET', '/api/demo/chapters', guessed)).status()).toBe(404);
    expect((await ask('GET', '/api/demo/chapters/alpha/roster', guessed)).status()).toBe(404);
    // The door answers the preview's own page only.
    expect((await ask('POST', '/api/demo/session/alpha.lead')).status()).toBe(403);
    const elsewhere = { Origin: 'https://elsewhere.example' };
    expect((await ask('POST', '/api/demo/session/alpha.lead', elsewhere)).status()).toBe(403);
    expect((await ask('GET', '/api/session')).status()).toBe(401);
    await show(page, preview, answers.join('\n'));
  });

  await test.step('A page and an answer of the API carry their headers, and neither is to be indexed', async () => {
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
        .filter(([name]) => /security|options|robots|cache-control|referrer|permissions/.test(name))
        .map(([name, value]) => `${name}: ${value}`)
        .join('\n');
    await show(page, `GET ${preview}/`, shown(aPage));
    await show(page, `GET ${preview}/api/health`, shown(anAnswer));
  });
});

test('AC2: each story’s evidence videos can be watched on a phone from a link in the pull request', async ({
  page,
  request,
  linesOfThePullRequest,
}, testInfo) => {
  await openEvidencePage(page, 'The epic’s pull request and the evidence gallery');
  await test.step('The epic’s pull request on GitHub names the gallery', async () => {
    expect
      .soft(
        await linesOfThePullRequest(gallery),
        `The epic’s pull request does not name ${gallery} yet.`,
      )
      .toContain(gallery);
  });
  const refused = await refusalsOn(page);

  const stories = ['NA-13', 'NA-14', 'NA-15'].map(storyOf);
  await test.step('On a phone-sized screen, the gallery lists each story that has videos', async () => {
    await page.setViewportSize(phone.viewport);
    await page.goto(gallery);
    await expect(page.getByRole('heading', { name: 'Evidence', level: 1 })).toBeVisible();
    for (const { key, number, title } of stories) {
      await expect(page.getByRole('link', { name: `${key} ${number} ${title}` })).toBeVisible();
    }
    expect(await misfits(page)).toEqual([]);
  });

  for (const { key, number, title, criteria } of stories) {
    await test.step(`${key}: a page with each of its ${criteria.length} criteria and the video that proves it`, async () => {
      await page.goto(gallery);
      await page.getByRole('link', { name: `${key} ${number} ${title}` }).click();
      await expect(
        page.getByRole('heading', { name: `${number} ${title}`, level: 1 }),
      ).toBeVisible();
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
        const poster = await request.get(
          new URL((await video.getAttribute('poster')) ?? '', page.url()).href,
        );
        expect(poster.headers()['content-type'], `poster of criterion ${at + 1}`).toBe(
          'image/jpeg',
        );
      }
      expect(await misfits(page)).toEqual([]);
    });
  }

  await test.step('A press on play, and the video plays in the page; moved near its end, it plays on from there', async () => {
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
  });

  await test.step('A video is an MP4 that every phone plays: H.264, served in pieces as a phone asks for it', async () => {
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
  });
});

test('AC3: the board page shows every story’s status and evidence links, and changes with each move', async ({
  page,
  request,
}) => {
  await openEvidencePage(page, 'docs/tracker/board.md');
  const boardPage = await readFile(join(repository, 'docs/tracker/board.md'), 'utf8');
  const all = JSON.parse(
    execFileSync('node', ['scripts/board.mjs', 'list', '--json'], {
      cwd: repository,
      maxBuffer: 64 * 1024 * 1024,
    }).toString(),
  ) as (Story & { story: string; title: string })[];

  await test.step('The board page has a row for every story, with its status', async () => {
    expect(all.length).toBeGreaterThan(70);
    for (const { key, story, title, status } of all) {
      expect(boardPage).toContain(`| ${key} | ${story} ${title} | ${status} |`);
    }
    const epic1 = boardPage.split('\n## ')[1] ?? '';
    await show(page, 'The board page, Epic 1', epic1.replaceAll(/\(https:[^)]+\)/g, ''));
  });

  await test.step('A story whose videos are published links to them, and the link answers', async () => {
    for (const key of ['NA-13', 'NA-14', 'NA-15']) {
      const link = `${gallery}/${key.toLowerCase()}/`;
      // Soft: a story whose videos are not published yet fails this, and the last step is still shown.
      expect.soft(await rowOf(repository, key)).toContain(`[watch](${link})`);
      expect.soft((await request.get(link)).status(), link).toBe(200);
    }
    await show(page, 'The row of story 1.1', await rowOf(repository, 'NA-13'));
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

interface Run {
  id: number;
  html_url: string;
  event: string;
  head_branch: string;
  conclusion: string | null;
}
interface Job {
  id: number;
  steps?: { name: string; conclusion: string | null }[];
}

/**
 * Asks GitHub whether it has run a step of one of this repository's workflows, shows what GitHub
 * says, and answers with how the step ended in the newest run that has it, and with GitHub's own
 * words. A job GitHub did not start has no steps: what GitHub wrote on it instead is the reason.
 */
async function whatGitHubRan(
  page: Page,
  request: APIRequestContext,
  workflow: 'acceptance.yml' | 'preview.yml',
  step: string,
) {
  const answer = await github(request, `actions/workflows/${workflow}/runs?per_page=10`);
  const runs = answer.ok() ? ((await answer.json()) as { workflow_runs: Run[] }).workflow_runs : [];
  const said: string[] = [];
  let concluded: string | null | undefined;
  for (const { id, html_url, event, head_branch, conclusion } of runs) {
    const { jobs } = (await (await github(request, `actions/runs/${id}/jobs`)).json()) as {
      jobs: Job[];
    };
    said.push(`${html_url}\nStarted by a ${event} on ${head_branch}. It ended in: ${conclusion}.`);
    const ran = jobs.flatMap(({ steps = [] }) => steps).find(({ name }) => name === step);
    if (ran) {
      concluded = ran.conclusion;
      break;
    }
    for (const job of jobs) {
      const written = await github(request, `check-runs/${job.id}/annotations`);
      for (const { message } of (await written.json()) as { message: string }[]) said.push(message);
    }
    // The newest run that never reached its steps says why. Older ones would only say it again.
    break;
  }
  if (runs.length === 0) said.push(`GitHub has no run of .github/workflows/${workflow}.`);
  said.push(`The step "${step}": ${concluded ?? 'GitHub has not run it'}.`);
  await show(page, 'GitHub, asked about the workflow', said.join('\n'));
  return { concluded, said: said.join('\n') };
}

/** What the step GitHub runs is told: what happened on the pull request of Epic 1, and who did it. */
const happened = (event: 'merge' | 'comment', comment = '') => ({
  ACCEPTANCE_EVENT: event,
  ACCEPTANCE_BRANCH: 'epic/1-foundations',
  ACCEPTANCE_BY: 'demo-owner',
  ACCEPTANCE_COMMENT: comment,
});

test('AC4: merging an epic’s pull request moves its stories waiting for acceptance to Done under my name', async ({
  page,
  request,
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

  await test.step('GitHub has run that step', async () => {
    const step = 'A merge accepts the stories of its epic';
    const { concluded, said } = await whatGitHubRan(page, request, 'acceptance.yml', step);
    expect(concluded, said).toBe('success');
  });
});

test('AC5: a comment `send back NA-<number>: <reason>` on the pull request returns that story to In Progress with my reason', async ({
  page,
  request,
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

  await test.step('GitHub has run that step', async () => {
    const step = 'A comment returns one story';
    const { concluded, said } = await whatGitHubRan(page, request, 'acceptance.yml', step);
    expect(concluded, said).toBe('success');
  });
});
