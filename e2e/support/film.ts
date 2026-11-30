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

/** A part of a window as the browser measures it, or a part of the frame: its edges, in pixels. */
export interface Box extends Rows {
  left: number;
  right: number;
}

type Size = typeof frame;
/** The whole frame: what a film looks at when it is not close. */
export const whole: Box = { left: 0, top: 0, right: frame.width, bottom: frame.height };
/** How much larger or smaller a window is drawn to fit the frame, as `fitted` fits it. */
const fitOf = (window: Size) => Math.min(frame.width / window.width, frame.height / window.height);

/**
 * Where a part of a window lies in the video once the window is fitted to the frame and the film
 * looks at `look`, a part of the frame that it draws as large as the frame. The part is given as
 * the browser measures it. Nothing for a part that is scrolled out of the window or is outside
 * the look.
 */
export function inFrame(window: Size, part: Box, look = whole): Box | undefined {
  const [fits, larger] = [fitOf(window), frame.width / (look.right - look.left)];
  const across = (at: number) =>
    ((frame.width - window.width * fits) / 2 + at * fits - look.left) * larger;
  const down = (at: number) =>
    ((frame.height - window.height * fits) / 2 + at * fits - look.top) * larger;
  const seen = {
    left: Math.max(0, across(Math.max(0, part.left))),
    right: Math.min(frame.width, across(Math.min(window.width, part.right))),
    top: Math.max(0, down(Math.max(0, part.top))),
    bottom: Math.min(frame.height, down(Math.min(window.height, part.bottom))),
  };
  return seen.right > seen.left && seen.bottom > seen.top ? seen : undefined;
}

/**
 * A close-up draws a pixel of the window as 8/3 pixels of the frame. The app's body type, 15 and 17
 * pixels, is then 40 and 45 in the frame, as a caption is 44: 12 and 14 on a phone held upright,
 * where nothing a viewer must read is smaller than 12. A window as large as the frame shows 480 by
 * 270 of its pixels so. There is no close-up from further away: its words could not be read.
 */
const close = 8 / 3;
/** The room a close-up has for what it is of, on every side, in pixels of the window. */
const room = 16;

/**
 * Why a step that named something gets no close-up: nothing it named is to be seen in the window;
 * what it named is too large; every close-up would show a part of a logotype; a logotype it named
 * has no room for its clear height, `cramped`. And `covered`: it lies under the caption and nothing
 * shows it clear of that, neither a close-up, because it stands at the frame's edge on the
 * caption's side, nor the whole screen, where it stays when there is no close-up for another reason.
 */
export type Refusal = 'unseen' | 'large' | 'covered' | 'logotype' | 'cramped';

/**
 * The close-up on some parts of a window: the part of the frame that the film draws as large as
 * the frame, or why there is none. A close-up has one size, in the frame's proportions and in whole
 * pixels, 32 across for every 18 down, so nothing in it is stretched. Only its place is chosen:
 *
 * - all of every part is in it and clear of the caption `strip`, and it lies inside the frame;
 * - a logotype of the page is whole in it, with its own height clear to the caption and to every
 *   edge, or not to be seen in it at all: a logotype shown in part is a logotype drawn wrong;
 * - it stays where the film is, `from`, while that still does. If not, the parts are as near the
 *   middle of what the strip leaves free as the first two rules allow.
 *
 * A part is where a thing shows itself, as the browser measures it; a part out of the window is in
 * no picture and is left out.
 */
