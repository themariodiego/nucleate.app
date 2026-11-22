import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { expect, type Page, type Route } from '@playwright/test';
import { brandDrawing } from '../scripts/lib/brand-drawing.mjs';
import { appOrigin } from '../scripts/lib/local-settings.mjs';
import { desktop, frame, phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { titleCard } from './support/captions';
import {
  caption,
  captionWhile,
  closeUp,
  hold,
  openEvidencePage,
  run,
  show,
  showPicture,
  test,
  type DemoPerson,
} from './support/evidence';
import { closeUpOn, Film, inFrame, type Box } from './support/film';
import { inner, runTests } from './support/inner-run';
import { drawingCarriedBy, inkOf, intrudersWithin, misfits } from './support/measure';
import { smoke } from './support/smoke';
import { blackBlockOf, captionLettersOf, frameOf, lightOf, probe, scenesOf } from './support/video';

const repository = join(import.meta.dirname, '..');

// No test here leans on another, and two of them run the smoke test with the project's own commands.
test.describe.configure({ mode: 'parallel', timeout: 120_000 });

const runSmoke = (page: Page, script: 'e2e' | 'e2e:evidence', output: string) =>
  runTests(page, script, output, ['e2e/smoke.spec.ts']);

test('AC1: pnpm e2e runs the smoke test quickly, and pnpm e2e:evidence plays it at human pace into a 1280 by 720 video with a title card and a caption for each step', async ({
  page,
}, testInfo) => {
  await openEvidencePage(page, 'The smoke test: fast for a builder, at human pace for a viewer');

  const fast = await test.step('pnpm e2e runs the smoke test quickly', async () => {
    const tests = await runSmoke(page, 'e2e', testInfo.outputPath('fast'));
    const quick = tests.find(({ project }) => project === 'verify');
    expect(quick?.status).toBe('passed');
    const filmed = quick?.attachments.filter(({ name }) => name === 'video');
    expect(filmed, 'A fast run films nothing').toEqual([]);
    return (quick?.duration ?? 0) / 1000;
  });

  const plays = 'pnpm e2e:evidence plays the same test for a viewer and saves a video';
  const played = await test.step(plays, async () => {
    // The run prints nothing while it plays, for about as long as its video is. The caption says
    // so, and counts the seconds, or this film would stand still and read as one that stopped.
    const [recorded] = await captionWhile(
      page,
      {
        during:
          'pnpm e2e:evidence is playing the smoke test at human pace. That takes about half a minute.',
        after: plays,
      },
      runSmoke(page, 'e2e:evidence', testInfo.outputPath('played')),
    );
    expect(recorded).toMatchObject({ project: 'evidence', status: 'passed' });
    const video = recorded?.attachments.find(({ name }) => name === 'video')?.path;
    if (!recorded?.steps || !video) throw new Error('The run saved no video, or no steps.');
    return { video, title: recorded.title, steps: recorded.steps };
  });

  await test.step('The video is 1280 by 720, and long enough for a title card and a rest on every step', async () => {
    const { width, height, seconds } = await probe(played.video);
    expect({ width, height }).toEqual({ width: 1280, height: 720 });
    // Human pace is what a recording adds: three seconds or more of title card, and two or more on
    // each step. The video is held to that by itself, and the next step reads each rest from its
    // frames. It is not compared with how long the fast run took: that is another run, and a busy
    // machine slows the two by different amounts.
    const rests = 3 + 2 * played.steps.length;
    expect(seconds, 'Seconds of video').toBeGreaterThanOrEqual(rests);
    await show(
      page,
      'The video file, read with ffprobe',
      `${width} by ${height} pixels\n${seconds.toFixed(1)} seconds long\n` +
        `The fast run took ${fast.toFixed(1)} seconds`,
    );
  });

  await test.step('It opens on a title card, and every step has a caption that stays long enough to read', async () => {
    expect(played.steps.length, 'Steps of the smoke test').toBeGreaterThan(2);
    const names = ['the title card', ...played.steps.map(({ title }) => `“${title}”`)];
    // Read from the frames of the video file, not from what the run says it showed.
    const scenes = await scenesOf(played.video);
    expect(scenes.map(({ shows }) => shows)).toEqual([
      'title card',
      ...played.steps.map(() => 'caption'),
    ]);
    expect(scenes[0]?.from, 'Seconds before the title card').toBe(0);
    // A viewer reads about sixteen letters a second: the card stays that long, three to six seconds.
    const toRead = Math.min(6, Math.max(3, 0.06 * `SMOKE ${played.title}`.length));
    expect(scenes[0]?.seconds, 'Seconds the title card stays').toBeGreaterThanOrEqual(
      toRead - 0.25,
    );
    const said = scenes.reduce((sum, { seconds }) => sum + seconds, 0);
    const { seconds: whole } = await probe(played.video);
    expect(said / whole, 'The share of the video with a title or a caption on it').toBeGreaterThan(
      0.9,
    );
    for (const [at, { from, seconds }] of scenes.entries()) {
      expect(seconds, `Seconds on screen: ${names[at]}`).toBeGreaterThanOrEqual(2);
      const frame = await frameOf(played.video, from + 1);
      await showPicture(page, `${from + 1} seconds in: ${names[at]}`, frame);
    }
  });

  await test.step('The recording also leaves an MP4 copy, which every phone plays', async () => {
    const copy = await probe(played.video.replace(/\.webm$/, '.mp4'));
    expect(copy).toMatchObject({ codec: 'h264', pixels: 'yuv420p', width: 1280, height: 720 });
    await show(
      page,
      'The MP4 copy, read with ffprobe',
      `${copy.codec}, ${copy.pixels}, ${copy.width} by ${copy.height} pixels, ${copy.seconds.toFixed(1)} seconds long.`,
    );
  });
});

test('AC2: a test signs in as a demo lead, coordinator or member, with no password and no real account', async ({
  page,
  context,
  as,
}) => {
  const people = [
    { person: 'alpha.lead', is: 'Asta Example, a lead of Alpha' },
    { person: 'alpha.coordinator', is: 'Aksel Example, a coordinator of Alpha' },
    { person: 'alpha.member2', is: 'Anton Example, a member of Alpha' },
  ] as const;
  for (const { person, is } of people) {
    await test.step(`as('${person}') signs in ${is}`, async () => {
      await as(person);
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
      await expect(page.getByText(`You are signed in as ${is}.`)).toBeVisible();
    });
  }

  await test.step('Nobody typed a password: the session is a cookie that the page cannot read', async () => {
    // What the browser holds, without the cookie's value: that stays out of every report and video.
    const cookies = (await context.cookies()).map(({ name, httpOnly, secure, sameSite }) => ({
      name,
      httpOnly,
      secure,
      sameSite,
    }));
    expect(cookies).toEqual([
      { name: '__Host-session', httpOnly: true, secure: true, sameSite: 'Lax' },
    ]);
    const readByScripts = await page.evaluate(() => document.cookie);
    expect(readByScripts).toBe('');
    await expect(page.locator('input')).toHaveCount(0);

    await openEvidencePage(page, 'How the three were signed in');
    await show(
      page,
      'The one cookie the browser holds. Its value is not shown',
      cookies
        .flatMap((cookie) => Object.entries(cookie))
        .map(([flag, value]) => `${flag.padEnd(9)} ${value}`)
        .join('\n'),
    );
    await show(
      page,
      'What a script on the home screen reads from document.cookie',
      JSON.stringify(readByScripts),
    );
  });

  await test.step('No real account: the door opens for the people of the demo data only', async () => {
    // Since story 1.5 the door asks for no token: behind it is the demo data alone. It answers a
    // request from the app's own page, which a browser vouches for and no other site can forge.
    const door = '/api/demo/session';
    const answered = async (person: string, headers: Record<string, string> = {}) => {
      const answer = await page.request.post(`${door}/${person}`, { headers });
      return `${answer.status()} ${answer.statusText()}`;
    };

    const stranger = await answered('alpha.nobody', { Origin: appOrigin() });
    expect(stranger).toBe('404 Not Found');
    await expect(as('alpha.nobody' as DemoPerson)).rejects.toThrow('status 404');
    await show(page, `POST ${door}/alpha.nobody from the app’s own page`, stranger);

    const fromElsewhere = await answered('alpha.lead', { Origin: 'https://elsewhere.example' });
    expect(fromElsewhere).toBe('403 Forbidden');
    await show(page, `POST ${door}/alpha.lead from a page of another site`, fromElsewhere);
  });
});

test('AC3: the smoke test also passes on a phone-sized screen', async ({ page }, testInfo) => {
  await openEvidencePage(page, 'The smoke test on a phone-sized screen');

  const onPhone =
    await test.step('pnpm e2e runs the smoke test at desktop size and at phone size', async () => {
      const tests = await runSmoke(page, 'e2e', testInfo.outputPath('run'));
      expect(tests.map(({ project, status }) => `${project}: ${status}`)).toEqual([
        'verify: passed',
        'phone: passed',
      ]);
      return tests[1];
    });

  await test.step('The phone-sized run is Chromium in a window of 390 by 844 with touch', async () => {
    const window = onPhone?.annotations.find(({ type }) => type === 'window')?.description;
    expect(window).toBe('390 by 844, with touch');
    await show(page, 'The window the phone-sized run measured itself', window ?? '');
    for (const [name, what] of [
      ['home', 'the home screen, signed in as a demo member'],
      ['screenshot', 'the sign-in screen it ended on, signed out again'],
    ] as const) {
      const picture = onPhone?.attachments.find((attached) => attached.name === name)?.path;
      if (!picture) throw new Error(`The phone-sized run saved no picture named ${name}.`);
      await showPicture(page, `From the phone-sized run: ${what}`, await readFile(picture));
    }
  });
});

test(
  'AC4: signed in as a demo member, the smoke test reaches the home screen; signed out, it sees only the sign-in screen',
  smoke,
);

// The four widths the standards name, each with the height of a screen that wide.
const windows = [
  { width: 360, height: 800 },
  phone.viewport,
  { width: 768, height: 1024 },
  desktop.viewport,
];

/** Where the logo and the card stand in the window: what must not move when an answer arrives. */
const placed = (page: Page) =>
  Promise.all(
    [
      page.getByRole('img', { name: 'Nucleate' }),
      page.getByRole('main').locator('> :last-child'),
    ].map((part) => part.boundingBox()),
  );

/**
 * Keeps the answers to a request back, so that a screen stays as it is while it waits. `answer`
 * lets them through and `fail` loses them, as a dropped connection would.
 */
async function holdBack(page: Page, path: string) {
  const waiting: Route[] = [];
  let holding = true;
  await page.route(path, (route) => (holding ? void waiting.push(route) : route.continue()));
  const end = async (each: (route: Route) => Promise<void>) => {
    holding = false;
    await Promise.all(waiting.map(each));
    await page.unroute(path);
  };
  return {
    answer: () => end((route) => route.continue()),
    fail: () => end((route) => route.abort()),
  };
}

test('The home screen fits a phone and a desktop, keeps its place while it loads, passes the accessibility check, and says so when it cannot load', async ({
  page,
  as,
}) => {
  await as('beta.coordinator');
  const me = '**/api/c/beta/me';
  const signedInAs = page.getByText('You are signed in as Bjarke Sample, a coordinator of Beta.');
  const waiting = page.locator('main[aria-busy="true"]');

  for (const { width, height } of windows) {
    await test.step(`In a window ${width} pixels wide the home screen fits, and stands where its skeleton stood`, async () => {
      await page.setViewportSize({ width, height });
      const answers = await holdBack(page, me);
      await page.goto('/beta/home');
      await expect(waiting).toBeVisible();
      const skeleton = await placed(page);
      await answers.answer();
      await expect(signedInAs).toBeVisible();
      expect(
        await placed(page),
        'The logo and the card, against where the skeleton had them',
      ).toEqual(skeleton);
      expect(await misfits(page), 'Nothing sticks out sideways or is cut off').toEqual([]);
      await expectNoAccessibilityViolations(page);
    });
  }

  const answers =
    await test.step('While the answer is on its way, the card shows the shape of what is coming', async () => {
      const held = await holdBack(page, me);
      await page.reload();
      await expect(waiting).toBeVisible();
      await expect(signedInAs).toBeHidden();
      await expectNoAccessibilityViolations(page);
      return held;
    });

  await test.step('When no answer comes, the screen says so and offers another try', async () => {
    await answers.fail();
    await expect(page.getByText('This screen could not be loaded', { exact: true })).toBeVisible();
    await expect(waiting).toBeHidden();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Try again asks once more, and the home screen is there', async () => {
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
    await expect(signedInAs).toBeVisible();
  });

  await test.step('The home screen of a chapter this person is not in is not there', async () => {
    await page.goto('/alpha/home');
    await expect(page.getByText('There is no chapter here for you', { exact: true })).toBeVisible();
    await expect(page.getByText('Alpha')).toHaveCount(0);
  });
});

test('While the app asks who is signed in, it shows the logo, and nothing moves when the answer comes', async ({
  page,
}) => {
  const session = '**/api/session';
  const waiting = page.locator('main[aria-busy="true"]');
  const signIn = page.getByRole('heading', { name: 'Sign in to your chapter' });

  // A step for each width, so that the film rests on each: on the empty card, and then on the
  // sign-in screen in its place. Every caption of this test is one line: the logotype is what it
  // shows, and a caption of two lines would cut it.
  for (const window of windows) {
    await test.step(`${window.width} pixels wide: the logo, and a card with nothing in it yet`, async () => {
      await page.setViewportSize(window);
      const answers = await holdBack(page, session);
      await page.goto('/');
      await expect(waiting).toBeVisible();
      await expect(page.getByRole('img', { name: 'Nucleate' })).toBeVisible();
      const before = await placed(page);
      await hold(page);
      await answers.answer();
      await expect(signIn).toBeVisible();
      expect(await placed(page), `The logo and the card at ${window.width} pixels wide`).toEqual(
        before,
      );
      await caption(
        page,
        `${window.width} pixels wide: the sign-in screen stands where they stood`,
      );
    });
  }

  const answers =
    await test.step('Not yet known who is signed in: the logo and an empty card', async () => {
      await page.setViewportSize(frame);
      const held = await holdBack(page, session);
      await page.goto('/');
      await expect(waiting).toBeVisible();
      await expect(page.getByRole('img', { name: 'Nucleate' })).toBeVisible();
      await expect(signIn).toBeHidden();
      await expect(page.getByLabel('Email')).toBeHidden();
      await expectNoAccessibilityViolations(page);
      return held;
    });

  await test.step('Nobody is: the sign-in screen', async () => {
    await answers.answer();
    await expect(signIn).toBeVisible();
    await expect(waiting).toBeHidden();
    await expect(page.getByLabel('Email')).toBeEditable();
  });

  await test.step('Enter in the field, once it is there, is answered', async () => {
    const held = await holdBack(page, session);
    await page.goto('/');
    await expect(waiting).toBeVisible();
    // The empty card has no field to reach. Reaching for the field waits until there is one. A
    // field that is there unseen would take the keyboard to nowhere, and the press after it would
    // be lost (story 1.2's short window).
    const reached = page.getByLabel('Email').focus();
    await held.answer();
    await reached;
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').getByText('Nothing was sent.')).toBeVisible();
  });
});

test('pnpm look saves a picture of a screen at phone and at desktop size, signed in as a demo person', async ({
  page,
}) => {
  await openEvidencePage(page, 'pnpm look');

  await test.step('pnpm look /alpha/home --as alpha.lead saves two pictures, named by screen and person', async () => {
    const { exitCode, output } = await run(page, [
      ...['pnpm', 'look', '/alpha/home'],
      ...['--as', 'alpha.lead'],
    ] as const);
    expect(exitCode).toBe(0);
    for (const [size, width] of [
      ['phone', phone.viewport.width * phone.deviceScaleFactor],
      ['desktop', desktop.viewport.width],
    ] as const) {
      // In a folder of its own: a test run clears `test-results`, and these are for after it.
      const file = `look/alpha-home.alpha.lead.${size}.png`;
      expect(output).toContain(file);
      const picture = await readFile(file);
      expect(picture.readUInt32BE(16), `Pixels across, ${size}`).toBe(width);
      await showPicture(page, file, picture);
    }
  });

  await test.step('Asked for somebody who is not in the demo data, it says so in plain words', async () => {
    const { exitCode, output } = await run(page, [
      ...['pnpm', 'look', '/alpha/home'],
      ...['--as', 'alpha.nobody'],
    ] as const);
    expect(exitCode).toBe(1);
    expect(output).toContain('Nobody called alpha.nobody is in the demo data.');
    expect(output).toContain('alpha.lead, alpha.coordinator, alpha.member1');
    expect(output, 'No stack trace').not.toMatch(/^\s+at .+:\d+/m);
  });

  await test.step('The page that shows all this names no folder of this machine', async () => {
    // pnpm prints the folder it runs a script in. A video must not show where somebody keeps their work.
    expect(process.cwd()).toBe(repository);
    await expect(page.locator('body')).not.toContainText(repository);
    await expect(page.locator('body')).toContainText(`> node scripts/look.mjs`);
  });
});

test('A film’s title card draws the brand’s white logotype from its vector file, on black, with its own height clear', async ({
  page,
}) => {
  const logotype = brandDrawing('Nucleate-Logotype-RGB-Negative.svg', 'white');
  // A title card is drawn for the frame of the video, on a page of its own. This is the card a
  // film is cut with: it takes its logotype itself, so no film can be handed the black one.
  await page.setViewportSize(frame);
  await page.setContent(
    titleCard('NA-15', 'AC1: a video with a title card and a caption for each step'),
  );
  const logo = page.getByRole('img', { name: 'Nucleate' });
  await expect(logo).toBeVisible();

  await test.step('The card carries the brand’s file as it is, and the browser draws it in white on black', async () => {
    expect(await drawingCarriedBy(logo), 'The drawing the card carries').toBe(logotype.file);
    const { darkest } = await inkOf(logo);
    expect(darkest, 'The darkest solid pixel of the logotype, from 0 to 255').toBeGreaterThan(239);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
      'rgb(0, 0, 0)',
    );
  });

  await test.step('It is 44 pixels high, not stretched, and nothing is within its own height of it', async () => {
    const box = await logo.boundingBox();
    if (!box) throw new Error('The logotype has no box.');
    expect(box.height, 'The height of the logotype').toBe(44);
    expect(box.width / box.height, 'Its width for its height').toBeCloseTo(
      logotype.width / logotype.height,
      2,
    );
    expect(await intrudersWithin(logo, box.height), 'Inside the clear space').toEqual([]);
  });
});

