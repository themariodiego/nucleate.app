import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import {
  test as base,
  expect,
  type Locator,
  type Page,
  type TestInfo,
  type TestStepInfo,
} from '@playwright/test';
import { signInAs } from '../../scripts/lib/demo-sign-in.mjs';
import { readingTime, type Edge } from './captions';
import { closeUpOn, cuts, Film, inFrame, moveTime, whole, type Box } from './film';

/**
 * Whether a test is being recorded: it runs in the `evidence` project, where each page is filmed.
 * A recording is what QA judges and the product owner watches, so it is the proof of a criterion.
 */
export const isRecorded = (testInfo: TestInfo) => testInfo.project.name === 'evidence';

/**
 * Says what a test read from somewhere outside it, or could not, where it is not missed: in the
 * run's own output, which on GitHub is the log of the browser tests, and in the report, beside the
 * test.
 */
export function tell(read: string, from = 'GitHub') {
  base.info().annotations.push({ type: `read from ${from}`, description: read });
  console.log(read);
}

/**
 * The films of the running test: one for each page of its browser context, in a recording, and none
 * in a fast run. Everything a recording adds to a test hangs on a page having a film.
 */
let films = new Map<Page, Promise<Film>>();

/**
 * What the running step is about: the things it named with `closeUp`, and what it was last told
 * about a close-up it did not get. Outside a step it is what the test itself named.
 */
let about: { step: string; things: Locator[]; told?: string } = { step: '', things: [] };

/**
 * Says that the running step is about this thing on the page, and answers with the thing, so that
 * a step names what proves it where it asserts it: `await expect(closeUp(row)).toContainText('Alpha')`.
 * When the step rests, its film shows the whole screen for a second and then moves in on what the
 * step has named (`closeUpOn` in `film.ts` says where, and when there is no close-up). What a step
 * named ends with the step. A step that names nothing is about the whole screen, and that is what
 * its film shows. In a fast run this does nothing.
 */
export function closeUp(thing: Locator): Locator {
  if (films.has(thing.page())) about.things.push(thing);
  return thing;
}

/**
 * Where each thing a locator finds shows itself, as the browser measures it in the window: its
 * box, less what a scroller it lies in cuts off, which is nothing of a thing fixed in the window. Nothing for a thing that is not drawn, hidden or
 * see-through.
 */
const boxesOf = (things: Locator) =>
  things.evaluateAll((elements) =>
    elements
      .filter((element) =>
        element.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      )
      .map((element) => {
        let { left, top, right, bottom } = element.getBoundingClientRect();
        // A thing fixed in the window is cut by no scroller it is written in: the climb ends there.
        let inside = element;
        for (let around = element.parentElement; around; around = around.parentElement) {
          if (getComputedStyle(inside).position === 'fixed') break;
          inside = around;
          if (getComputedStyle(around).overflow === 'visible') continue;
          const cut = around.getBoundingClientRect();
          [left, top] = [Math.max(left, cut.left), Math.max(top, cut.top)];
          [right, bottom] = [Math.min(right, cut.right), Math.min(bottom, cut.bottom)];
        }
        return { left, top, right, bottom };
      }),
  );

/** Every Nucleate logotype a page shows: the app's own, the gallery's, a title card's. */
const logotypesOf = (page: Page) =>
  boxesOf(page.getByRole('img', { name: 'Nucleate', exact: true }));

/** Why a film stayed on the whole screen though its step named something: what the run is told. */
const noCloseUp = {
  unseen: 'nothing it named is to be seen in the window',
  large: 'what it named, with its room and clear of the caption, is too large for a close-up',
  logotype: 'every close-up on what it named would show a part of the logotype',
  cramped:
    'the logotype it named has no room in a close-up for its own height clear on every side, to ' +
    'the caption and to the edges of the frame; where the caption is in its way, say it along ' +
    'the other edge, with caption(page, words, EDGE)',
};

/**
 * The part of the frame that a film of this page is to look at now: a close-up on what the running
 * step has named, as that stands now, or the whole frame. A step that named something and gets no
 * close-up is not failed for it. The run says which step and why, on the test and in its output,
 * once, so that its builder names less or makes two steps of it. One thing does fail the test: a
 * named thing that lies under the caption and that nothing shows clear of it. No close-up can,
 * because it stands at the edge of the window where the caption lies; or there is no close-up for
 * another reason and it lies under the caption on the whole screen. Either way the film cannot
 * show what the step is about at all.
 */