export function closeUpOn(
  window: Size,
  parts: Box[],
  { strip = { top: 0, bottom: 0 }, logotypes = [] as Box[], from = whole } = {},
): Box | Refusal {
  const inWhole = (boxes: Box[]) =>
    boxes.map((box) => inFrame(window, box)).filter((box) => box !== undefined);
  const seen = inWhole(parts);
  if (seen.length === 0) return 'unseen';
  const width = 32 * Math.ceil((frame.width * fitOf(window)) / close / 32);
  const height = (width * frame.height) / frame.width;
  // The rows of the close-up that lie under the strip, along its top or along its bottom.
  const above = strip.top > 0 ? 0 : (strip.bottom * height) / frame.height;
  const below = strip.top > 0 ? ((frame.height - strip.top) * height) / frame.height : 0;
  const edge = (side: keyof Box, most: 'min' | 'max') => Math[most](...seen.map((at) => at[side]));
  const [left, right] = [edge('left', 'min'), edge('right', 'max')];
  const [top, bottom] = [edge('top', 'min'), edge('bottom', 'max')];
  const rooms = 2 * room * fitOf(window);
  // With no close-up the film stays whole, and there the strip lies over what it lies over.
  const hidden = seen.some((part) => part.top < strip.bottom && part.bottom > strip.top);
  const stays = (why: Refusal) => (hidden ? 'covered' : why);
  if (right - left + rooms > width || bottom - top + rooms > height - above - below)
    return stays('large');
  // Where the left and the top of the close-up may be, to hold the parts inside the frame.
  const lefts = [Math.max(0, right - width), Math.min(frame.width - width, left)] as const;
  const tops = [
    Math.max(0, bottom - height + below),
    Math.min(frame.height - height, top - above),
  ] as const;
  if (tops[0] > tops[1]) return 'covered';
  const marks = inWhole(logotypes).map((mark) => ({ ...mark, clear: mark.bottom - mark.top }));
  const allowed = (x: number, y: number) =>
    x >= lefts[0] &&
    x <= lefts[1] &&
    y >= tops[0] &&
    y <= tops[1] &&
    marks.every(
      (mark) =>
        mark.right <= x ||
        mark.left >= x + width ||
        mark.bottom <= y + above ||
        mark.top >= y + height - below ||
        (mark.left - mark.clear >= x &&
          mark.right + mark.clear <= x + width &&
          mark.top - mark.clear >= y + above &&
          mark.bottom + mark.clear <= y + height - below),
    );
  if (from.right - from.left === width && allowed(from.left, from.top)) return from;
  // The place nearest the middle is the middle itself or lies along an edge of a logotype's rule.
  // From even pixels: a film's colours are stored for every second one.
  const middle = { x: (left + right - width) / 2, y: (top + bottom - height - above + below) / 2 };
  const even = (places: number[]) =>
    places.flatMap((place) => [2 * Math.floor(place / 2), 2 * Math.ceil(place / 2)]);
  const across = even([
    ...[middle.x, ...lefts],
    ...marks.flatMap((mark) => [mark.right, mark.left - width]),
    ...marks.flatMap((mark) => [mark.left - mark.clear, mark.right + mark.clear - width]),
  ]);
  const down = even([
    ...[middle.y, ...tops],
    ...marks.flatMap((mark) => [mark.bottom - above, mark.top - height + below]),
    ...marks.flatMap((mark) => [
      mark.top - mark.clear - above,
      mark.bottom + mark.clear - height + below,
    ]),
  ]);
  const far = ({ x, y }: typeof middle) => Math.abs(x - middle.x) + Math.abs(y - middle.y);
  const [place] = across
    .flatMap((x) => down.map((y) => ({ x, y })))
    .filter(({ x, y }) => allowed(x, y))
    .sort((one, other) => far(one) - far(other));
  // A logotype that a part lies on is one the step named.
  const named = marks.some((mark) =>
    seen.some(
      (part) =>
        mark.left < part.right &&
        mark.right > part.left &&
        mark.top < part.bottom &&
        mark.bottom > part.top,
    ),
  );
  if (!place) return stays(named ? 'cramped' : 'logotype');
  return { left: place.x, top: place.y, right: place.x + width, bottom: place.y + height };
}

/** How long a film takes to move from one look to the next, in milliseconds. */
export const moveTime = 400;