test('An evidence page is a page of its own: what the screen before it had under way does not go on', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
  // What the page of a stopped `pnpm dev` does: it waits for the app to answer again, and then
  // loads itself anew. On an evidence page that would bring the app back over the evidence, or
  // break off the test's next visit to the app (story 1.2's third criterion stops and starts one).
  await page.evaluate(() => {
    setTimeout(() => {
      location.reload();
    }, 1000);
  });

  await openEvidencePage(page, 'An evidence page, opened over a screen of the app');
  await page.clock.runFor(2000);

  await expect(page.getByRole('heading', { name: 'An evidence page, opened' })).toBeVisible();
});

// The test under this one is run by the one after it, as a recording, and by no other run: it is
// tagged `inner`. In a fast run it would prove nothing: there the trace takes pictures too, the
// browser is already handing them over when a film asks for them, and it refuses nothing.
const setOff = 'A page is filmed though it was on its way to another document when filming started';
test(setOff, inner, async ({ browser }, testInfo) => {
  // The browser refuses to start handing over pictures of a page that is between two documents,
  // and nobody is told: the film then never gets a picture, whatever the page goes on to show.
  // (The recording of criterion 3 opens an evidence page as its first act, and once had no video.)
  // A page is between two documents for a few milliseconds, and which ones depends on the machine:
  // so this films several pages, each a little later after it set off. On this machine three in
  // four of those filmed after 2, 3 and 5 ms were refused. The pages are in a context of the
  // test's own, which a recording does not film: these films are the only ones.
  const context = await browser.newContext({ viewport: frame });
  for (const [at, later] of [1, 2, 3, 4, 5, 6, 8].entries()) {
    await test.step(`Filming starts ${later} ms after the page set off`, async () => {
      const page = await context.newPage();
      const arrived = page.goto('about:blank');
      await wait(later);
      const film = await Film.start(page, testInfo.outputPath(`film-${at}`));
      await arrived;
      await page.setContent('<h1>A page that stands still from here on</h1>');
      const pictures = async () => {
        await page.screenshot(); // makes the browser draw the page again, as a rest does
        return film.taken.length;
      };
      await expect.poll(pictures, 'Pictures the film has of the page').toBeGreaterThan(0);
    });
  }
  await context.close();
});

