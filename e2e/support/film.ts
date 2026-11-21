import { execFile } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import type { Page } from '@playwright/test';
import { frame } from '../../scripts/lib/screens.mjs';
import { captionStrip, nothing, readingTime, stage, titleCard, type Edge } from './captions';

const exec = promisify(execFile);

/** A film has 25 pictures a second. A tick is one of them, counted from the first. */
const perSecond = 25;
const ticksIn = (milliseconds: number) => Math.floor((milliseconds * perSecond) / 1000);
const seconds = (ticks: number) => (ticks / perSecond).toFixed(2);

/**
 * How the pictures of a page become the frame of the video: as large as fits, in the middle, on the
 * stage. A window smaller than the frame is drawn larger, one larger than the frame smaller. Each
 * picture is fitted by itself, because a test may change the size of its window as it goes.
 */
const fitted =
  `scale=${frame.width}:${frame.height}:force_original_aspect_ratio=decrease:flags=lanczos:eval=frame,` +
  `pad=${frame.width}:${frame.height}:(ow-iw)/2:(oh-ih)/2:${stage.replace('#', '0x')}:eval=frame`;

/** Rows of the frame, counted in pixels from its top: from `top` down to `bottom`. */
export interface Rows {
  top: number;
  bottom: number;
}

/**
 * The rows of the frame that a part of a window takes once the window is fitted to the frame, as
 * `fitted` fits it. The part is given as the browser measures it, from the window's top. Nothing
 * for a part that is scrolled out of the window.
 */
export function rowsInFrame(
  window: { width: number; height: number },
  part: Rows,
): Rows | undefined {
  const fits = Math.min(frame.width / window.width, frame.height / window.height);
  const above = (frame.height - window.height * fits) / 2;
  const [top, bottom] = [Math.max(0, part.top), Math.min(window.height, part.bottom)];
  return bottom > top ? { top: above + top * fits, bottom: above + bottom * fits } : undefined;
}

/** Whether a strip covers a part of something and leaves the rest of it to be seen. */
export const cuts = (strip: Rows, thing: Rows) =>
  thing.top < strip.bottom &&
  thing.bottom > strip.top &&
  !(thing.top >= strip.top && thing.bottom <= strip.bottom);

/** H.264 in the form older iPhones play, with the index first so that a phone starts playing at once. */
const forPhones = [
  ...['-c:v', 'libx264', '-profile:v', 'main', '-preset', 'veryfast', '-crf', '18'],
  ...['-movflags', '+faststart', '-an'],
];
/** WebM, which the browsers on a desktop play and the board keeps. VP9, because it is cut as fast as the MP4. */
const forBrowsers = [
  ...['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1'],
  ...['-crf', '30', '-b:v', '0', '-an'],
];

/**
 * The film of one page of a recorded test.
 *
 * While the test runs it keeps the pictures the browser draws of the page, and the words said over
 * them with the moment each was said. Nothing is put into the page: the page under test is as it
 * would be in a fast run. When the test is over the film is cut with ffmpeg: a title card, then the
 * pictures fitted to the frame, with each caption laid over the frame from the moment it was said.
 * So a caption belongs to the frame and is the same size whatever window was filmed.
 */
export class Film {
  /** When the browser took each picture it handed over, in milliseconds, oldest first. */
  readonly taken: number[] = [];
  /** The picture that arrived last: what the film is showing now. */
  showing: Buffer | null = null;

  readonly #page: Page;
  readonly #folder: string;
  readonly #pictures: { file: string; tick: number }[] = [];
  readonly #saved: Promise<void>[] = [];
  readonly #cues: { at: number; words: string; edge: Edge }[] = [];
  /** The newest picture of the tick that is running. It is kept when the next tick begins. */
  #newest: { tick: number; data: Buffer } | undefined;
  /** Whether a picture came smaller than the window it shows, and so would be blurred in the frame. */
  #blurred = false;
  /** The rows the strip of a caption takes, by how many captions there had been when it was measured. */
  #strip: { said: number; rows: Rows } | undefined;

  private constructor(page: Page, folder: string) {
    this.#page = page;
    this.#folder = folder;
  }

  /**
   * Starts filming a page, and answers when the film has its first picture. The pictures are kept
   * in `folder` until the film is cut.
   */
  static async start(page: Page, folder: string): Promise<Film> {
    await mkdir(folder, { recursive: true });
    const film = new Film(page, folder);
    await film.#roll();
    return film;
  }