/**
 * The filter that makes a film look where it was told from each tick on: ffmpeg's `zoompan`, which
 * draws a part of each picture as large as the frame. How far in it is, and where its left and top
 * are, is each a sum over the looks: the step from the look before, taken smoothly over the ticks
 * of `moveTime`. The half pixel makes the part come out in whole pixels, 32 across for 18 down.
 */
function lens(looks: { tick: number; look: Box }[]): string {
  const path = (of: (look: Box) => number) =>
    looks
      .map(({ tick, look }, at) => {
        const along = `clip((on-${tick})/${ticksIn(moveTime)},0,1)`;
        const step = of(look) - of(looks[at - 1]?.look ?? whole);
        return `+(${step})*${along}*${along}*(3-2*${along})`;
      })
      .join('');
  const zoom = (look: Box) => frame.width / (look.right - look.left + 0.5);
  return (
    `zoompan=z='${zoom(whole)}${path(zoom)}':x='0${path((look) => look.left)}'` +
    `:y='0${path((look) => look.top)}':d=1:s=${frame.width}x${frame.height}:fps=${perSecond}`
  );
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
 * pictures fitted to the frame, drawn larger where the film was told to look at a part of it, with
 * each caption laid over the frame from the moment it was said. So a caption belongs to the frame
 * and is the same size whatever window was filmed and however close the film is.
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
  /** How many pictures came smaller than the window they show, and were left out. */
  #small = 0;
  /** Each part of the frame the film was told to look at, with the moment: the whole of it at first. */
  readonly #looks: { at: number; look: Box }[] = [];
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
    // A picture is the window itself, made smaller only to fit the frame. While a screenshot of a
    // part of the page is taken, the browser now and then hands over the whole window drawn to fit
    // inside that part: the window's proportions, at a fraction of its size (seen outside the
    // suite: 50 by 28 of a window 1280 by 720, with the machine busy). Nobody saw that either.
    if (picture.width < Math.floor(window.width * Math.min(1, fitOf(window))) - 1) {
      this.#small += 1;
      return;
    }
    this.taken.push(at);
    this.showing = data;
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

  /** The part of the frame the film looks at now. */
  get look(): Box {
    return this.#looks.at(-1)?.look ?? whole;
  }

  /** Whether the film looks at this part of the frame now. */
  looksAt({ left, top, right }: Box): boolean {
    return left === this.look.left && top === this.look.top && right === this.look.right;
  }

  /** From now on the film looks at this part of the frame: a close-up, or the whole of it again. */
  lookAt(look = whole): void {
    if (!this.looksAt(look)) this.#looks.push({ at: Date.now(), look });
  }

  /**
   * What the film says of the pictures it left out, if it left any out. The browser makes its
   * pictures in one size for everybody who asks, and whoever asked first chose it: a film that got
   * none of the size it asked for was not the first.
   */
  get leftOut(): string | undefined {
    if (this.#small === 0) return undefined;
    return (
      `The browser handed this film ${this.#small} pictures smaller than the window they show, ` +
      `which a film leaves out, and ${this.taken.length} of the right size. When none is of the ` +
      'right size, something else asked it for pictures first, at a size of its own: in a ' +
      'recording the trace must take no screenshots (playwright.config.ts).'
    );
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
    if (first === undefined && this.leftOut) throw new Error(this.leftOut);
    if (first === undefined || !last) return undefined;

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

    // A film that was given no look is cut as it was before there were close-ups.
    const looks = this.#looks.map(({ at, look }) => ({ tick: title + tickOf(at), look }));
    const closeUps = looks.length > 0 ? `,${lens(looks)}` : '';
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
      `[0]fps=${perSecond},${fitted}${closeUps}[pictures];[1]fps=${perSecond}[words];` +
        '[pictures][words]overlay=shortest=1[film];' +
        // The title card lies over everything until it has been read, and then is gone.
        // Chromium sends full-range pictures. Convert their levels as well as their pixel layout:
        // FFmpeg 7 otherwise carries that range into H.264 as yuvj420p.
        '[film][2]overlay=eof_action=pass,scale=out_range=tv,format=yuv420p,split[phones][browsers]',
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
