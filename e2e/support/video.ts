import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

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

/** What a recording says along its top edge for a while: when it starts, and how long it is on screen. */
export interface Scene {
  shows: 'title card' | 'caption';
  from: number;
  seconds: number;
}

// The top 48 rows of a 1280 by 720 frame, which lie inside a caption strip of any length, at half
// size and four times a second.
const band = { width: 640, height: 24, perSecond: 4 };
const cut = `fps=${band.perSecond},crop=iw:${2 * band.height}:0:0,scale=${band.width}:${band.height},format=gray`;

/**
 * Reads from the frames of a recording what it says along its top edge, as a viewer would see it.
 * The title card and the caption strip are the one dark thing a recording puts there: a dark band
 * with light letters in it is a caption, a dark band without is the title card, and other letters
 * are another caption. A frame with neither says nothing and belongs to no scene. The strip is
 * off the screen for a moment while a page loads, so a caption counts once however often it is cut.
 * It tells sentences apart, not spellings: the same strip differs by up to half a percent from
 * frame to frame, two sentences by six percent or more, and the line is drawn at two.
 */
export async function scenesOf(file: string): Promise<Scene[]> {
  const { stdout } = await exec(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-vf', cut, '-f', 'rawvideo', '-'],
    { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024 },
  );
  const size = band.width * band.height;
  const scenes: (Scene & { letters: boolean[] })[] = [];
  for (let at = 0; at + size <= stdout.length; at += size) {
    const letters = Array.from(stdout.subarray(at, at + size), (grey) => grey > 128);
    const lit = letters.filter(Boolean).length / size;
    if (lit > 0.4) continue;
    const shows = lit > 0.005 ? 'caption' : 'title card';
    const last = scenes.at(-1);
    const changed = letters.filter((letter, pixel) => letter !== last?.letters[pixel]).length;
    if (last?.shows === shows && changed / size < 0.02) last.seconds += 1 / band.perSecond;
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