  /**
   * Asks the browser for its pictures of the page until the first one is here.
   *
   * Being told that the pictures have started is not enough. The browser refuses to start them
   * while the page is between two documents, on its way to an address. Playwright does not pass
   * the refusal on, and then no picture ever comes, whatever the page goes on to show (NA-15: a
   * test that opened an evidence page as its first act was now and then not filmed at all, and
   * failed at its first rest). A start that the browser took sends a picture of the page as it
   * stands within a fiftieth of a second. So a start that has sent none in many times that long
   * is ended and made again, with more patience each time in case it was the machine that was
   * slow: a start that is ended before its first picture has lost nothing.
   */
  async #roll(): Promise<void> {
    const patience = [250, 500, 1000, 2000, 4000, 8000];
    for (const milliseconds of patience) {
      if (await this.#ask(milliseconds)) return;
      // A page that was closed meanwhile has no pictures to give: its film stays empty.
      if (this.#page.isClosed()) return;
      await this.#page.screencast.stop();
    }
    throw new Error(
      `The browser handed this film no picture of its page, though it was asked ${patience.length} ` +
        `times in ${Math.round(patience.reduce((sum, each) => sum + each) / 1000)} seconds.`,
    );
  }

  /** Asks the browser for its pictures once, and says whether one came within `patience` milliseconds. */
  #ask(patience: number): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.#page.screencast
        .start({
          size: frame,
          onFrame: ({ data, timestamp, viewportWidth, viewportHeight }) => {
            resolve(true);
            this.#take(data, timestamp, { width: viewportWidth, height: viewportHeight });
          },
        })
        .then(() => wait(patience, false, { ref: false }))
        .then(resolve, reject);
    });
  }

  #take(data: Buffer, at: number, window: { width: number; height: number }): void {
    const [first = at] = this.taken;
    // Under load an older picture can arrive after a newer one. A film never goes back.
    if (at <= (this.taken.at(-1) ?? -Infinity)) return;
    // To take a picture of something larger than the window, as a test that reads colours does,
    // the browser makes the window larger for a moment. A picture from that moment has other
    // proportions than the window. Nobody would have seen it, and the film leaves it out.
    const picture = sizeOf(data);
    const proportions = (picture.width * window.height) / (picture.height * window.width);
    if (Math.abs(proportions - 1) > 0.02) return;
    this.taken.push(at);
    this.showing = data;
    // A picture is the window itself, made smaller only to fit the frame. The browser makes its
    // pictures in one size for everybody who asks, and whoever asked first chose it.
    const fits = Math.min(1, frame.width / window.width, frame.height / window.height);
    this.#blurred ||= picture.width < Math.floor(window.width * fits) - 1;
    // A page that moves is drawn sixty times a second. The film keeps the last picture of each tick.
    const tick = ticksIn(at - first);
    if (this.#newest && this.#newest.tick < tick) this.#keep(this.#newest);
    this.#newest = { tick, data };
  }

  #keep({ tick, data }: { tick: number; data: Buffer }): void {
    const file = `${tick}.jpg`;
    this.#pictures.push({ file, tick });
    this.#saved.push(writeFile(join(this.#folder, file), data));
  }

  /** How many captions there have been so far. */
  get said(): number {
    return this.#cues.length;
  }

  /** From now on, these words are the caption, along this edge of the frame. */
  say(words: string, edge: Edge = 'top'): void {
    this.#cues.push({ at: Date.now(), words, edge });
  }

  /**
   * The rows of the frame that the caption strip lies over now, as the film will be cut. Before
   * anything was said the caption is the criterion, `unsaid`, as in a film with no words of its own.
   */
  async strip(unsaid: string): Promise<Rows> {
    if (this.#strip?.said === this.said) return this.#strip.rows;
    const { words, edge } = this.#cues.at(-1) ?? { words: unsaid, edge: 'top' as const };
    const easel = await this.#browser().newPage({ viewport: frame });
    await easel.setContent(captionStrip(words, edge));
    const box = await easel.locator('p').boundingBox();
    await easel.context().close();
    if (!box) throw new Error('The browser drew no strip for this caption.');
    const rows = { top: box.y, bottom: box.y + box.height };
    this.#strip = { said: this.said, rows };
    return rows;
  }

  /**
   * Ends the filming and cuts the film: `<output>.webm`, and `<output>.mp4` for phones. It opens on
   * a title card that stays for its reading time. A film in which nothing was said has the
   * criterion as its caption, so that no video is without words. Answers with the WebM, or with
   * nothing if the browser never drew the page.
   */
  async cut(
    card: { story: string; criterion: string },
    output: string,
  ): Promise<string | undefined> {
    const ended = Date.now();
    if (!this.#page.isClosed()) await this.#page.screencast.stop();
    if (this.#newest) this.#keep(this.#newest);
    await Promise.all(this.#saved);
    const [first] = this.taken;
    const last = this.#pictures.at(-1);
    if (first === undefined || !last) return undefined;
    if (this.#blurred) {
      throw new Error(
        'The browser handed this film pictures smaller than the window they show. Something else ' +
          'asked it for pictures first, at a size of its own: in a recording the trace must take ' +
          'no screenshots (playwright.config.ts).',
      );
    }

    const title = ticksIn(readingTime(`${card.story} ${card.criterion}`, 3000));
    const end = Math.max(ticksIn(ended - first), last.tick + 1);
    const tickOf = (at: number) => Math.min(end, Math.max(0, ticksIn(at - first)));
    const cues =
      this.#cues.length > 0
        ? this.#cues
        : [{ at: first, words: card.criterion, edge: 'top' as const }];

    // The pictures, each until the next. The first lies under the title card for as long as that stays.
    const pictures = this.#pictures.map(({ file, tick }, at) => ({
      file,
      ticks: (this.#pictures[at + 1]?.tick ?? end) - tick + (at === 0 ? title : 0),
    }));
    // The words over them: nothing under the title card and until the first caption, then each
    // caption until the next.
    const still = await this.#easel();
    const words = [
      { file: await still('nothing', nothing), ticks: title + tickOf(cues[0]?.at ?? first) },
    ];
    for (const [at, { words: said, edge, at: from }] of cues.entries()) {
      const ticks = tickOf(cues[at + 1]?.at ?? Infinity) - tickOf(from);
      words.push({ file: await still(`caption-${at}`, captionStrip(said, edge)), ticks });
    }
    const opening = titleCard(card.story, card.criterion);
    await still('title', opening);
    await still.done();

    const inFolder = (file: string) => join(this.#folder, file);
    await writeFile(inFolder('pictures.ffconcat'), track(pictures));
    await writeFile(inFolder('words.ffconcat'), track(words));
    await ffmpeg([
      // Pictures of another size go through the same filters, which fit each one by itself.
      ...['-reinit_filter', '0', '-f', 'concat', '-i', inFolder('pictures.ffconcat')],
      ...['-f', 'concat', '-i', inFolder('words.ffconcat')],
      ...['-loop', '1', '-framerate', String(perSecond), '-t', seconds(title)],
      ...['-i', inFolder('title.png')],
      '-filter_complex',
      `[0]fps=${perSecond},${fitted}[pictures];[1]fps=${perSecond}[words];` +
        '[pictures][words]overlay=shortest=1[film];' +
        // The title card lies over everything until it has been read, and then is gone.
        '[film][2]overlay=eof_action=pass,format=yuv420p,split[phones][browsers]',
      ...['-map', '[phones]', ...forPhones, `${output}.mp4`],
      ...['-map', '[browsers]', ...forBrowsers, `${output}.webm`],
    ]);
    await rm(this.#folder, { recursive: true });
    return `${output}.webm`;
  }

  /**
   * Answers with a function that draws a title card or a caption strip as a picture the size of the
   * frame, see-through where the film is to be seen. The browser of the test draws it, on a page of
   * its own.
   */
  async #easel() {
    const easel = await this.#browser().newPage({ viewport: frame });
    const still = async (name: string, html: string) => {
      await easel.setContent(html);
      await easel.screenshot({ path: join(this.#folder, `${name}.png`), omitBackground: true });
      return `${name}.png`;
    };
    return Object.assign(still, { done: () => easel.context().close() });
  }

  /** The browser the test runs in, which also draws what a film adds: on pages of its own, never on the test's. */
  #browser() {
    const browser = this.#page.context().browser();
    if (!browser)
      throw new Error('A film is cut in the browser the test ran in, and that browser is gone.');
    return browser;
  }
}

/** A list of stills for ffmpeg to play one after another, each for its number of ticks. */
function track(stills: { file: string; ticks: number }[]): string {
  const shown = stills.filter(({ ticks }) => ticks > 0);
  return (
    'ffconcat version 1.0\n' +
    shown.map(({ file, ticks }) => `file '${file}'\nduration ${seconds(ticks)}\n`).join('') +
    // The last still is named twice: the list gives a still its length only when another follows.
    `file '${shown.at(-1)?.file ?? ''}'\n`
  );
}

/** The size of a JPEG picture in pixels, read from the part of the file that describes it. */
function sizeOf(jpeg: Buffer): { width: number; height: number } {
  // After the first two bytes a JPEG is a row of parts, each with its kind and its length.
  for (let at = 2; at + 9 < jpeg.length; at += 2 + jpeg.readUInt16BE(at + 2)) {
    const kind = jpeg[at + 1] ?? 0;
    if (kind >= 0xc0 && kind <= 0xc2) {
      return { width: jpeg.readUInt16BE(at + 7), height: jpeg.readUInt16BE(at + 5) };
    }
  }
  return { width: 0, height: 0 };
}

async function ffmpeg(args: string[]): Promise<void> {
  try {
    // At the priority of everything else: no other test of the recording is being played while a
    // film is cut (playwright.config.ts), and a cut that gave way to whatever else the machine was
    // doing took more than the five minutes it has when four processors were busy.
    await exec('ffmpeg', ['-v', 'error', '-y', ...args]);
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
    throw new Error(
      missing
        ? 'The video of a test is cut with ffmpeg, which this machine does not have. `pnpm app:doctor` says how to get it.'
        : `ffmpeg could not cut the video of this test. ${String(error)}`,
      { cause: error },
    );
  }
}
