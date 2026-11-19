import { spawn } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';
import { test as base, expect, type Page } from '@playwright/test';
import { signInAs } from '../../scripts/lib/demo-sign-in.mjs';

const style = `
  body { margin: 40px; font: 15px/1.4 Arial, Helvetica, sans-serif; }
  h1 { font-size: 24px; font-weight: 400; }
  h2 { margin: 24px 0 8px; font: 15px/1.4 monospace; }
  p { margin: 24px 0 0; font-style: italic; }
  pre { margin: 0; padding: 16px; border: 1px solid; border-radius: 16px; white-space: pre-wrap; }
`;

/**
 * Opens a plain page for a criterion that is about a terminal or data, not a screen. It shows the
 * real output, so that the recording shows it. Tests assert on the result itself, never on this page.
 */
export async function openEvidencePage(page: Page, title: string): Promise<void> {
  await page.setContent(
    `<!doctype html><title>${title}</title><style>${style}</style><h1>${title}</h1>`,
  );
}

/** What the browser has handed a page's video recorder. */
interface Recording {
  /** When the browser took each frame, in the order the frames arrived. */
  taken: number[];
  /** The frame that arrived last: the picture the video is showing. */
  showing: Buffer | null;
  /** The picture the video last rested on. */
  rested: Buffer | null;
}
const recordings = new WeakMap<Page, Recording>();

/** Listens beside the video recorder, which is given the same frames in the same order. */
async function recordingOf(page: Page): Promise<Recording> {
  const known = recordings.get(page);
  if (known) return known;
  const recording: Recording = { taken: [], showing: null, rested: null };
  recordings.set(page, recording);
  await page.screencast.start({
    onFrame: ({ data, timestamp }) => {
      recording.taken.push(timestamp);
      recording.showing = data;
    },
  });
  return recording;
}

/**
 * In the recording, rests on what was just shown for `pause` milliseconds.
 *
 * Waiting alone does not do that. The browser hands the recorder a frame for each change it draws,
 * and under load an older frame can arrive after a newer one, or the newest not at all. A page that
 * then stands still sends nothing more, so the video stays on a picture the page has left behind
 * (NA-13: the sign-in card as it was before its logo was drawn). A screenshot makes the browser
 * draw the page again and hand over a fresh frame. So this asks for screenshots until the frame the
 * video shows was taken after the page was drawn, waits, and starts again if an older frame arrived
 * during the wait. It fails if the recording never catches up.
 */
async function rest(page: Page, pause: number): Promise<void> {
  if (test.info().project.name !== 'evidence') return;
  const recording = await recordingOf(page);
  const redraw = () => page.screenshot({ caret: 'initial' }); // changes nothing on the page
  await redraw();
  const drawn = Date.now(); // everything shown before this call is on screen by now
  const current = (taken: number | undefined) => taken !== undefined && taken > drawn;
  const videoIsCurrent = async () => {
    await redraw();
    return current(recording.taken.at(-1));
  };

  let waitedFrom: number;
  do {
    await expect.poll(videoIsCurrent, 'The video shows the page as it is now').toBe(true);
    if (recording.showing && recording.rested?.equals(recording.showing)) return; // rested on already
    waitedFrom = recording.taken.length;
    await page.waitForTimeout(pause);
  } while (!recording.taken.slice(waitedFrom).every(current));
  recording.rested = recording.showing;
}

/** In the recording, keeps what was just shown on screen long enough to read. */
export async function hold(page: Page): Promise<void> {
  await rest(page, 3000);
}

/**
 * In the recording, one short pause between the steps of a sequence a viewer follows, such as Tab
 * presses. Like `hold`, it first makes sure the video shows the step.
 */
export async function beat(page: Page): Promise<void> {
  await rest(page, 700);
}

/** The id of the strip that `say` draws. Measurements of a screen leave it out. */
export const captionId = 'evidence-caption';

/**
 * Says something in the test's own words on a screen of the app, in a strip along one edge of the
 * window. The strip takes no part in the page: it is outside the page's content, and hidden from
 * assistive technology and from clicks. Until story 1.3 gives the recording captions, this is how a
 * video names what it shows. Saying something new replaces what was said before.
 */
