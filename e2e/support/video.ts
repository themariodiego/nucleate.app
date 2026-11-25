import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Edge } from './captions';

const exec = promisify(execFile);

/** What ffprobe reads from a video file: how its picture is stored, its size and its length. */
export async function probe(file: string) {
  const asked = 'stream=codec_name,pix_fmt,width,height:format=duration';
  const { stdout } = await exec('ffprobe', [
    ...['-v', 'error', '-select_streams', 'v:0', '-show_entries', asked, '-of', 'json', file],
  ]);
  const { streams, format } = JSON.parse(stdout) as {
    streams: { codec_name: string; pix_fmt: string; width: number; height: number }[];
    format: { duration: string };
  };
  const [picture] = streams;
  if (!picture) throw new Error(`${file} has no picture.`);
  return {
    codec: picture.codec_name,
    pixels: picture.pix_fmt,
    width: picture.width,
    height: picture.height,
    seconds: Number(format.duration),
  };
}

/** What a recording says along one of its edges for a while: when it starts, and how long it is on screen. */
export interface Scene {
  shows: 'title card' | 'caption';
  from: number;
  seconds: number;
}

// The 48 rows of a 1280 by 720 frame along an edge, which lie inside a caption strip of any length
// along that edge, at half size and four times a second.
const band = { width: 640, height: 24, perSecond: 4 };
const cut = (edge: Edge) =>
  `fps=${band.perSecond},crop=iw:${2 * band.height}:0:${edge === 'top' ? '0' : `ih-${2 * band.height}`},` +
  `scale=${band.width}:${band.height},format=gray`;

/**
 * Reads from the frames of a recording what it says along an edge, the top unless the bottom is
 * named, as a viewer would see it.
 * The title card and the caption strip are the two black things a film is cut with: a band that is
 * black from side to side with white letters in it is a caption, one that is black alone is the
 * title card, and other letters are another caption. Anything else says nothing and belongs to no
 * scene: a screen of the app, or the stage beside a narrow window, which is grey and not black.
 * It tells sentences apart, not spellings: the same strip differs by a few pixels in a thousand
 * from frame to frame, two sentences by thirty or more, and the line is drawn at ten.
 */
export async function scenesOf(file: string, edge: Edge = 'top'): Promise<Scene[]> {
  const { stdout } = await exec(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-vf', cut(edge), '-f', 'rawvideo', '-'],
    { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024 },
  );
  const size = band.width * band.height;
  const scenes: (Scene & { letters: boolean[] })[] = [];
  for (let at = 0; at + size <= stdout.length; at += size) {
    const pixels = Array.from(stdout.subarray(at, at + size));
    const letters = pixels.map((grey) => grey > 128);
    const [black, white] = [
      pixels.filter((grey) => grey < 24).length,
      letters.filter(Boolean).length,
    ];
    // The edges of letters are grey: a tenth of the band at most.
    if (black < 0.6 * size || black + white < 0.9 * size) continue;
    const shows = white > 0.005 * size ? 'caption' : 'title card';
    const last = scenes.at(-1);
    const changed = letters.filter((letter, pixel) => letter !== last?.letters[pixel]).length;
    if (last?.shows === shows && changed / size < 0.01) last.seconds += 1 / band.perSecond;
    else
      scenes.push({
        shows,
        from: at / size / band.perSecond,
        seconds: 1 / band.perSecond,
        letters,
      });
  }
  return scenes.map(({ shows, from, seconds }) => ({ shows, from, seconds }));
}

/** One frame of a recording as a PNG picture, `at` seconds in. */
export async function frameOf(file: string, at: number): Promise<Buffer> {
  const { stdout } = await exec(
    'ffmpeg',
    [
      '-v',
      'error',
      '-ss',
      String(at),
      '-i',
      file,
      '-frames:v',
      '1',
      '-f',
      'image2',
      '-c:v',
      'png',
      '-',
    ],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
  );
  return stdout;
}

/**
 * The letters of the caption along the top of a frame, `at` seconds in, measured as a viewer sees
 * them: how many lines there are, and how tall a line is from the top of an `h` to the foot of a
 * `p`, in pixels of the frame. It looks at the left end of the strip, where a caption starts.
 */
