import { mkdir, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { chapterListSchema, rosterSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { caption, hold, openEvidencePage, run, show } from './support/evidence';
import { watchFirstContent } from './support/first-content';
import { test } from './support/fresh-clone';

// The story says `pnpm setup` and `pnpm doctor`. Those are pnpm's own commands, so the project's
// are `pnpm app:setup` and `pnpm app:doctor` (question Q23).

// No test here leans on another, and two of them clone and install, so they run side by side.
test.describe.configure({ mode: 'parallel' });

test('AC1: after app:setup and dev on a fresh clone, the sign-in screen shows the Nucleate logo', async ({
  page,
  freshClone,
}) => {
  test.setTimeout(180_000);
  await openEvidencePage(page, 'A fresh clone, pnpm app:setup, pnpm dev');
  const clone = await test.step('Clone the repository into an empty folder', freshClone);

  await test.step('Run pnpm app:setup there', async () => {
    expect((await run(page, ['pnpm', 'app:setup'], clone)).exitCode).toBe(0);
  });
  const origin = await test.step('Run pnpm dev there', async () => {
    const answersAt = await clone.startApp();
    await caption(page, `pnpm dev is running in the clone. The app answers at ${answersAt}`);
    return answersAt;
  });

  await test.step('Open the app: the sign-in screen with the Nucleate logo', async () => {
    const firstContent = await watchFirstContent(page);
    await page.goto(origin);
    await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
    const logo = page.getByRole('img', { name: 'Nucleate' });
    await expect(logo).toBeVisible();
    await expect(logo).toBeInViewport({ ratio: 1 });
    // A broken image still has its name, so check that the picture itself arrived.
    expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    // And that it was drawn with the card, not a moment after it.
    expect(await firstContent()).toEqual({ pictures: 1, arrived: 1 });
    // The probe is a race against a picture that is fetched: it would fail by turns. This is the
    // certain part. The picture is in the page itself, so there is nothing that could come late.
    await expect(logo).toHaveAttribute('src', /^data:image\//);
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Email me a sign-in link' })).toBeVisible();
    await expect(page.getByText('We email you a link that signs you in.')).toBeVisible();
    await hold(page);
  });
});

/** What the doctor said about one thing that is missing: its line, and the fix under it. */
function saidAbout(output: string, what: string): string {
  const lines = output.split('\n').map((line) => line.trim());
  const at = lines.findIndex((line) => line.startsWith('missing') && line.includes(what));
  return lines.slice(at, at + 2).join('\n');
}

test('AC2: app:doctor says in plain words what is missing and how to fix it', async ({
  page,
}, testInfo) => {
  await openEvidencePage(page, 'pnpm app:doctor');

  await test.step('On a machine with everything, it says so', async () => {
    const { exitCode, output } = await run(page, ['pnpm', 'app:doctor']);
    expect(exitCode).toBe(0);
    expect(output).toMatch(/ok +Node/);
    expect(output).toMatch(/ok +pnpm/);
    expect(output).toMatch(/ok +Chromium/);
    expect(output).toMatch(/ok +ffmpeg/);
    expect(output).toMatch(/ok +ffprobe/);
    expect(output).toMatch(/ok +unzip/);
    expect(output).toContain('Everything this project needs is here.');
  });

  await test.step('Without a browser, it names the browser and the command that installs it', async () => {
    const env = { PLAYWRIGHT_BROWSERS_PATH: testInfo.outputPath('no-browsers') };
    const { exitCode, output } = await run(page, ['pnpm', 'app:doctor'], { env });
    expect(exitCode).toBe(1);
    expect(output).toMatch(/missing +Chromium, the browser the tests run in/);
    expect(output).toContain('Fix: Run `pnpm exec playwright install chromium`.');
    // The doctor's answer is longer than a screen of the video: the two lines this step is about.
    await show(page, 'About the browser, it said', saidAbout(output, 'Chromium'));
  });

  await test.step('Without pnpm, it names pnpm and the command that installs it', async () => {
    const onlyNode = testInfo.outputPath('only-node');
    await mkdir(onlyNode, { recursive: true });
    await symlink(process.execPath, join(onlyNode, 'node'));
    const { exitCode, output } = await run(page, ['node', 'scripts/doctor.mjs'], {
      env: { PATH: onlyNode },
    });
    // The link does not stay in the results folder. What a failed run keeps of that folder on
    // GitHub follows a link, and kept the whole Node program with it: 46 MB of a 47 MB artifact.
    await rm(onlyNode, { recursive: true });
    expect(exitCode).toBe(1);
    expect(output).toMatch(/missing +pnpm 10 or newer \(this machine has none\)/);
    expect(output).toMatch(/Fix: Run `npm install --global pnpm@[\d.]+`\./);
    await show(page, 'About pnpm, it said', saidAbout(output, 'pnpm'));
  });
});

test('AC3: the demo data has Alpha and Beta, each with a lead, a coordinator and three members', async ({
  page,
  request,
}) => {
  await openEvidencePage(page, 'The demo data');

  await test.step('Reset the demo data with pnpm seed', async () => {
    expect((await run(page, ['pnpm', 'seed'])).exitCode).toBe(0);
  });
  const headers = { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` };
  const chapters = await test.step('Read the chapters from the running app', async () => {
    const path = '/api/demo/chapters';
    const list = chapterListSchema.parse(await (await request.get(path, { headers })).json());
    await show(page, `GET ${path}`, list.map((chapter) => chapter.name).join('\n'));
    return list;
  });
  const rosters = await test.step('Read each chapter’s people, one chapter at a time', async () => {
    const read = [];
    for (const { slug } of chapters) {
      const path = `/api/demo/chapters/${slug}/roster`;
      const roster = rosterSchema.parse(await (await request.get(path, { headers })).json());
      const people = roster.members.map((member) => `${member.role.padEnd(12)} ${member.name}`);
      await show(page, `GET ${path}`, people.join('\n'));
      read.push(roster);
    }
    return read;
  });

  await test.step('Two chapters, each with a lead, a coordinator and three members', () => {
    expect(chapters.map((chapter) => chapter.name)).toEqual(['Alpha', 'Beta']);
    expect(rosters.map((chapter) => chapter.name)).toEqual(['Alpha', 'Beta']);
    for (const chapter of rosters) {
      const roles = chapter.members.map((member) => member.role).sort();
      expect(roles, chapter.name).toEqual(['coordinator', 'lead', 'member', 'member', 'member']);
    }
  });
});

test('AC4: test, lint and typecheck pass on a fresh clone', async ({ page, freshClone }) => {
  // The fresh install and three repository checks reached the old four-minute limit on CI.
  test.setTimeout(7 * 60_000);
  await openEvidencePage(page, 'A fresh clone: pnpm test, pnpm lint, pnpm typecheck');
  const clone = await test.step('Clone the repository into an empty folder', freshClone);

  await test.step('Install its packages', async () => {
    expect((await run(page, ['pnpm', 'install'], clone)).exitCode).toBe(0);
  });
  for (const check of ['test', 'lint', 'typecheck']) {
    await test.step(`pnpm ${check} passes`, async () => {
      expect((await run(page, ['pnpm', check], clone)).exitCode).toBe(0);
    });
  }
});
