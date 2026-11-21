// The app's icon, made from the brand's own file (docs/DESIGN.md, section 10).
//
// The product owner chose its look on 21 November 2026: the mirror of nucleate.org's icon, which
// is the brand's symbol in white on a black disc. Ours is the symbol in black on a white disc as
// wide as the icon, with nothing drawn outside the disc, and the symbol centred at about three
// quarters of the disc's width, as theirs is.
//
// The brand kit has no file of the symbol alone yet, so the symbol is cut from the logotype's
// file: everything drawn left of the gap before the word, and nothing else. It is not redrawn,
// recoloured or stretched. The icon is drawn once, large, with each pixel of the symbol as a whole
// block and the symbol centred to the pixel. Each size is then the plain average of the whole
// blocks its pixels cover, so nothing here depends on how a library scales a picture. ffmpeg,
// which the project has for its videos, only reads and writes the image files.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The brand's logotype, black, with the symbol at its left. Read, never written. */
export const logotype = new URL('../../brand/nucleate/nucleate-logo-black.png', import.meta.url);
/** Where the web app keeps what it serves beside its page, at fixed addresses. */
export const served = new URL('../../apps/web/public/', import.meta.url);

/** The files of the icon and the sizes each holds, in pixels: one for a page or a client to draw, one where browsers ask unasked. */
export const files = { 'icon.png': [192], 'favicon.ico': [16, 32, 48] };

/** The side of the large drawing, in pixels: a whole multiple of every size. */
export const canvas = 2304;
/** How much of the disc's width the symbol may take. */
const share = 3 / 4;

/**
 * @typedef {{ width: number, height: number, rgba: Buffer }} Picture four bytes a pixel, row by row
 * @typedef {{ width: number, height: number, ink: Uint8Array }} Symbol how much of each pixel is drawn, 0 to 255
 */

/** @param {string[]} args @param {Buffer} [input] @returns {Buffer} what ffmpeg wrote to its output */
function ffmpeg(args, input) {
  const ran = spawnSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 2 ** 28 });
  if (ran.status !== 0) throw new Error(`ffmpeg failed: ${String(ran.error ?? ran.stderr)}`);
  return ran.stdout;
}

/**
 * The pixels of an image file, or of one of the images an icon file holds.
 * @param {string | URL} file @param {number} [index] which image of the file, from 0 @returns {Picture}
 */
export function pictureIn(file, index = 0) {
  const path = file instanceof URL ? fileURLToPath(file) : file;
  // PAM: a few lines that say the size, then the pixels as they are.
  const pam = ffmpeg([
    ...['-i', path, '-map', `0:v:${String(index)}`, '-frames:v', '1'],
    ...['-c:v', 'pam', '-pix_fmt', 'rgba', '-f', 'image2pipe', '-'],
  ]);
  const end = pam.indexOf('ENDHDR\n') + 'ENDHDR\n'.length;
  const said = pam.toString('latin1', 0, end);
  const [width, height] = ['WIDTH', 'HEIGHT'].map((name) =>
    Number(new RegExp(`^${name} (\\d+)$`, 'm').exec(said)?.[1]),
  );
  if (!width || !height) throw new Error(`${path} could not be read as a picture.`);
  return { width, height, rgba: pam.subarray(end) };
}

/**
 * The symbol in the logotype: what is drawn left of the first column in which nothing is, from the
 * first row to the last. A logotype that is not drawn in black alone is not the one this is for.
 * @param {Picture} logo @returns {Symbol}
 */
export function symbolIn({ width: across, height, rgba }) {
  const drawnAt = (/** @type {number} */ x, /** @type {number} */ y) =>
    rgba[(y * across + x) * 4 + 3] ?? 0;
  const rows = Array.from({ length: height }, (_, y) => y);
  let width = 0;
  while (width < across && rows.some((y) => drawnAt(width, y) > 0)) width += 1;
  const ink = new Uint8Array(width * height);
  for (const y of rows) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * across + x) * 4;
      if (drawnAt(x, y) > 0 && rgba.readUIntBE(at, 3) !== 0) {
        throw new Error('The logotype is not black: this cuts the symbol from the black file.');
      }
      ink[y * width + x] = drawnAt(x, y);
    }
  }
  if (width === 0 || width === across) throw new Error('No symbol stands apart in the logotype.');
  return { width, height, ink };
}