export async function captionLettersOf(
  file: string,
  at: number,
): Promise<{ lines: number; height: number }> {
  const [width, height] = [320, 240];
  const { stdout } = await exec(
    'ffmpeg',
    [
      ...['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1'],
      ...['-vf', `crop=${width}:${height}:0:0,format=gray`, '-f', 'rawvideo', '-'],
    ],
    { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 },
  );
  const lines: number[] = [];
  let inLetters = false;
  for (let row = 0; row < height; row += 1) {
    const pixels = stdout.subarray(row * width, (row + 1) * width);
    // The strip is dark with light letters. The first row that is neither is the screen under it.
    if (pixels.filter((grey) => grey < 96).length < 0.4 * width) break;
    const letters = pixels.some((grey) => grey > 128);
    if (letters && inLetters) lines[lines.length - 1] = (lines.at(-1) ?? 0) + 1;
    else if (letters) lines.push(1);
    inLetters = letters;
  }
  return { lines: lines.length, height: Math.max(0, ...lines) };
}

/**
 * The tallest black thing in a frame, `at` seconds in, that is not a caption strip: a primary
 * button of the app. Where it starts and ends across the frame, how many rows it takes, and how
 * many of those have its white letters in them: a line of them from the top of an `l` to the foot
 * of a `g`. `ink` is the first row from the top, no strip's, that has anything black in it at
 * all: a logotype, a line of text.
 *
 * A row is the thing's from the start of its first run of 40 black pixels and more to the end of
 * its last. Letters and a logotype have no such run. A strip reaches the left edge of the frame.
 * The run is not taken from the row's first black pixel: where the dark stage beside a narrow
 * window meets the light window, the coding of a film leaves single darker pixels, other ones
 * each time it is cut. And the thing is the tallest stack of such rows, so that the line under a
 * link, which has a run too, is not counted as one more row of the button.
 */
export async function blackBlockOf(file: string, at: number) {
  const { width, height } = await probe(file);
  const { stdout } = await exec(
    'ffmpeg',
    [
      ...['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1'],
      ...['-vf', 'format=gray', '-f', 'rawvideo', '-'],
    ],
    { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 },
  );
  const none = { left: width, right: 0, height: 0, letters: 0 };
  let [ink, tallest, stack] = [height, none, none];
  for (let row = 0; row < height; row += 1) {
    const pixels = stdout.subarray(row * width, (row + 1) * width);
    const first = pixels.findIndex((grey) => grey < 24);
    if (first > 0 && pixels.filter((grey) => grey < 24).length > 2) ink = Math.min(ink, row);
    let [from, to, run] = [-1, -1, 0];
    for (let x = Math.max(0, first); x <= width; x += 1) {
      if ((pixels[x] ?? 255) < 24) run += 1;
      else if (run >= 40) [from, to, run] = [from < 0 ? x - run : from, x - 1, 0];
      else run = 0;
    }
    if (first <= 0 || from < 0) {
      stack = none;
      continue;
    }
    stack = {
      left: Math.min(stack.left, from),
      right: Math.max(stack.right, to),
      height: stack.height + 1,
      letters: stack.letters + (pixels.subarray(from, to).some((grey) => grey > 128) ? 1 : 0),
    };
    if (stack.height > tallest.height) tallest = stack;
  }
  return { ...tallest, ink, width: tallest.right - tallest.left + 1 };
}

/**
 * How light each frame of a recording is, from 0 for black to 255 for white, to a hundredth: one
 * number for each of its 25 frames a second. Of the page under the caption, where a film that
 * moves in on something dark gets darker frame by frame and stays so while it rests there; or of
 * the caption along the top, which changes in the frame its words do.
 */
export async function lightOf(file: string, part: 'page' | 'caption' = 'page'): Promise<number[]> {
  const rows = part === 'page' ? 'crop=iw:ih-180:0:180' : 'crop=iw:72:0:0';
  // In two goes: one go from this many pixels to one does not take all of them into the mean.
  const mean = `${rows},format=gray16le,scale=40:8:flags=area,scale=1:1:flags=area,format=gray16le`;
  const read = ['-v', 'error', '-i', file, '-vf', mean, '-f', 'rawvideo', '-'];
  const { stdout } = await exec('ffmpeg', read, { encoding: 'buffer' });
  return Array.from({ length: stdout.length / 2 }, (_, at) => stdout.readUInt16LE(2 * at) / 256);
}
