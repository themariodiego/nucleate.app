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
  captionBriefly,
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
import { closeUpOn, Film, inFrame, type Box, type Refusal } from './support/film';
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
      // Home is whole before the next person signs in: a request of this person's that is still
      // on its way would be refused once their session has ended, and the refusal takes the
      // browser's cookie with it, the next person's by then (story 3.3 gave Home a second card).
      await expect(page.getByRole('main').locator('[aria-busy="true"]')).toHaveCount(0);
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
    // Since story 4.3 Home carries its "What are you working on?" text input; there is still no
    // password or email sign-in field on the screen.
    await expect(page.locator('input[type="password"], input[type="email"]')).toHaveCount(0);
    await expect(page.getByLabel(/password/i)).toHaveCount(0);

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

/**
 * Where the logo and the card stand in the window: what must not move when an answer arrives. The
 * logo is the main content's first part; since story 2.7 a chapter's screen on a computer has the
 * rail's symbol in its place, and the logo's part is not drawn there (no box, before and after).
 */
const placed = (page: Page) =>
  Promise.all(
    [
      page.getByRole('main').locator('> :first-child'),
      page.getByRole('main').locator('> :last-child'),
    ].map((part) => part.boundingBox()),
  );

/** Home's feed can grow down the page. Its top and width, and all cards above it, stay put. */
async function homePlacement(page: Page) {
  const main = page.getByRole('main');
  const cards = main.locator('.rounded-card');
  await expect(cards).toHaveCount(6);
  const feed = await cards.nth(5).boundingBox();
  return {
    header: await page.getByRole('banner').boundingBox(),
    logo: await page.getByRole('banner').getByAltText('Nucleate', { exact: true }).boundingBox(),
    home: await cards.nth(0).boundingBox(),
    week: await cards.nth(1).boundingBox(),
    upNext: await cards.nth(2).boundingBox(),
    onboarding: await cards.nth(3).boundingBox(),
    notifications: await cards.nth(4).boundingBox(),
    feed: feed && { x: feed.x, y: feed.y, width: feed.width },
  };
}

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
  // Home's cards ask for their own rows once the chapter has answered who the member is, and each
  // waits as its own skeleton meanwhile. What is measured against the shell's skeleton is Home with
  // every answer in, or the measure would be of the cards' own skeletons when it came first, and a
  // skeleton short by a line would pass here and fall on a slower or a quicker machine (GitHub's
  // run on d486ac7). Beta's coordinator has no notifications. The feed has multiple pages, so
  // compare its width and starting position alongside the full cards and logo above it.
  const anythingBusy = page.locator('[aria-busy="true"]');

  for (const { width, height } of windows) {
    await test.step(`In a window ${width} pixels wide the home screen fits, and stands where its skeleton stood`, async () => {
      await page.setViewportSize({ width, height });
      const answers = await holdBack(page, me);
      await page.goto('/beta/home');
      await expect(waiting).toBeVisible();
      const skeleton = await homePlacement(page);
      await answers.answer();
      await expect(signedInAs).toBeVisible();
      await expect(anythingBusy).toHaveCount(0);
      expect(
        await homePlacement(page),
        'The logo, Home, My week, Up next, onboarding, notifications and the start of the feed remain in place',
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
    // The answer to Enter is the screen's toast, which says that a link could not be sent.
    await page.route('**/api/sign-in/links', (route) => route.abort());
    await page.keyboard.type('alpha.member1@nucleate.test');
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
test('A close-up has one size, holds all that a step named clear of the caption, shows a logotype whole or not at all, and is refused when it cannot', () => {
  type Edges = [left: number, top: number, right: number, bottom: number];
  const box = ([left, top, right, bottom]: Edges): Box => ({ left, top, right, bottom });
  const across = (part?: Box) => (part ? part.right - part.left : 0);
  const down = (part?: Box) => (part ? part.bottom - part.top : 0);
  // The strip of a caption: one line along the top, two lines, and one line along the bottom.
  const rows = (top: number, bottom: number) => ({ top, bottom });
  const [one, two, under] = [rows(0, 72), rows(0, 121), rows(648, 720)] as const;
  const button: Edges = [452, 462, 828, 514];
  const corner: Edges = [8, 8, 108, 28];
  // The sign-in screen's logotype and heading in a window as large as the frame, and a logotype at
  // the top of a page with a link on either side of it.
  const logotype: Edges = [526, 110, 754, 142];
  const heading: Edges = [452, 222, 772, 256];
  const bar: Edges = [526, 8, 754, 40];
  const links: Edges[] = [
    [420, 14, 500, 34],
    [770, 14, 850, 34],
  ];
  const together: Edges[] = [
    [452, 300, 600, 340],
    [620, 380, 828, 420],
  ];
  const apart: Edges[] = [
    [100, 100, 200, 140],
    [1100, 560, 1272, 620],
  ];
  const buttons: Edges[] = [
    [100, 32, 400, 84],
    [420, 32, 720, 84],
    [740, 32, 1040, 84],
  ];
  const high: Edges = [526, 32, 754, 64];
  const aside: Edges = [8, 200, 236, 232];
  interface Given {
    strip?: typeof one;
    logotypes?: Edges[];
    onPhone?: boolean;
  }
  // In a window as large as the frame a close-up is 480 by 270 of its pixels: type of 15 is 40 in
  // the video. A phone-sized window is 333 pixels of the frame wide, and its close-up holds them all.
  const table: [of: string, parts: Edges[], is: number | Refusal, given?: Given][] = [
    ['a button', [button], 480],
    ['two things that stand together', together, 480],
    ['a link in a corner, over a caption along the bottom', [corner], 480, { strip: under }],
    ['a link at the very top, under its caption', [corner], 'covered'],
    [
      'a link at the very bottom, over its caption',
      [[8, 692, 108, 712]],
      'covered',
      { strip: under },
    ],
    ['a thing 200 pixels high under one line of caption', [[452, 300, 828, 500]], 480],
    ['the same thing under two lines', [[452, 300, 828, 500]], 'large', { strip: two }],
    ['a card', [[420, 190, 860, 420]], 'large'],
    ['two things far apart', apart, 'large'],
    // What gets no close-up and lies under its caption on the whole screen is shown nowhere.
    ['three buttons under their caption, too large for a close-up', buttons, 'covered'],
    ['a logotype named under its caption', [high], 'covered', { logotypes: [high] }],
    ['a logotype named at the edge of the window', [aside], 'cramped', { logotypes: [aside] }],
    ['a thing scrolled out of the window', [[452, 900, 828, 952]], 'unseen'],
    ['nothing', [], 'unseen'],
    ['a row of a phone-sized window', [[0, 400, 390, 452]], 416, { onPhone: true }],
    ['a heading under the logotype', [heading], 480, { logotypes: [logotype] }],
    [
      'the heading over a caption along the bottom',
      [heading],
      480,
      { logotypes: [logotype], strip: under },
    ],
    ['the logotype itself', [logotype], 480, { logotypes: [logotype] }],
    [
      'two links with a logotype between them',
      links,
      'logotype',
      { logotypes: [bar], strip: under },
    ],
  ];
  for (const [of, parts, is, { strip = one, logotypes = [], onPhone = false } = {}] of table) {
    const window = onPhone ? phone.viewport : frame;
    const shot = closeUpOn(window, parts.map(box), { strip, logotypes: logotypes.map(box) });
    if (typeof shot === 'string' || typeof is === 'string') {
      expect(shot, `The close-up on ${of}`).toBe(is);
      continue;
    }
    // One size, in the frame's proportions, inside the frame and from even pixels.
    expect([across(shot), down(shot)], `The size: ${of}`).toEqual([is, (is * 9) / 16]);
    expect(inFrame(frame, shot), `In the frame: ${of}`).toEqual(shot);
    expect([shot.left % 2, shot.top % 2], `From even pixels: ${of}`).toEqual([0, 0]);
    const larger = frame.width / is;
    const underStrip = (seen: Box) => seen.top < strip.bottom && seen.bottom > strip.top;
    // Nothing of a part is cut or under the caption: all of it is in the video, larger.
    for (const part of parts.map(box)) {
      const [before, seen] = [inFrame(window, part), inFrame(window, part, shot)];
      expect(across(seen), `Across: ${of}`).toBeCloseTo(across(before) * larger);
      expect(down(seen), `Down: ${of}`).toBeCloseTo(down(before) * larger);
      expect(seen && underStrip(seen), `Under the caption: ${of}`).toBe(false);
    }
    // A logotype is not to be seen, or it is whole with its own height clear on every side.
    for (const mark of logotypes.map(box)) {
      const seen = inFrame(window, mark, shot);
      if (!seen || (seen.top >= strip.top && seen.bottom <= strip.bottom)) continue;
      const clear = { ...seen, top: seen.top - down(seen), bottom: seen.bottom + down(seen) };
      expect(down(seen), `The logotype, whole: ${of}`).toBeCloseTo(
        down(inFrame(window, mark)) * larger,
      );
      expect(underStrip(clear), `The caption within the logotype’s height: ${of}`).toBe(false);
      const edges = [seen.left, seen.top, frame.width - seen.right, frame.height - seen.bottom];
      expect(Math.min(...edges), `An edge within its height: ${of}`).toBeGreaterThanOrEqual(
        down(seen),
      );
    }
  }
  // A film that is close stays where it is while that still shows what was named, and no longer.
  const at = closeUpOn(frame, [box(button)], { strip: one });
  if (typeof at === 'string') throw new Error(`No close-up on a button: ${at}`);
  const nudged = [box([454, 464, 830, 516])];
  const options = { strip: one, from: at };
  expect(closeUpOn(frame, nudged, options), 'Moved by two pixels').toEqual(at);
  expect(closeUpOn(frame, nudged, { strip: one }), 'The same, for a film not there').not.toEqual(
    at,
  );
  expect(closeUpOn(frame, [box([152, 162, 528, 214])], options), 'Moved far').not.toEqual(at);
});

// The two tests under this are filmed by the one after them, and by no other run (`inner`).
const closeUps = 'A step that names the button it is about, between steps that name nothing';
test(closeUps, inner, async ({ page }, testInfo) => {
  const time = testInfo.timeout;
  const button = page.getByRole('button', { name: 'Email me a sign-in link' });
  await test.step('The sign-in screen, whole', async () => {
    await page.goto('/');
    await expect(button).toBeVisible();
  });
  await test.step('Up close: its one black button', () => expect(closeUp(button)).toBeEnabled());
  await test.step('The whole screen again', () => expect(page.getByLabel('Email')).toBeEditable());
  // A rest is the viewer's time, and a recording adds it to the time the test has.
  testInfo.annotations.push({ type: 'time added', description: `${testInfo.timeout - time}` });
  await test.step('Up close in a phone-sized window', async () => {
    await page.setViewportSize(phone.viewport);
    await expect(closeUp(button)).toBeEnabled();
  });
  await test.step('The phone-sized window, whole', () => expect(button).toBeEnabled());
});
// On the sign-in screen the logotype stands 80 pixels above the heading. The middle of a close-up
// on the heading would show a part of it: cut by the caption, or by the top of the frame when the
// caption lies along the bottom. The film must find another place, and the recording must pass.
const besideTheLogotype = 'Close-ups on a heading that stands under the logotype';
test(besideTheLogotype, inner, async ({ page }) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { name: 'Sign in to your chapter' });
  await test.step('The heading, close up', () => expect(closeUp(heading)).toBeVisible());
  await test.step('The same, captioned along the bottom', async () => {
    await expect(closeUp(heading)).toBeVisible();
    await caption(page, 'The heading, over its caption.', 'bottom');
  });
});

test('A recording shows the whole screen and then moves in on what a step names, until its words can be read on a phone, and a fast run films nothing', async ({
  page,
}, testInfo) => {
  await openEvidencePage(page, 'Close-ups');
  type Run = Awaited<ReturnType<typeof runTests>>[number] | undefined;
  const noted = (run: Run, as: string) =>
    (run?.annotations ?? []).filter(({ type }) => type === as).map((note) => note.description);

  await test.step('pnpm e2e runs the test that names a close-up without a rest, and films nothing', async () => {
    const which = ['e2e/na-15.spec.ts', '--grep', closeUps];
    const [fast] = await runTests(page, 'e2e', testInfo.outputPath('fast'), which);
    expect(fast).toMatchObject({ project: 'verify', status: 'passed' });
    expect(fast?.attachments.filter(({ name }) => name === 'video')).toEqual([]);
    expect(noted(fast, 'time added'), 'Milliseconds of rest in the fast run').toEqual(['0']);
  });

  const videos =
    await test.step('pnpm e2e:evidence films it, and a test whose heading stands under the logotype', async () => {
      const which = ['e2e/na-15.spec.ts', '--grep', `${closeUps}|${besideTheLogotype}`];
      const tests = await runTests(page, 'e2e:evidence', testInfo.outputPath('filmed'), which);
      expect(tests.map(({ title, status }) => ({ title, status }))).toEqual([
        { title: closeUps, status: 'passed' },
        { title: besideTheLogotype, status: 'passed' },
      ]);
      // Every step that named something got its close-up, and the time of its rest came on top:
      // two seconds on each of three steps, a second on the whole screen and 0.4 on the way in.
      expect(tests.flatMap((run) => noted(run, 'no close-up'))).toEqual([]);
      expect(Number(noted(tests[0], 'time added')[0])).toBeGreaterThanOrEqual(7400);
      // Read as MP4, the copy a phone plays. It is the same every time it is cut from the same
      // pictures; the WebM is made in real time, and worse the busier the machine is.
      return tests.map(({ attachments }) =>
        attachments.find(({ name }) => name === 'video')?.path?.replace(/\.webm$/, '.mp4'),
      );
    });
  const [video, logotypeVideo] = videos;
  if (!video || !logotypeVideo) throw new Error('The recording saved no two videos.');
  const [, first, second, third, fourth, fifth] = await scenesOf(video);
  if (!first || !second || !third || !fourth || !fifth)
    throw new Error('The video has no caption for each of its five steps.');
  const frames = (seconds: number) => Math.round(seconds * 25);
  const atEndOf = ({ from, seconds }: typeof first) => from + seconds - 0.5;
  const close = atEndOf(second);

  await test.step('Read from the video: the button 8 to 3 as large, whole and not stretched, its words 11 pixels and more on a phone', async () => {
    const [whole, near] = [
      await blackBlockOf(video, atEndOf(first)),
      await blackBlockOf(video, close),
    ];
    // Held to a row and a half of the whole screen's measure, which is what a row of it comes to.
    expect(Math.abs(near.width - (whole.width * 8) / 3), 'Pixels off 8 to 3, across').toBeLessThan(
      4,
    );
    expect(Math.abs(near.height - (whole.height * 8) / 3), 'Pixels off 8 to 3, down').toBeLessThan(
      4,
    );
    expect(near.left, 'Pixels of the frame left of the button').toBeGreaterThan(0);
    expect(near.right, 'The right end of the button').toBeLessThan(frame.width - 1);
    // The button's words are set in 17 pixels. Shown 390 pixels wide, a line of them is 11 pixels
    // or more from the top of an l to the foot of a g in the close-up, and 4 on the whole screen.
    const onPhone = (letters: number) => (letters * 390) / frame.width;
    expect(onPhone(whole.letters), 'Its letters on a phone, on the whole screen').toBeLessThan(6);
    expect(onPhone(near.letters), 'Its letters on a phone, close up').toBeGreaterThanOrEqual(11);
    const heading = `${close} seconds in: letters ${near.letters} pixels high, ${whole.letters} before`;
    await showPicture(page, heading, await frameOf(video, close));
  });

  await test.step('The film stays a second on the whole screen, takes 0.4 seconds each way, and rests two seconds once it is there', async () => {
    // The black button makes a frame darker the closer the film is: 0 on the whole screen, 1 close
    // up. The caption's own lightness changes in the frame in which its words do.
    const [light, strip] = [await lightOf(video), await lightOf(video, 'caption')];
    const [far, dark] = [light[frames(atEndOf(first))] ?? 0, light[frames(close)] ?? 0];
    const way = light.map((grey) => (far - grey) / (far - dark));
    const saidAt = (scene: typeof first, before: typeof first) => {
      const [was, is] = [strip[frames(atEndOf(before))] ?? 0, strip[frames(atEndOf(scene))] ?? 0];
      let at = frames(atEndOf(scene));
      while (Math.abs((strip[at - 1] ?? 0) - is) < Math.abs((strip[at - 1] ?? 0) - was)) at -= 1;
      return at;
    };
    const [said, saidNext, saidLast] = [
      saidAt(second, first),
      saidAt(third, second),
      saidAt(fourth, third),
    ];
    const leaves = way.findIndex((along, at) => at > said && along > 0.008);
    expect(
      leaves - said,
      'Frames on the whole screen under the caption, of 25 a second',
    ).toBeGreaterThanOrEqual(25);
    // Of the ten frames of a move, six are between a tenth and nine tenths of the way.
    const onTheWay = (from: number, to: number) =>
      way.slice(from, to).filter((along) => along > 0.1 && along < 0.9).length;
    expect(onTheWay(said, saidNext), 'Frames on the way in').toBe(6);
    expect(onTheWay(saidNext, saidLast), 'Frames on the way out').toBe(6);
    const there = way.slice(said, saidLast).filter((along) => along > 0.9).length / 25;
    expect(there, 'Seconds on the close-up once the film is there').toBeGreaterThanOrEqual(2);
    // The next step starts on the whole screen: the film is back half a second after its caption.
    expect(way[saidNext + 12], 'How close the film still is').toBeLessThan(0.008);
  });

  await test.step('The caption over the close-up is as large as over the whole screen: no caption is scaled', async () => {
    const [over, overCloseUp] = [
      await captionLettersOf(video, second.from + 0.25),
      await captionLettersOf(video, close),
    ];
    expect(overCloseUp, 'The caption over the close-up, against the same one before it').toEqual(
      over,
    );
    expect(over.height, 'Pixels from the top of an h to the foot of a p').toBeGreaterThanOrEqual(
      40,
    );
  });

  await test.step('A phone-sized window takes a quarter of the frame, and its close-up shows it 1280 to 416 as large, with all its width', async () => {
    const [whole, near] = [
      await blackBlockOf(video, atEndOf(fifth)),
      await blackBlockOf(video, atEndOf(fourth)),
    ];
    const larger = frame.width / 416;
    expect(Math.abs(near.width - whole.width * larger), 'Pixels off, across').toBeLessThan(5);
    expect(Math.abs(near.height - whole.height * larger), 'Pixels off, down').toBeLessThan(5);
    // All the window's width is in the close-up, the middle 1024 of its pixels, and the button
    // lies inside them, with the stage to either side.
    expect(near.left, 'Where the button starts').toBeGreaterThan((frame.width - 1024) / 2);
    expect(near.right, 'Where the button ends').toBeLessThan((frame.width + 1024) / 2);
    expect((near.letters * 390) / frame.width, 'Its letters on a phone').toBeGreaterThanOrEqual(11);
    await showPicture(
      page,
      'The close-up in the phone-sized window',
      await frameOf(video, atEndOf(fourth)),
    );
  });

  await test.step('Close up on the heading, the logotype above it is not in the picture, under either edge’s caption', async () => {
    const [, above] = await scenesOf(logotypeVideo);
    const [, below] = await scenesOf(logotypeVideo, 'bottom');
    if (!above || !below) throw new Error('The video has no caption along each edge.');
    for (const scene of [above, below]) {
      // On the whole screen the first black thing from the top is the logotype, on row 110. Close
      // up it is the heading, far down: nothing of the logotype is under the caption or the edge.
      const { ink } = await blackBlockOf(logotypeVideo, atEndOf(scene));
      expect(
        ink,
        `The first row with anything black, ${atEndOf(scene)} seconds in`,
      ).toBeGreaterThan(150);
    }
    await showPicture(
      page,
      'Over a caption along the bottom',
      await frameOf(logotypeVideo, atEndOf(below)),
    );
  });
});

// The two tests under this are filmed by the one after them, and by no other run (`inner`), on a
// page of their own: black blocks, one of them at the very top of the window, one hidden, one
// see-through, one scrolled out of the box it lies in, and one too large for a close-up.
const blocks = `<style>
  * { position: absolute; margin: 0 }
  div { width: 200px; height: 40px; background: #000 }
</style>
<div id="top" style="left: 540px; top: 4px"></div>
<div id="seen" style="left: 300px; top: 300px"></div>
<div id="hidden" style="left: 300px; top: 400px; visibility: hidden"></div>
<div id="faint" style="left: 300px; top: 500px; opacity: 0"></div>
<section style="left: 800px; top: 300px; width: 220px; height: 60px; overflow: auto">
  <div id="inner" style="top: 400px"></div>
  <div id="fixed" style="position: fixed; left: 40px; top: 200px"></div>
</section>
<div id="large" style="left: 700px; top: 420px; width: 500px; height: 280px"></div>
<div role="img" aria-label="Nucleate" style="left: 4px; top: 600px; width: 120px; height: 32px"></div>`;
const onBlocks = 'Steps that name what a film can show close up, and what it cannot';
test(onBlocks, inner, async ({ page }, testInfo) => {
  await page.setContent(blocks);
  // What each rest waits, in milliseconds and in order: the film's own pace, as the test saw it.
  const waits: number[] = [];
  const wait = page.waitForTimeout.bind(page);
  const time = testInfo.timeout;
  page.waitForTimeout = (waited) => {
    // Before its first wait a rest has added all it may take to the time the test has.
    if (waits.push(waited) === 1) {
      const ahead = `${testInfo.timeout - time}`;
      testInfo.annotations.push({ type: 'time ahead', description: ahead });
    }
    return wait(waited);
  };
  const seen = page.locator('#seen');
  const moveTo = (left: number) =>
    seen.evaluate((block, to) => {
      block.style.left = `${to}px`;
    }, left);
  await test.step('A block that moves', async () => {
    await expect(closeUp(seen)).toBeVisible();
    await captionBriefly(page, 'Close on a block.');
    await moveTo(302);
    await captionBriefly(page, 'It moved a little.');
    await moveTo(700);
    await captionBriefly(page, 'It moved far.');
  });
  await captionBriefly(page, 'After the step.');
  await test.step('A hidden block', () => expect(closeUp(page.locator('#hidden'))).toBeHidden());
  await test.step('A see-through block', () =>
    expect(closeUp(page.locator('#faint'))).toBeAttached());
  await test.step('A block scrolled away', () =>
    expect(closeUp(page.locator('#inner'))).toBeAttached());
  await test.step('A block that is gone', () =>
    expect(closeUp(page.locator('#gone'))).toBeHidden());
  await test.step('A block too large', async () => {
    await expect(closeUp(page.locator('#large'))).toBeVisible();
    // A second rest in the step: the run is told once.
    await captionBriefly(page, 'Still too large.');
  });
  // Fixed in the window, so the box it is written in does not cut it, though it scrolls.
  await test.step('A fixed block in the box', () =>
    expect(closeUp(page.locator('#fixed'))).toBeVisible());
  await test.step('The logotype at the edge', () =>
    expect(closeUp(page.getByRole('img', { name: 'Nucleate' }))).toBeVisible());
  await test.step('The block at the top', async () => {
    await expect(closeUp(page.locator('#top'))).toBeVisible();
    await captionBriefly(page, 'Captioned below.', 'bottom');
  });
  await test.step('A step with a step inside', async () => {
    await expect(closeUp(seen)).toBeVisible();
    await test.step('The step inside names nothing', () => expect(seen).toBeVisible());
  });
  testInfo.annotations.push({ type: 'waits', description: waits.join(' ') });
});
const underItsCaption =
  'A step about a block at the very top of the window, under the step’s own caption';
test(underItsCaption, inner, async ({ page }) => {
  await page.setContent(blocks);
  await test.step('The block at the top', () =>
    expect(closeUp(page.locator('#top'))).toBeVisible());
});
// After a close-up the film moves out, and the whole screen meets a caption for the first time:
// two lines, which cut the sign-in screen's logotype. The recording must stop there.
const cutAfterAMove = 'A caption of two lines, said when the film has moved out of a close-up';
test(cutAfterAMove, inner, async ({ page }) => {
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Email me a sign-in link' });
  await test.step('Close on the button', () => expect(closeUp(button)).toBeEnabled());
  await caption(page, twoLines);
  await test.step('The whole screen', () => expect(button).toBeEnabled());
});

test('A film moves in from the whole screen in a second and 0.4, follows what moved out of its close-up, and stays whole and says so when a step names what no close-up can show', async ({
  page,
}, testInfo) => {
  await openEvidencePage(page, 'What a close-up can show, and what it cannot');
  const titles = [onBlocks, underItsCaption, cutAfterAMove];
  const which = ['e2e/na-15.spec.ts', '--grep', titles.join('|')];
  const tests = await runTests(page, 'e2e:evidence', testInfo.outputPath('blocks'), which, 1);
  expect(tests.map(({ title, status }) => ({ title, status }))).toEqual([
    { title: onBlocks, status: 'passed' },
    { title: underItsCaption, status: 'failed' },
    { title: cutAfterAMove, status: 'failed' },
  ]);
  const [filmed, stopped, cut] = tests;
  const noted = (as: string) =>
    (filmed?.annotations ?? []).filter(({ type }) => type === as).map((note) => note.description);

  await test.step('What each rest waited: a second and 0.4 on the way in, 0.4 to follow or to leave, nothing where there is no close-up', async () => {
    expect(noted('waits')).toEqual([
      [
        '1000 400 1200', // close on the block: a second on the whole screen, the way in, the rest
        '1200', // moved a little: the film stays where it is
        '400 1200', // moved far: the film goes after it
        '400 1200', // after the step: the film leaves, since what a step named ends with it
        '2000 2000 2000 2000 1200', // hidden, see-through, scrolled away, gone, too large: no close-up, no extra time
        '1000 400 2000', // fixed in the window, written in a box that scrolls: a close-up
        '2000', // the logotype, 4 pixels from the window's edge: no room for its clear height
        '1000 400 1200', // at the top, captioned along the bottom: a close-up
        '2000 1000 400 2000', // the step inside names nothing; the step around it has its close-up
      ].join(' '),
    ]);
    await show(page, 'Milliseconds each rest waited, in order', noted('waits').join(''));
  });

  await test.step('The first rest had its second, its 0.4 seconds and its own time added to the test’s before it began', () => {
    expect(noted('time ahead'), 'Milliseconds added before the first wait').toEqual(['2600']);
  });

  await test.step('The run says which steps stayed on the whole screen, and why', async () => {
    const unseen = 'nothing it named is to be seen in the window.';
    expect(noted('no close-up')).toEqual([
      `“A hidden block” stayed on the whole screen: ${unseen}`,
      `“A see-through block” stayed on the whole screen: ${unseen}`,
      `“A block scrolled away” stayed on the whole screen: ${unseen}`,
      `“A block that is gone” stayed on the whole screen: ${unseen}`,
      '“A block too large” stayed on the whole screen: what it named, with its room and clear of the caption, is too large for a close-up.',
      "“The logotype at the edge” stayed on the whole screen: the logotype it named has no room in a close-up for its own height clear on every side, to the caption and to the edges of the frame; where the caption is in its way, say it along the other edge, with caption(page, words, 'bottom').",
    ]);
    await show(page, 'On the test, and in the run’s output', noted('no close-up').join('\n'));
  });

  await test.step('A block at the very top, under the step’s own caption, stops the recording with what to do', async () => {
    const said = stripVTControlCharacters(stopped?.error?.message ?? '');
    expect(said).toContain(
      'What “The block at the top” named stands at the edge of the window where its caption lies, ' +
        'and no close-up shows it clear of the caption. Say the caption along the other edge as ' +
        "the step's last act, with caption(page, words, 'bottom'), or name something that stands " +
        'further from that edge, or, where the caption takes more than one line, say it in fewer words.',
    );
    await show(page, `“${underItsCaption}” failed with`, said.split('\n', 1)[0] ?? '');
  });

  await test.step('Two lines of caption over the whole screen, straight after a close-up, stop the recording at the logotype they cut', async () => {
    const said = stripVTControlCharacters(cut?.error?.message ?? '');
    const cuts =
      'The caption cuts the Nucleate logotype: its strip takes rows 0 to 121 of the frame.';
    expect(said).toContain(cuts);
    await show(page, `“${cutAfterAMove}” failed with`, said.split('\n', 1)[0] ?? '');
  });
});

// The three tests under this are filmed by the one after them, and by no other run (`inner`). In
// a fast run the trace takes pictures too, at a size of its own, and every picture a film is
// handed is small. The last two are recorded with such a trace, one with a step and one with none.
const smallPicture = 'A film handed a small picture among its own, and a film handed no other';
test(smallPicture, inner, async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: frame });
  const said = /^The browser handed this film [1-9]\d* pictures smaller than the window they show/;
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
    const card = { story: 'NA-15', criterion: smallPicture };
    const cut = film.cut(card, testInfo.outputPath(`cut-${at}`));
    // A film that never came to a rest says at its cut why it has no picture.
    if (only) await expect(cut, 'The cut of the film handed no other').rejects.toThrow(said);
    else expect(await cut, 'The video of the film that had pictures of its own').toBeDefined();
    expect(film.showing?.equals(small), 'It shows the small picture').not.toBe(true);
    expect(film.leftOut, 'What it says of the pictures it left out').toMatch(said);
  }
  await context.close();
});
const smallWithStep = 'A recording whose trace takes screenshots, with a step';
const smallWithNone = 'A recording whose trace takes screenshots, with no step';
test(smallWithStep, inner, async ({ page }) => {
  await test.step('The sign-in screen', () => page.goto('/'));
});
test(smallWithNone, inner, async ({ page }) => {
  await page.goto('/');
});