async function lookFor(page: Page, film: Film): Promise<Box> {
  const window = page.viewportSize();
  const named = about.things.filter((thing) => thing.page() === page);
  if (!window || named.length === 0) return whole;
  const parts = (await Promise.all(named.map(boxesOf))).flat();
  const strip = await film.strip(base.info().title);
  const look = closeUpOn(window, parts, {
    strip,
    logotypes: await logotypesOf(page),
    from: film.look,
  });
  if (typeof look !== 'string') return look;
  const other = strip.top > 0 ? 'top' : 'bottom';
  if (look === 'covered') {
    throw new Error(
      `What “${about.step}” named stands at the edge of the window where its caption lies, and no ` +
        'close-up shows it clear of the caption. Say the caption along the other edge as the ' +
        `step's last act, with caption(page, words, '${other}'), or ` +
        'name something that stands further from that edge, or, where the caption takes more ' +
        'than one line, say it in fewer words.',
    );
  }
  const reason = noCloseUp[look].replace('EDGE', `'${other}'`);
  const why = `“${about.step}” stayed on the whole screen: ${reason}.`;
  if (about.told !== why) {
    about.told = why;
    base.info().annotations.push({ type: 'no close-up', description: why });
    console.log(why);
  }
  return whole;
}

/** How long a film stays on the whole screen before it moves in, so that a viewer sees where it is. */
const whereTime = 1000;

/** What each film last rested on: a picture, under a caption. */
const rested = new WeakMap<Film, { picture: Buffer; said: number }>();

/**
 * A caption never cuts the Nucleate logotype: a strip that covers a part of it leaves a logotype
 * drawn wrong, in a video that somebody judges a story by. So where a film rests, the strip is
 * held against every logotype its page shows: the app's own, the gallery's, a title card's. Both
 * are measured in the frame as the film looks at it, close up or whole, which is where the strip
 * lies. A logotype that is under the strip whole is not shown at all, as anything else under a
 * strip, and that is no fault.
 *
 * A test that fails here says its caption in fewer words, which makes the strip a line shorter,
 * or lays it along the bottom of the frame (the edge that `caption` takes).
 */
async function expectNoCaptionCutsTheLogotype(page: Page, film: Film): Promise<void> {
  const window = page.viewportSize();
  if (!window) return;
  const shown = (await logotypesOf(page))
    .map((logotype) => inFrame(window, logotype, film.look))
    .filter((rows) => rows !== undefined);
  if (shown.length === 0) return;
  const strip = await film.strip(base.info().title);
  expect(
    shown
      .filter((logotype) => cuts(strip, logotype))
      .map(({ top, bottom }) => ({ top: Math.round(top), bottom: Math.round(bottom) })),
    `The caption cuts the Nucleate logotype: its strip takes rows ${Math.round(strip.top)} to ` +
      `${Math.round(strip.bottom)} of the frame. Say it in fewer words, or lay it along the bottom. ` +
      'The rows of the logotype',
  ).toEqual([]);
}

/**
 * In the recording, rests on what was just shown for `pause` milliseconds.
 *
 * Waiting alone does not do that. The browser hands over a picture for each change it draws, and
 * under load the newest can come late or not at all. A page that then stands still sends nothing
 * more, so the film stays on a picture the page has left behind (NA-13: the sign-in card as it was
 * before its logo was drawn). A screenshot makes the browser draw the page again and hand over a
 * fresh picture. So this asks for screenshots until the picture the film shows was taken after the
 * page was drawn, waits, and starts again if a picture from before arrived during the wait. It
 * fails if the film never catches up.
 *
 * A rest is also where a film moves in on what the step is about. The film has shown the whole
 * screen while the step ran. It stays there for a second more, takes `moveTime` to move in, and
 * then rests for all of `pause`. A film that is close already stays where it is while that still
 * shows what was named, moves straight to where it stands now when it does not, and moves out
 * when there is nothing left to show. After a move the caption is held against the logotype
 * again, as the last line: `closeUpOn` chooses no place where the two meet. The `last` rest of a
 * test is on what the film shows already: a film ends where its last step left it.
 */