test('A recording films a page that was between two documents when filming started', async ({
  page,
}, testInfo) => {
  await openEvidencePage(page, 'Filming a page that is on its way to another document');
  const which = ['e2e/na-15.spec.ts', '--grep', setOff];
  const tests = await runTests(page, 'e2e:evidence', testInfo.outputPath('set-off'), which);
  expect(tests.map(({ title, project, status }) => ({ title, project, status }))).toEqual([
    { title: setOff, project: 'evidence', status: 'passed' },
  ]);
});

// The two tests under this are filmed by the one after them, and by no other run (`inner`). The
// first must fail: its caption takes two lines of the frame, and the logotype of the sign-in screen
// stands where the second line ends.
const twoLines = 'Signed out, in a window as large as the frame, under a caption of two lines';
const cutsTheLogotype = 'A caption of two lines along the top, over the sign-in screen';
test(cutsTheLogotype, inner, async ({ page }) => {
  await test.step(twoLines, async () => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
  });
});
const sparesTheLogotype = 'The same caption along the bottom, under the sign-in screen';
test(sparesTheLogotype, inner, async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
  await caption(page, twoLines, 'bottom');
});

test('A recording stops at a caption that cuts the logotype, and takes the same words along the bottom', async ({
  page,
}, testInfo) => {
  await openEvidencePage(page, 'A caption and the Nucleate logotype');

  const [stopped, spared] =
    await test.step('pnpm e2e:evidence films the sign-in screen twice, under the same two lines of caption', async () => {
      const which = ['e2e/na-15.spec.ts', '--grep', `${cutsTheLogotype}|${sparesTheLogotype}`];
      const output = testInfo.outputPath('logotype');
      const tests = await runTests(page, 'e2e:evidence', output, which, 1);
      expect(tests.map(({ title, status }) => ({ title, status }))).toEqual([
        { title: cutsTheLogotype, status: 'failed' },
        { title: sparesTheLogotype, status: 'passed' },
      ]);
      return tests;
    });

  await test.step('Along the top the caption would cut the logotype: that recording fails, and says what to do', async () => {
    const said = stripVTControlCharacters(stopped?.error?.message ?? '');
    expect(said).toContain(
      'The caption cuts the Nucleate logotype: its strip takes rows 0 to 121 of the frame. ' +
        'Say it in fewer words, or lay it along the bottom.',
    );
    await show(page, `“${cutsTheLogotype}” failed with`, said.split('\n', 1)[0] ?? '');
  });

  await test.step('Along the bottom the logotype is whole: read from the video, nothing lies along its top but the title card', async () => {
    const video = spared?.attachments.find(({ name }) => name === 'video')?.path;
    if (!video) throw new Error('The recording that passed saved no video.');
    expect((await scenesOf(video)).map(({ shows }) => shows)).toEqual(['title card']);
    const below = await scenesOf(video, 'bottom');
    expect(below.map(({ shows }) => shows)).toEqual(['title card', 'caption']);
    const [, strip] = below;
    expect(strip?.seconds, 'Seconds the caption stays along the bottom').toBeGreaterThanOrEqual(3);
    const from = (strip?.from ?? 0) + 1;
    await showPicture(page, `${from} seconds in: “${twoLines}”`, await frameOf(video, from));
  });
});

