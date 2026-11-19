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

/** A stretch of a recording that shows one thing along its top edge, with when it starts and how long it lasts. */
export interface Scene {
  shows: 'title card' | 'caption' | 'screen';
  from: number;
  seconds: number;
}

// The top 48 rows of a 1280 by 720 frame, which lie inside a caption strip of any length, at half
// size and four times a second.
const band = { width: 640, height: 24, perSecond: 4 };
const cut = `fps=${band.perSecond},crop=iw:${2 * band.height}:0:0,scale=${band.width}:${band.height},format=gray`;

/**
 * Reads the scenes of a recording from its frames, as a viewer would see them. The title card and
 * the caption strip are the one dark thing a recording puts along the top of the window: a dark
 * band with light letters in it is a caption, a dark band without is the title card, and anything
 * else is a screen with nothing said about it. Other letters in the band are another caption.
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
    const frame = Array.from(stdout.subarray(at, at + size));
    const letters = frame.map((grey) => grey > 128);
    const lit = letters.filter(Boolean).length / size;
    const shows = lit > 0.4 ? 'screen' : lit > 0.005 ? 'caption' : 'title card';
    const last = scenes.at(-1);
    const changed = letters.filter((letter, pixel) => letter !== last?.letters[pixel]).length;
    if (last?.shows === shows && changed / size < 0.01) {
      last.seconds += 1 / band.perSecond;
    } else {
      scenes.push({
        shows,
        from: at / size / band.perSecond,
        seconds: 1 / band.perSecond,
        letters,
      });
    }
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