async function rest(page: Page, pause: number, last = false): Promise<void> {
  const film = await films.get(page);
  if (!film || page.isClosed()) return;
  await expectNoCaptionCutsTheLogotype(page, film);
  const redraw = () => page.screenshot({ caret: 'initial' }); // changes nothing on the page
  await redraw();
  const drawn = Date.now(); // everything shown before this call is on screen by now
  const current = (taken: number | undefined) => taken !== undefined && taken > drawn;
  const filmIsCurrent = async () => {
    await redraw();
    return current(film.taken.at(-1));
  };

  // A film that never catches up may have been handed pictures it left out: it says so.
  const caughtUp = async () => {
    try {
      await expect.poll(filmIsCurrent, 'The video shows the page as it is now').toBe(true);
    } catch (behind) {
      if (!film.leftOut) throw behind;
      const said = `The video does not show the page as it is now. ${film.leftOut}`;
      throw new Error(said, { cause: behind });
    }
  };

  let waitedFrom: number;
  do {
    await caughtUp();
    const before = rested.get(film);
    const look = last ? film.look : await lookFor(page, film);
    // Rested on already: the same picture under the same caption, as close as the film is.
    const same = before?.said === film.said && film.showing && before.picture.equals(film.showing);
    if (same && film.looksAt(look)) return;
    if (!film.looksAt(look)) {
      if (film.looksAt(whole)) await page.waitForTimeout(whereTime);
      film.lookAt(look);
      await page.waitForTimeout(moveTime);
      await expectNoCaptionCutsTheLogotype(page, film);
    }
    waitedFrom = film.taken.length;
    await page.waitForTimeout(pause);
  } while (!film.taken.slice(waitedFrom).every(current));
  if (film.showing) rested.set(film, { picture: film.showing, said: film.said });
}

/**
 * A rest inside a test, which is the viewer's time and not the test's.
 *
 * A test may take in a recording what it may take in a fast run, whatever timeout it has and
 * wherever that was set. So the time a rest takes, the catch-up with it, is added to the test's
 * timeout: the pause and the way into a close-up before the rest begins, so that the test cannot
 * run out of time while it rests, and in their place what the rest took when it is over. A fixture
 * that has a timeout of its own rests with `rest`, on that: Playwright sets the timeout of
 * whatever is running.
 */
async function restInTest(page: Page, pause: number): Promise<void> {
  if (!films.has(page)) return;
  const running = base.info();
  if (running.timeout === 0) return rest(page, pause); // no timeout to add to
  const [from, most] = [Date.now(), whereTime + moveTime + pause];
  running.setTimeout(running.timeout + most);
  try {
    await rest(page, pause);
  } finally {
    running.setTimeout(running.timeout - most + (Date.now() - from));
  }
}

/** How long a recording keeps on screen what a viewer must read, in milliseconds. */
const holdTime = 3000;

/** In the recording, keeps what was just shown on screen long enough to read. */
export async function hold(page: Page): Promise<void> {
  await restInTest(page, holdTime);
}

/**
 * In the recording, says in the test's own words what the page shows now, such as what was just
 * measured, and rests while a viewer reads it: three seconds, or longer for a long sentence. The
 * words take the place of the step's name as the caption. A caption lies along the top of the
 * frame; name the bottom when the proof is at the top.
 */
export async function caption(page: Page, words: string, edge?: Edge): Promise<void> {
  (await films.get(page))?.say(words, edge);
  await restInTest(page, readingTime(words, holdTime));
}

/**
 * A caption for one of a run of things that a viewer follows one by one, such as presses of Tab:
 * a few words (`Tab 3 of 15.`), and a rest that is the pause between two of them, not a reading.
 */
export async function captionBriefly(page: Page, words: string, edge?: Edge): Promise<void> {
  (await films.get(page))?.say(words, edge);
  await restInTest(page, readingTime(words, 1200));
}

/**
 * In the recording, says over a long wait what is being waited for, and every five seconds how
 * long it has been: a page that stands still for half a minute reads as a video that has stopped.
 * The count is the clock's, so nothing is shown as done that is not. When the wait is over the
 * caption is `after`, which is the step's own name where the wait is all of a step.
 */
export async function captionWhile<Result>(
  page: Page,
  { during, after }: { during: string; after: string },
  waited: Promise<Result>,
): Promise<Result> {
  const film = await films.get(page);
  if (!film) return waited;
  const from = Date.now();
  const over = waited.then(
    () => true,
    () => true,
  );
  film.say(during);
  while (!(await Promise.race([over, wait(5000, false, { ref: false })]))) {
    film.say(`${during} ${Math.round((Date.now() - from) / 1000)} seconds so far.`);
  }
  film.say(after);
  return waited;
}