// The four tests under this are filmed by the one after them, which reads their videos, and are
// left out of every other run (`inner`). They come from a `test` with a fixture of its own, as a
// later story's spec will: the captions and the pace have to come with it.
const filmed = test.extend<{ signedOutIn: (width: number) => Promise<void> }>({
  signedOutIn: async ({ page }, use) => {
    await use(async (width) => {
      await page.setViewportSize({ width, height: 720 });
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
    });
  },
});
const twoWindows = 'The sign-in screen in a narrow window and in a wide one';
filmed(twoWindows, inner, async ({ signedOutIn }, testInfo) => {
  const time = testInfo.timeout;
  for (const width of [360, 1280]) {
    await filmed.step(`Signed out, in a window ${width} pixels wide`, () => signedOutIn(width));
  }
  // A rest is the viewer's time, and a recording adds it to the time the test has.
  testInfo.annotations.push({ type: 'time added', description: `${testInfo.timeout - time}` });
});
const noStep = 'The sign-in screen, in a test with no step';
filmed(noStep, inner, async ({ page, signedOutIn }) => {
  await signedOutIn(1280);
  // A picture of something taller than the window, as a test that reads colours takes. The browser
  // makes the window taller for the moment it takes, and a film must not show that moment.
  await page.setViewportSize({ width: 1280, height: 360 });
  await page.getByRole('main').screenshot();
});
const pageInStep = 'A caption of three words, and an evidence page opened inside a step';
filmed(pageInStep, inner, async ({ page, signedOutIn }) => {
  await signedOutIn(1280);
  await caption(page, 'Three words only.');
  // Opening an evidence page writes the whole document anew. The step's caption must outlive that.
  await filmed.step('This step has started, and now opens an evidence page', () =>
    openEvidencePage(page, 'A page opened by a step that had already started'),
  );
});
const longWait = 'A page that stands still through a wait of eight seconds';
filmed(longWait, inner, async ({ page }) => {
  await openEvidencePage(page, 'Nothing on this page changes while the test waits');
  const said = { during: 'Waiting for eight seconds.', after: 'The wait is over.' };
  await captionWhile(page, said, wait(8000));
});

