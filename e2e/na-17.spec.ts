import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { apiHeaders, notIndexed, pageHeaders } from '@nucleate/shared';
import { gallery, preview } from '../scripts/lib/published.mjs';
import { phone } from '../scripts/lib/screens.mjs';
import { storyOf } from '../scripts/lib/stories.mjs';
import { caption, hold, openEvidencePage, run, show, test as base } from './support/evidence';
import { misfits } from './support/measure';
import { probe } from './support/video';

// The story's note says `staging.nucleate.app`. The preview is at `dk.nucleate.app` (question Q21).
// Criteria 1 to 3 are proven on what is really published: the tests ask the preview, the gallery
// and GitHub. Criteria 4 and 5 are two steps GitHub runs: their tests try the steps on a copy of
// the board, and then ask GitHub whether it has run them (question Q3).

const repository = join(import.meta.dirname, '..');
/** Story 1.5 belongs to Epic 1, whose pull request is the one from the branch `epic/1-…`. */
const epicBranch = 'epic/1-';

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

/** The copies of the board that the running tests made, to be removed when each is over. */
const copies = new Map<string, string>();
test.afterEach(async () => {
  const copy = copies.get(test.info().testId);
  if (copy) await rm(copy, { recursive: true, force: true });
});

/**
 * Copies the board and the scripts that change it into an empty folder outside the repository, and
 * answers with where. Nothing a test does to a board touches the real one: only a person accepts
 * or returns a story.
 */
async function copyOfTheBoard(): Promise<string> {
  const copy = await mkdtemp(join(tmpdir(), 'nucleate-board-'));
  copies.set(test.info().testId, copy);
  await cp(join(repository, 'scripts'), join(copy, 'scripts'), { recursive: true });
  await cp(join(repository, 'docs/tracker'), join(copy, 'docs/tracker'), { recursive: true });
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

/** What the browser's console complains of on a page: a picture or a script the page's headers refuse is among it. */
function complaintsOn(page: Page): string[] {
  const complaints: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') complaints.push(message.text());
  });
  page.on('pageerror', (error) => complaints.push(error.message));
  return complaints;
}