/**
 * Gives a `test` its captions and its pace. In a recording each `test.step` makes its name the
 * caption of every page of the test when it starts, with the whole screen under it and nothing
 * named yet for a close-up, and when it is done rests on what it led to, for two seconds or as
 * long as its name takes to read. What it named ends with it: a step it lies in has what that step
 * named again. In a fast run a step is a step. A `test` made from this one with `extend` has the
 * same captions and pace: there is no other way to get one.
 */
function captioned<Test extends Pick<typeof base, 'step' | 'extend'>>(test: Test): Test {
  const { step, extend } = test;
  const withCaption = <Result>(
    title: string,
    body: (info: TestStepInfo) => Result | Promise<Result>,
    options?: Parameters<typeof step>[2],
  ) =>
    step(
      title,
      async (info) => {
        const around = about;
        about = { step: title, things: [] };
        for (const filming of films.values()) {
          const film = await filming;
          film.say(title);
          film.lookAt();
        }
        try {
          const result = await body(info);
          for (const page of films.keys()) await restInTest(page, readingTime(title, 2000));
          return result;
        } finally {
          about = around;
        }
      },
      options,
    );
  test.step = Object.assign(withCaption, { skip: step.skip.bind(step) });
  test.extend = ((...fixtures: Parameters<typeof extend>) =>
    captioned(extend(...fixtures))) as typeof extend;
  return test;
}

/** A person of the demo data, by chapter and place in it: `alpha.lead`, `beta.member2`. */
export type DemoPerson = `${'alpha' | 'beta'}.${'lead' | 'coordinator' | `member${1 | 2 | 3}`}`;

interface Fixtures {
  /**
   * Signs the test's browser in as a demo person, without a password. Each call starts a session
   * of its own, so signing out in one test signs nobody out in another.
   */
  as: (person: DemoPerson) => Promise<void>;
}

/**
 * The `test` every spec starts from. In the `evidence` project each page of the test's browser
 * context is filmed. A test that passes ends with every one of them held, whatever its last step
 * was, and each film is then cut into a video that opens on a title card with the story and the
 * criterion (`e2e/support/film.ts`). A page in a context the test made for itself is not filmed.
 */
export const test = captioned(
  base.extend<Fixtures>({
    context: [
      async ({ context }, use, testInfo) => {
        films = new Map();
        about = { step: testInfo.title, things: [] };
        if (isRecorded(testInfo)) {
          context.on('page', (page) => {
            films.set(page, Film.start(page, testInfo.outputPath(`film-${films.size}`)));
          });
        }
        await use(context);
        // The last rest and the cutting are on this fixture's time, not on the test's.
        if (testInfo.status === 'passed') {
          for (const page of films.keys()) await rest(page, holdTime, true);
        }
        const card = {
          story: basename(testInfo.file, '.spec.ts').toUpperCase(),
          criterion: testInfo.title,
        };
        for (const [at, film] of [...films.values()].entries()) {
          const output = testInfo.outputPath(at === 0 ? 'video' : `video-${at}`);
          const video = await (await film).cut(card, output);
          // Named where it lies, as Playwright names a video of its own: `attach` would make a
          // copy, and the MP4 lies beside this file.
          if (video) {
            testInfo.attachments.push({ name: 'video', path: video, contentType: 'video/webm' });
          }
        }
        films = new Map();
      },
      // Cutting a film takes a few seconds for each minute of it, more on a busy machine, and is
      // not part of what is tested: it has time of its own, and takes none of the test's.
      { scope: 'test', timeout: 300_000 },
    ],
    // A test gets its page when the page is being filmed, so the film has all the test does, and
    // the test's first visit cannot come while filming starts: the browser refuses to start
    // filming a page that is between two documents (`Film.start`).
    page: async ({ page }, use) => {
      await films.get(page);
      await use(page);
    },
    as: async ({ context }, use) => {
      await use((person) => signInAs(context, person));
    },
  }),
);

// An evidence page is watched in a video, 390 pixels wide on a phone held upright, where everything
// is 30% of its size. So all of it is set in 44 pixels, as a caption is, and a screen of it holds
// ten lines. The room at its top is for a caption strip of three lines. The colours are the design
// guide's canvas, surface, ink and the edge of a control.
const style = `
  body { margin: 184px 32px 32px; background: #F9FAFC; color: #000; font: 44px/1.2 Roobert, Arial, Helvetica, sans-serif; }
  h1, h2 { margin: 0; font: inherit; overflow-wrap: anywhere; }
  h2 { margin: 48px 0 16px; }
  pre, img { box-sizing: border-box; border: 2px solid #878D9A; border-radius: 16px; background: #FFF; scroll-margin-bottom: 32px; }
  pre { margin: 0; padding: 16px 24px; font: inherit; font-family: monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
  img { display: block; max-width: 100%; max-height: 420px; }
`;