test('A caption is as tall in the video of a narrow window as of a wide one, tall enough to read on a phone, and no video is without one', async ({
  page,
}, testInfo) => {
  await openEvidencePage(page, 'The captions of a video');

  const videos =
    await test.step('pnpm e2e:evidence films four tests: two windows, no step, an evidence page opened inside a step, and a long wait', async () => {
      const titles = [twoWindows, noStep, pageInStep, longWait];
      const which = ['e2e/na-15.spec.ts', '--grep', titles.join('|')];
      const tests = await runTests(page, 'e2e:evidence', testInfo.outputPath('filmed'), which);
      expect(tests.map(({ title, project, status }) => ({ title, project, status }))).toEqual(
        titles.map((title) => ({ title, project: 'evidence', status: 'passed' })),
      );
      // A recording plays one test at a time: none of these began while another was being played.
      const played = tests.map(({ title, startTime, duration }) => {
        const began = Date.parse(startTime);
        return { title, began, ended: began + duration };
      });
      const beside = played.filter(({ began }, at) =>
        played.some((other, its) => its !== at && other.began <= began && began < other.ended),
      );
      expect(
        beside.map(({ title }) => title),
        'Tests that began while another was being played',
      ).toEqual([]);
      const [windows, wordless, inStep, waited] = tests.map(
        ({ attachments }) => attachments.find(({ name }) => name === 'video')?.path,
      );
      if (!windows || !wordless || !inStep || !waited)
        throw new Error('The run did not save four videos.');
      const added = tests[0]?.annotations.find(({ type }) => type === 'time added')?.description;
      return { windows, wordless, inStep, waited, added: Number(added) };
    });
  const video = videos.windows;

  await test.step('The rests were the viewer’s time: the test that rested twice had four seconds or more added to its own', async () => {
    // A test may take in a recording what it may take in a fast run. Its rests come on top.
    expect(videos.added, 'Milliseconds added to the time the test had').toBeGreaterThanOrEqual(
      2 * 2000,
    );
    await show(
      page,
      'Milliseconds of rest added to the time the first test had',
      `${videos.added}`,
    );
  });

  await test.step('Read from the frames of the video, the letters of both captions are the same height: 40 pixels or more', async () => {
    const scenes = await scenesOf(video);
    const captions = scenes.filter(({ shows, seconds }) => shows === 'caption' && seconds >= 2);
    expect(captions.length, 'Captions that stay two seconds or more: one for each window').toBe(2);
    const measured = [];
    for (const [at, { from }] of captions.entries()) {
      const letters = await captionLettersOf(video, from + 1);
      const window = at === 0 ? 'the window 360 pixels wide' : 'the window 1280 pixels wide';
      await showPicture(
        page,
        `Over ${window}: ${letters.lines} line, letters ${letters.height} pixels high`,
        await frameOf(video, from + 1),
      );
      measured.push(letters);
    }
    const [narrow, wide] = measured;
    expect(
      narrow,
      'The caption over the narrow window, against the one over the wide window',
    ).toEqual(wide);
    // The video is shown 390 pixels wide on a phone held upright: 40 pixels of it are 12 there.
    expect(wide?.height, 'Pixels from the top of an h to the foot of a p').toBeGreaterThanOrEqual(
      40,
    );
  });

  await test.step('The test with no step has its own name as the caption, from the title card to the end', async () => {
    const scenes = await scenesOf(videos.wordless);
    expect(scenes.map(({ shows }) => shows)).toEqual(['title card', 'caption']);
    const [title, caption] = scenes;
    const { seconds: whole } = await probe(videos.wordless);
    expect(caption?.seconds, 'Seconds the caption is on screen').toBeGreaterThanOrEqual(2);
    expect(
      ((title?.seconds ?? 0) + (caption?.seconds ?? 0)) / whole,
      'The share of the video with a title or a caption on it',
    ).toBeGreaterThan(0.9);
    const from = (caption?.from ?? 0) + 1;
    await showPicture(
      page,
      `${from} seconds in: “${noStep}”`,
      await frameOf(videos.wordless, from),
    );
  });

  await test.step('A caption of three words stays three seconds, and a step keeps its caption over an evidence page it opens itself', async () => {
    const scenes = await scenesOf(videos.inStep);
    expect(scenes.map(({ shows }) => shows)).toEqual(['title card', 'caption', 'caption']);
    const [, threeWords, overPage] = scenes;
    // Read four times a second, so three seconds are seen as eleven readings or more: 2.75 seconds.
    expect(threeWords?.seconds, 'Seconds the caption of three words stays').toBeGreaterThanOrEqual(
      2.75,
    );
    expect(
      overPage?.seconds,
      'Seconds the caption of the step stays, over the page the step opened',
    ).toBeGreaterThanOrEqual(2);
    const from = (overPage?.from ?? 0) + 1;
    await showPicture(
      page,
      `${from} seconds in: the caption over the page`,
      await frameOf(videos.inStep, from),
    );
  });

  await test.step('Over a wait in which the page stands still, the caption says so, and after five seconds says how long it has been', async () => {
    // What keeps the film of the first criterion from standing still for half a minute: read from
    // the video, the words along its top change while the page under them does not.
    const scenes = await scenesOf(videos.waited);
    expect(scenes.map(({ shows }) => shows)).toEqual([
      'title card',
      'caption',
      'caption',
      'caption',
    ]);
    const [, waiting, counted, over] = scenes;
    // The count comes after five seconds, and stays until the wait is over, three seconds later.
    expect(waiting?.seconds, 'Seconds before the count').toBeGreaterThanOrEqual(4.5);
    expect(waiting?.seconds, 'Seconds before the count').toBeLessThanOrEqual(6.5);
    expect(counted?.seconds, 'Seconds the count stays').toBeGreaterThanOrEqual(1);
    expect(over?.seconds, 'Seconds of “The wait is over.”').toBeGreaterThanOrEqual(2);
    const from = (counted?.from ?? 0) + 1;
    await showPicture(
      page,
      `${from} seconds in: “Waiting for eight seconds. 5 seconds so far.”`,
      await frameOf(videos.waited, from),
    );
  });

  await test.step('The page this is shown on is set no smaller: all its words are 44 pixels or more', async () => {
    // An evidence page is filmed in a window the size of the frame, so its pixels are the video's.
    expect(page.viewportSize()).toEqual(frame);
    const sizes = await page.evaluate(() =>
      Array.from(document.querySelectorAll('body *'))
        .filter((element) => Array.from(element.childNodes).some((node) => node.nodeType === 3))
        .map((element) => parseFloat(getComputedStyle(element).fontSize)),
    );
    expect(sizes.length, 'Pieces of text on the page').toBeGreaterThan(3);
    expect(Math.min(...sizes), 'Pixels: the smallest type on the page').toBeGreaterThanOrEqual(44);
  });
});