/**
 * The icon at one size: the symbol in black, centred on a white disc as wide as the icon.
 * @param {Symbol} symbol @param {number} size the icon's side in pixels, which divides `canvas`
 * @returns {Buffer} its pixels, four bytes each
 */
export function drawn(symbol, size) {
  // On the large drawing each pixel of the symbol is a block of `block` by `block`. An even block
  // on an even canvas leaves the same whole number of pixels on either side of the symbol.
  const block = 2 * Math.floor((canvas * share) / symbol.width / 2);
  const left = (canvas - block * symbol.width) / 2;
  const top = (canvas - block * symbol.height) / 2;
  const radius = canvas / 2;
  /** How dark the large drawing is at a pixel of the disc: the symbol's ink there, on white. */
  const inkAt = (/** @type {number} */ x, /** @type {number} */ y) => {
    const [column, row] = [Math.floor((x - left) / block), Math.floor((y - top) / block)];
    const inside = column >= 0 && column < symbol.width && row >= 0 && row < symbol.height;
    return inside ? (symbol.ink[row * symbol.width + column] ?? 0) : 0;
  };

  const each = canvas / size;
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      // The pixels of the large drawing under this one: how many are of the disc, and their ink.
      let [ofTheDisc, ink] = [0, 0];
      for (let largeY = y * each; largeY < (y + 1) * each; largeY += 1) {
        for (let largeX = x * each; largeX < (x + 1) * each; largeX += 1) {
          if (Math.hypot(largeX + 0.5 - radius, largeY + 0.5 - radius) > radius) continue;
          ofTheDisc += 1;
          ink += inkAt(largeX, largeY);
        }
      }
      // Outside the disc nothing is drawn, and what is not drawn is kept white: a picture that is
      // made smaller again never gets a dark edge from it.
      const grey = ofTheDisc === 0 ? 255 : 255 - Math.round(ink / ofTheDisc);
      pixels.fill(grey, (y * size + x) * 4, (y * size + x) * 4 + 3);
      pixels[(y * size + x) * 4 + 3] = Math.round((255 * ofTheDisc) / each ** 2);
    }
  }
  return pixels;
}

/**
 * Writes the icon's files from the brand's logotype, in place of the ones that are there.
 * @param {URL} [folder] where to; the web app's own folder unless another is named
 * @returns {string[]} the files written
 */
export function written(folder = served) {
  const symbol = symbolIn(pictureIn(logotype));
  const scratch = mkdtempSync(join(tmpdir(), 'app-icon-'));
  /** One size as a PNG file. `-bitexact` keeps ffmpeg's own name and version out of the file. */
  const png = (/** @type {number} */ size, /** @type {string} */ to) => {
    const side = `${String(size)}x${String(size)}`;
    const raw = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', side, '-i', '-'];
    ffmpeg([...raw, '-frames:v', '1', '-bitexact', '-y', to], drawn(symbol, size));
    return to;
  };
  try {
    return Object.entries(files).map(([name, sizes]) => {
      const to = fileURLToPath(new URL(name, folder));
      const [only = 0] = sizes;
      if (name.endsWith('.png')) return png(only, to);
      // An icon file holds one PNG for each of its sizes, as they are.
      const each = sizes.map((size) => png(size, join(scratch, `${String(size)}.png`)));
      const held = each.flatMap((file) => ['-i', file]);
      const all = each.flatMap((_, index) => ['-map', String(index)]);
      ffmpeg([...held, ...all, '-c', 'copy', '-bitexact', '-y', to]);
      return to;
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