test('AC1: the epic’s pull request links to a preview of the app that holds demo data only', async ({
  page,
  linesOfThePullRequest,
}) => {
  await openEvidencePage(page, 'The epic’s pull request and the preview');
  await test.step('The epic’s pull request on GitHub names the preview', async () => {
    // Soft: without the link the criterion is not met, and the preview is still worth showing.
    expect.soft(await linesOfThePullRequest(preview), 'the pull request').toContain(preview);
  });

  const complaints = complaintsOn(page);
  await test.step('The preview answers there: the sign-in screen with the Nucleate logo', async () => {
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
    // The page's headers refused nothing these three screens draw with.
    expect(complaints.filter((complaint) => !complaint.includes('404'))).toEqual([]);
  });
});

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
    expect.soft(await linesOfThePullRequest(gallery), 'the pull request').toContain(gallery);
  });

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

  await test.step('A video is an MP4 that every phone plays: H.264, served in pieces as a phone asks for it', async () => {
    const source = page.getByRole('listitem').first().locator('source');
    const address = new URL((await source.getAttribute('src')) ?? '', page.url()).href;
    // A phone asks for a video a piece at a time, and plays nothing from a server that cannot do that.
    const piece = await request.get(address, { headers: { Range: 'bytes=0-99' } });
    expect(piece.status()).toBe(206);
    expect(piece.headers()['content-type']).toBe('video/mp4');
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
      expect(await rowOf(repository, key)).toContain(`[watch](${link})`);
      expect((await request.get(link)).status(), link).toBe(200);
    }
    await show(page, 'The row of story 1.1', await rowOf(repository, 'NA-13'));
  });

  await test.step('A move changes the page: on a copy of the board, story 1.6 is started', async () => {
    const boardCopy = await copyOfTheBoard();
    const before = await rowOf(boardCopy, 'NA-18');
    expect(before).toContain('| New |');
    const move = ['NA-18', 'In Progress', '--from', 'New', '--role', 'Developer'] as const;
    const moved = await run(page, ['node', 'scripts/board.mjs', 'move', ...move], {
      cwd: boardCopy,
    });
    expect(moved.exitCode).toBe(0);
    // Nobody ran `render`: the move wrote the page.
    const after = await rowOf(boardCopy, 'NA-18');
    expect(after).toContain('| In Progress |');
    await show(
      page,
      'The row of story 1.6 on the copy’s page, before and after',
      `${before}\n${after}`,
    );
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
 * Asks GitHub about the newest run of the workflow that accepts and returns stories, shows what
 * GitHub says of it, and expects the step named to have passed there. A job GitHub did not start
 * has no steps: what GitHub wrote on it instead is shown, and is the reason the test gives.
 */
async function expectGitHubRan(page: Page, request: APIRequestContext, step: string) {
  const runs = await github(request, 'actions/workflows/acceptance.yml/runs?per_page=1');
  const [newest] = runs.ok() ? ((await runs.json()) as { workflow_runs: Run[] }).workflow_runs : [];
  if (!newest) {
    await show(page, 'GitHub', 'GitHub has no run of .github/workflows/acceptance.yml.');
    throw new Error('GitHub has never run the workflow that accepts and returns stories.');
  }
  const { jobs } = (await (await github(request, `actions/runs/${newest.id}/jobs`)).json()) as {
    jobs: Job[];
  };
  const notes: string[] = [];
  for (const { id } of jobs) {
    const written = await github(request, `check-runs/${id}/annotations`);
    for (const { message } of (await written.json()) as { message: string }[]) notes.push(message);
  }
  const ran = jobs.flatMap(({ steps = [] }) => steps).find(({ name }) => name === step);
  const said = [
    `Started by a ${newest.event} on ${newest.head_branch}. It ended in: ${newest.conclusion}.`,
    `The step "${step}": ${ran?.conclusion ?? 'did not run'}.`,
    ...notes,
  ].join('\n');
  await show(page, newest.html_url, said);
  expect(ran?.conclusion, said).toBe('success');
}

test('AC4: merging an epic’s pull request moves its stories waiting for acceptance to Done under my name', async ({
  page,
  request,
}) => {
  await openEvidencePage(page, 'A merge accepts the stories of its epic');
  const boardCopy = await copyOfTheBoard();
  const waiting = storiesOn(boardCopy).filter(({ status }) => status === 'In Acceptance');

  await test.step('On a copy of the board, the step GitHub runs when a person merges Epic 1', async () => {
    expect(waiting.length).toBeGreaterThan(0);
    const { exitCode } = await run(page, ['node', 'scripts/acceptance.mjs'], {
      cwd: boardCopy,
      env: {
        ACCEPTANCE_EVENT: 'merge',
        ACCEPTANCE_BRANCH: 'epic/1-foundations',
        ACCEPTANCE_BY: 'demo-owner',
      },
    });
    expect(exitCode).toBe(0);
  });

  await test.step('Every story that waited is Done, under that person’s name, and no other story moved', async () => {
    const after = storiesOn(boardCopy);
    for (const { key } of waiting) {
      const story = after.find((one) => one.key === key);
      expect(story?.status, key).toBe('Done');
      expect(story?.comments?.at(-1)).toMatchObject({ author: 'demo-owner', role: 'PO' });
      expect(await rowOf(boardCopy, key)).toContain('| Done |');
    }
    const moved = after.filter(({ status }) => status === 'Done').map(({ key }) => key);
    expect(moved).toEqual(waiting.map(({ key }) => key));
    const rows = await Promise.all(waiting.map(({ key }) => rowOf(boardCopy, key)));
    await show(
      page,
      'Their rows on the copy’s board page',
      rows.join('\n').replaceAll(/ · \[watch\][^|]+/g, ' '),
    );
  });

  await test.step('GitHub has run that step', async () => {
    await expectGitHubRan(page, request, 'A merge accepts the stories of its epic');
  });
});

test('AC5: a comment `send back NA-<number>: <reason>` on the pull request returns that story to In Progress with my reason', async ({
  page,
  request,
}) => {
  await openEvidencePage(page, 'A comment returns one story');
  const boardCopy = await copyOfTheBoard();
  const [waiting] = storiesOn(boardCopy).filter(({ status }) => status === 'In Acceptance');
  if (!waiting) throw new Error('No story of Epic 1 is waiting for acceptance on the board.');
  const reason = 'The logo is cut off on my phone.';
  const comment = (words: string) =>
    run(page, ['node', 'scripts/acceptance.mjs'], {
      cwd: boardCopy,
      env: {
        ACCEPTANCE_EVENT: 'comment',
        ACCEPTANCE_BRANCH: 'epic/1-foundations',
        ACCEPTANCE_BY: 'demo-owner',
        ACCEPTANCE_COMMENT: words,
      },
    });

  await test.step('On a copy of the board, a comment that is no such command changes nothing', async () => {
    expect((await comment('Looks good so far.')).exitCode).toBe(0);
    expect(storiesOn(boardCopy).find(({ key }) => key === waiting.key)?.status).toBe(
      'In Acceptance',
    );
  });

  await test.step(`The comment "send back ${waiting.key}: ${reason}" returns that story`, async () => {
    expect((await comment(`send back ${waiting.key}: ${reason}`)).exitCode).toBe(0);
    const story = storiesOn(boardCopy).find(({ key }) => key === waiting.key);
    expect(story?.status).toBe('In Progress');
    // The reason is the last thing on the ticket, signed: the builder's to-do list.
    expect(story?.comments?.at(-1)).toMatchObject({ author: 'demo-owner', role: 'PO' });
    expect(story?.comments?.at(-1)?.body).toContain(reason);
    expect(await rowOf(boardCopy, waiting.key)).toContain('| In Progress |');
    await show(page, 'The last comment on the ticket', story?.comments?.at(-1)?.body ?? '');
  });

  await test.step('GitHub has run that step', async () => {
    await expectGitHubRan(page, request, 'A comment returns one story');
  });
});