// Close-ups (answer A19, decision S25): from Epic 2 on a step names what it is about, and its film
// moves in on that.
test('A close-up holds all that a step is about, clear of the caption, in the frame’s own proportions and no closer than 8 to 3, and is the whole frame when it can be no less', () => {
  type Edges = [left: number, top: number, right: number, bottom: number];
  const across = (part?: Box) => (part ? part.right - part.left : 0);
  const down = (part?: Box) => (part ? part.bottom - part.top : 0);
  // The strip of a caption: one line along the top, two lines, and one line along the bottom.
  const rows = (top: number, bottom: number) => ({ top, bottom });
  const [one, two, under] = [rows(0, 72), rows(0, 121), rows(648, 720)] as const;
  const corner: Edges = [8, 8, 108, 28];
  const card: Edges = [420, 190, 860, 420];
  type Shot = [of: string, parts: Edges[], width: number, strip?: typeof one, onPhone?: boolean];
  // In a window as large as the frame, 480 by 270 pixels fill the frame: type of 15 is 40 there. A
  // phone-sized window is 333 pixels of the frame wide, and its close-up holds all of them.
  const shots: Shot[] = [
    ['a button', [[452, 462, 828, 514]], 480],
    ['a link in a corner, with the caption along the bottom', [corner], 480, under],
    ['a card', [card], 544],
    ['the card under a caption of two lines', [card], 576, two],
    ['two things far apart', [corner, [1100, 650, 1272, 712]], frame.width],
    ['a thing scrolled out of the window', [[452, 900, 828, 952]], frame.width],
    ['nothing', [], frame.width],
    ['a row of a phone-sized window', [[0, 400, 390, 452]], 416, one, true],
  ];
  for (const [of, edges, width, strip = one, onPhone] of shots) {
    const window = onPhone ? phone.viewport : frame;
    const parts = edges.map(([left, top, right, bottom]) => ({ left, top, right, bottom }));
    const shot = closeUpOn(window, parts, strip);
    expect(across(shot), `Pixels of the frame across: ${of}`).toBe(width);
    expect(across(shot) / down(shot), `Proportions: ${of}`).toBe(frame.width / frame.height);
    expect(inFrame(frame, shot), `In the frame: ${of}`).toEqual(shot);
    // Nothing of a part is cut or under the caption: in the close-up all of it is there, larger
    // by as much as the frame is, and clear of the strip.
    for (const part of width < frame.width ? parts : []) {
      const [before, after] = [inFrame(window, part), inFrame(window, part, shot)];
      expect(across(after), `Across: ${of}`).toBeCloseTo((across(before) * frame.width) / width);
      expect(down(after), `Down: ${of}`).toBeCloseTo((down(before) * frame.width) / width);
      const hidden = after && after.top < strip.bottom && after.bottom > strip.top;
      expect(hidden, `Under the caption: ${of}`).toBe(false);
    }
  }
});