export async function say(page: Page, words: string, edge: 'top' | 'bottom' = 'bottom') {
  await page.evaluate(
    ({ id, text, inset }) => {
      const strip = document.getElementById(id) ?? document.createElement('div');
      strip.id = id;
      strip.setAttribute('aria-hidden', 'true');
      strip.style.cssText =
        `position:fixed;inset:${inset};z-index:2147483647;padding:8px 16px;pointer-events:none;` +
        'font:15px/1.3 Arial,Helvetica,sans-serif;color:#fff;background:#043e66;';
      strip.textContent = text;
      document.documentElement.append(strip);
    },
    { id: captionId, text: words, inset: edge === 'top' ? '0 0 auto 0' : 'auto 0 0 0' },
  );
}

/** A person of the demo data, by chapter and place in it: `alpha.lead`, `beta.member2`. */
export type DemoPerson = `${'alpha' | 'beta'}.${'lead' | 'coordinator' | `member${1 | 2 | 3}`}`;

/**
 * The `test` every spec starts from. In the recording, a test that passes ends on a picture that
 * was held, whatever its last step was.
 */
export const test = base.extend<{ as: (person: DemoPerson) => Promise<void> }>({
  page: async ({ page }, use, testInfo) => {
    await use(page);
    if (testInfo.status === 'passed' && !page.isClosed()) await hold(page);
  },
  as: async ({ context }, use) => {
    await use((person) => signInAs(context, person));
  },
});

async function addBlock(page: Page, heading: string) {
  const block = await page.evaluateHandle((text) => {
    const title = document.createElement('h2');
    title.textContent = text;
    const output = document.createElement('pre');
    document.body.append(title, output);
    return output;
  }, heading);
  return (text: string) =>
    block.evaluate((output, more) => {
      output.append(more);
      output.scrollIntoView({ block: 'end' });
    }, text);
}

/** Shows a piece of real data on the evidence page. */
export async function show(page: Page, heading: string, text: string): Promise<void> {
  const append = await addBlock(page, heading);
  await append(text);
  await hold(page);
}

/** Shows a real picture on the evidence page: a frame cut from a video, a screenshot a run saved. */
export async function showPicture(page: Page, heading: string, png: Buffer): Promise<void> {
  await page.evaluate(
    async ([text, source]) => {
      const title = document.createElement('h2');
      title.textContent = text;
      const picture = new Image();
      picture.src = source;
      picture.style.cssText = 'display:block;max-width:100%;max-height:560px;border:1px solid;';
      document.body.append(title, picture);
      await picture.decode();
      picture.scrollIntoView({ block: 'end' });
    },
    [heading, `data:image/png;base64,${png.toString('base64')}`] as const,
  );
  await hold(page);
}

/** Says something in the test's own words, set apart from what a command printed. */
export async function caption(page: Page, text: string): Promise<void> {
  await page.evaluate((words) => {
    const note = document.createElement('p');
    note.textContent = words;
    document.body.append(note);
    note.scrollIntoView({ block: 'end' });
  }, text);
  await hold(page);
}

/**
 * Runs a real command, without a shell, and shows its output on the evidence page as it arrives.
 * The command is the program and its arguments, one each, so a path with a space stays one path.
 */
export async function run(
  page: Page,
  [file, ...args]: readonly [string, ...string[]],
  { cwd, env }: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<{ exitCode: number | null; output: string }> {
  const append = await addBlock(page, `$ ${[file, ...args].join(' ')}`);
  const child = spawn(file, args, {
    cwd,
    env: { ...process.env, FORCE_COLOR: '0', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  let shown = Promise.resolve();
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk: Buffer) => {
      const text = stripVTControlCharacters(chunk.toString());
      output += text;
      shown = shown.then(() => append(text));
    });
  }
  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  await shown;
  await append(`\n[exit code ${exitCode}]`);
  await hold(page);
  return { exitCode, output };
}