const repository = join(import.meta.dirname, '../..');

/**
 * A text as an evidence page shows it. A path into this checkout starts at the checkout's own
 * folder and one into the home folder at `~`, so that no video shows where on a machine somebody
 * keeps their work, or the name of their account. What a test asserts on is the text as it came.
 */
const shown = (text: string) =>
  text.replaceAll(repository, basename(repository)).replaceAll(homedir(), '~');

/**
 * Opens a plain page for a criterion that is about a terminal or data, not a screen. It shows the
 * real output, so that the recording shows it. Tests assert on the result itself, never on this page.
 *
 * The page leaves the screen it is opened over behind, and is not written into it: a screen of the
 * app has things under way that would go on under the new words. The page of a stopped `pnpm dev`
 * waits for the app to answer again and then loads itself anew, over the evidence, or just as the
 * test visits the app again, which breaks that visit off.
 */
export async function openEvidencePage(page: Page, title: string): Promise<void> {
  await page.goto('about:blank');
  await page.setContent(`<!doctype html><title></title><style>${style}</style><h1></h1>`);
  await page.evaluate((words) => {
    document.title = words;
    document.querySelector('h1')?.append(words);
  }, shown(title));
}

/** Adds a heading to the evidence page. What it names is put under it. */
async function addHeading(page: Page, heading: string): Promise<void> {
  await page.evaluate((words) => {
    const title = document.createElement('h2');
    title.textContent = words;
    document.body.append(title);
  }, shown(heading));
}

/** Adds an empty box for text to the evidence page, and answers with the way to write more into it. */
async function addOutput(page: Page) {
  const box = await page.evaluateHandle(() => {
    const output = document.createElement('pre');
    document.body.append(output);
    return output;
  });
  return (text: string) =>
    box.evaluate((output, more) => {
      output.append(more);
      output.scrollIntoView({ block: 'end' });
    }, shown(text));
}

/** Shows a piece of real data on the evidence page. */
export async function show(page: Page, heading: string, text: string): Promise<void> {
  await addHeading(page, heading);
  const write = await addOutput(page);
  await write(text);
  await hold(page);
}

/** Shows a real picture on the evidence page: a frame cut from a video, a screenshot a run saved. */
export async function showPicture(page: Page, heading: string, png: Buffer): Promise<void> {
  await addHeading(page, heading);
  await page.evaluate(
    async (source) => {
      const picture = new Image();
      picture.src = source;
      document.body.append(picture);
      await picture.decode();
      picture.scrollIntoView({ block: 'end' });
    },
    `data:image/png;base64,${png.toString('base64')}`,
  );
  await hold(page);
}

/**
 * Runs a real command, without a shell, and shows its output on the evidence page as it arrives,
 * a whole line at a time. The command is the program and its arguments, one each, so a path with
 * a space stays one path.
 */
export async function run(
  page: Page,
  [file, ...args]: readonly [string, ...string[]],
  { cwd, env }: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<{ exitCode: number | null; output: string }> {
  await addHeading(page, `$ ${[file, ...args].join(' ')}`);
  const write = await addOutput(page);
  let written = Promise.resolve();
  const append = (text: string) => {
    written = written.then(() => write(text));
  };
  const child = spawn(file, args, {
    cwd,
    env: { ...process.env, FORCE_COLOR: '0', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  // A path can arrive in two pieces, and is only known for one when it is whole: so whole lines.
  const unfinished = new Map<unknown, string>();
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk: Buffer) => {
      const text = stripVTControlCharacters(chunk.toString());
      output += text;
      const lines = (unfinished.get(stream) ?? '') + text;
      const whole = lines.lastIndexOf('\n') + 1;
      unfinished.set(stream, lines.slice(whole));
      if (whole > 0) append(lines.slice(0, whole));
    });
  }
  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  const lastLine = [...unfinished.values()].join('');
  append(`${lastLine && `${lastLine}\n`}[exit code ${exitCode}]`);
  await written;
  await hold(page);
  return { exitCode, output };
}