// The two tests under this are filmed by the one after them, and by no other run (`inner`). The
// second must fail: a caption of one line is clear of the logotype on the whole sign-in screen, and
// cuts it in the close-up on the words under it, which the step names and the film keeps clear.
const closeUps = 'A step that names the button it is about, between two steps that name nothing';
test(closeUps, inner, async ({ page }, testInfo) => {
  const time = testInfo.timeout;
  const button = page.getByRole('button', { name: 'Email me a sign-in link' });
  await test.step('The sign-in screen, whole', async () => {
    await page.goto('/');
    await expect(button).toBeVisible();
  });
  await test.step('Up close: its one black button', async () => {
    await expect(closeUp(button)).toBeEnabled();
  });
  await test.step('The whole screen again', async () => {
    await expect(page.getByLabel('Email')).toBeEditable();
  });
  // A rest is the viewer's time, and a recording adds it to the time the test has.
  testInfo.annotations.push({ type: 'time added', description: `${testInfo.timeout - time}` });
});
const logotypeInCloseUp =
  'A caption of one line, over a close-up that brings the logotype under it';
test(logotypeInCloseUp, inner, async ({ page }) => {
  await page.goto('/');
  await test.step('The heading and the line under it, close up', async () => {
    await expect(closeUp(page.getByRole('heading', { name: 'Sign in to your' }))).toBeVisible();
    await expect(closeUp(page.getByText('Sign-in links are not switched on'))).toBeVisible();
  });
  // The step that cuts the logotype is not the last: no later rest finds it, close up, for it.
  await test.step('The whole screen again', () => expect(page.getByLabel('Email')).toBeEditable());
});