test('A film leaves out a picture that the browser drew small, and a recording that is handed no other stops at its first rest and says why', async ({
  page,
}, testInfo) => {
  await openEvidencePage(page, 'Small pictures among the pictures of a film');
  const spec = 'e2e/na-15.spec.ts';
  const alone = [spec, '--grep', smallPicture];
  const among = await runTests(page, 'e2e:evidence', testInfo.outputPath('among'), alone);
  expect(among.map(({ title, status }) => ({ title, status }))).toEqual([
    { title: smallPicture, status: 'passed' },
  ]);
  // With this the trace of the run takes screenshots, as no recording does (playwright.config.ts).
  const which = [spec, '--grep', `${smallWithStep}|${smallWithNone}`];
  const traced = { E2E_TRACE_SCREENSHOTS: '1' };
  const tests = await runTests(
    page,
    'e2e:evidence',
    testInfo.outputPath('traced'),
    which,
    1,
    traced,
  );
  expect(tests.map(({ title, status }) => ({ title, status }))).toEqual([
    { title: smallWithStep, status: 'failed' },
    { title: smallWithNone, status: 'failed' },
  ]);
  for (const stopped of tests) {
    const said = stripVTControlCharacters(stopped.error?.message ?? '');
    expect(said, stopped.title).toMatch(
      /^Error: The video does not show the page as it is now\. The browser handed this film [1-9]\d* pictures smaller than the window they show, which a film leaves out, and 0 of the right size\. When none is of the right size, something else asked it for pictures first/,
    );
    await show(page, `“${stopped.title}” failed with`, said.split('\n', 1)[0] ?? '');
  }
});