test('A recording shows the whole screen and then moves in on what a step names, until its words can be read on a phone, and a fast run films nothing', async ({
  page,
}, testInfo) => {
  await openEvidencePage(page, 'Close-ups');

  type Run = Awaited<ReturnType<typeof runTests>>[number] | undefined;
  const rested = (run: Run) =>
    Number(run?.annotations.find(({ type }) => type === 'time added')?.description);

  await test.step('pnpm e2e runs the test that names a close-up without a rest, and films nothing', async () => {
    const which = ['e2e/na-15.spec.ts', '--grep', closeUps];
    const [fast] = await runTests(page, 'e2e', testInfo.outputPath('fast'), which);
    expect(fast).toMatchObject({ project: 'verify', status: 'passed' });
    expect(fast?.attachments.filter(({ name }) => name === 'video')).toEqual([]);
    expect(rested(fast), 'Milliseconds of rest in the fast run').toBe(0);
  });

  const [filmed, stopped] =
    await test.step('pnpm e2e:evidence films it, and a test whose close-up brings the logotype under its caption', async () => {
      const which = ['e2e/na-15.spec.ts', '--grep', `${closeUps}|${logotypeInCloseUp}`];
      const tests = await runTests(page, 'e2e:evidence', testInfo.outputPath('filmed'), which, 1);
      expect(tests.map(({ title, status }) => ({ title, status }))).toEqual([
        { title: closeUps, status: 'passed' },
        { title: logotypeInCloseUp, status: 'failed' },
      ]);
      // Two seconds on each of three steps, and before one of them a second on the whole screen
      // and 0.4 seconds on the way in.
      expect(rested(tests[0]), 'Milliseconds of rest in the recording').toBeGreaterThanOrEqual(
        7400,
      );
      return tests;
    });
  const video = filmed?.attachments.find(({ name }) => name === 'video')?.path;
  if (!video) throw new Error('The recording that passed saved no video.');
  const [, first, second, third] = await scenesOf(video);
  if (!first || !second || !third) throw new Error('The video has no caption for each step.');
  const [start, close] = [second.from + 0.5, second.from + second.seconds - 0.5];

  await test.step('Read from the video: the button where it was, then 8 to 3 as large, whole and not stretched, then where it was', async () => {
    const whole = await blackBlockOf(video, first.from + 1);
    const near = await blackBlockOf(video, close);
    // The step that names the button begins on the whole screen, so that a viewer sees where it
    // is, and so does the step after it: the film is back within a second of that step's caption.
    for (const at of [start, third.from + 0.75]) {
      const { width } = await blackBlockOf(video, at);
      expect(
        width / whole.width,
        `The button ${at} seconds in, against the first step`,
      ).toBeCloseTo(1, 1);
    }
    expect(near.width / whole.width, 'Times as wide in the close-up').toBeCloseTo(8 / 3, 1);
    expect(near.height / whole.height, 'Times as high in the close-up').toBeCloseTo(8 / 3, 1);
    expect(near.left, 'Pixels of the frame left of the button').toBeGreaterThan(0);
    expect(near.right, 'The right end of the button').toBeLessThan(frame.width - 1);
    // The film moves in and out, it does not jump, and it rests when it has arrived. The black
    // button makes a frame darker the closer the film is: 0 on the whole screen, 1 close up.
    const light = (await lightOf(video)).slice(Math.round(first.from * 25));
    const [far, dark] = [light[25] ?? 0, light[Math.round((close - first.from) * 25)] ?? 0];
    const way = light.map((grey) => (far - grey) / (far - dark));
    const between = way.filter((along) => along > 0.2 && along < 0.8).length;
    expect(between, 'Frames on the way in and on the way out').toBeGreaterThanOrEqual(6);
    const arrived = way.filter((along) => along > 0.9).length / 25;
    expect(arrived, 'Seconds on the close-up once the film is there').toBeGreaterThanOrEqual(2);
    // The button's words are set in 17 pixels. Shown 390 pixels wide, a line of them is 11 pixels
    // or more from the top of an l to the foot of a g in the close-up, and 4 on the whole screen.
    const onPhone = (letters: number) => (letters * 390) / frame.width;
    expect(onPhone(whole.letters), 'Its letters on a phone, on the whole screen').toBeLessThan(6);
    expect(onPhone(near.letters), 'Its letters on a phone, close up').toBeGreaterThanOrEqual(11);
    const heading = `${close} seconds in: letters ${near.letters} pixels high, ${whole.letters} before`;
    await showPicture(page, heading, await frameOf(video, close));
  });

  await test.step('The caption over the close-up is as large as over the whole screen: no caption is scaled', async () => {
    const [over, overCloseUp] = [
      await captionLettersOf(video, start),
      await captionLettersOf(video, close),
    ];
    expect(overCloseUp, 'The caption over the close-up, against the same one before it').toEqual(
      over,
    );
    expect(over.height, 'Pixels from the top of an h to the foot of a p').toBeGreaterThanOrEqual(
      40,
    );
  });

  await test.step('The close-up that brings the logotype under the caption stops its recording, and says what to do', async () => {
    const said = stripVTControlCharacters(stopped?.error?.message ?? '');
    expect(said).toContain(
      'The caption cuts the Nucleate logotype: its strip takes rows 0 to 72 of the frame. ' +
        'Say it in fewer words, or lay it along the bottom.',
    );
    await show(page, `“${logotypeInCloseUp}” failed with`, said.split('\n', 1)[0] ?? '');
  });
});

// Filmed by the test after it, and by no other run (`inner`): in a fast run the trace takes
// pictures too, at a size of its own, and every picture a film is handed is small.
const smallPictures =
  'A film handed a small picture among its own, and a film handed small pictures only';
test(smallPictures, inner, async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: frame });
  for (const [at, only] of [false, true].entries()) {
    const page = await context.newPage();
    await page.setContent('<h1>A page that stands still</h1>');
    // What the browser now and then hands over while a screenshot of a part of the page is taken:
    // the whole window, drawn to fit inside that part. Seen outside the suite, with the machine
    // busy: 50 by 28 pixels of a window 1280 by 720, during a screenshot of 50 by 50 of it.
    const part = { x: 0, y: 0, width: 50, height: 28 };
    const small = await page.screenshot({ type: 'jpeg', clip: part });
    const start = page.screencast.start.bind(page.screencast);
    page.screencast.start = (options = {}) =>
      start({
        ...options,
        onFrame: async (picture) => {
          if (!only) await options.onFrame?.(picture);
          await options.onFrame?.({ ...picture, data: small, timestamp: picture.timestamp + 0.5 });
        },
      });
    const film = await Film.start(page, testInfo.outputPath(`film-${at}`));
    await page.screenshot(); // makes the browser draw the page again, as a rest does
    const cut = film.cut(
      { story: 'NA-15', criterion: smallPictures },
      testInfo.outputPath(`cut-${at}`),
    );
    if (only) {
      await expect(cut).rejects.toThrow('only pictures smaller than the window they show');
    } else {
      expect(await cut, 'The video of the film that had pictures of its own').toBeDefined();
      expect(film.showing?.equals(small), 'It shows the small picture').toBe(false);
    }
  }
  await context.close();
});

test('A film leaves out a picture that the browser drew small, and refuses to be cut only when it was handed no other', async ({
  page,
}, testInfo) => {
  await openEvidencePage(page, 'A small picture among the pictures of a film');
  const which = ['e2e/na-15.spec.ts', '--grep', smallPictures];
  const tests = await runTests(page, 'e2e:evidence', testInfo.outputPath('small'), which);
  expect(tests.map(({ title, project, status }) => ({ title, project, status }))).toEqual([
    { title: smallPictures, project: 'evidence', status: 'passed' },
  ]);
});
