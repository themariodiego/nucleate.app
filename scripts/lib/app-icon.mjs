// The app's icon, made from the brand's own file (docs/DESIGN.md, section 10).
//
// The product owner chose its look on 21 November 2026: the mirror of nucleate.org's icon, which
// is the brand's symbol in white on a black disc. Ours is the symbol in black on a white disc as
// wide as the icon, with nothing drawn outside the disc, and the symbol in its middle at about
// 74% of the disc's width, as theirs is.
//
// The symbol is the brand's vector file, and its outline is taken from that file as it is: moved
// into the middle of the disc, never redrawn, scaled or given a colour. The icon is first of all
// a drawing, `icon.svg`, which a browser that takes one draws at any size. For everything that
// takes no drawing, the project's own browser draws it into bitmaps: a file of small pictures at
// the address browsers ask for unasked, and a large one for a client of the connector, which the
// protocol only requires to draw PNG.
import { readFileSync, writeFileSync } from 'node:fs';

/** The brand's symbol: one outline, in the file's own black. Read, never written. */
export const symbolFile = new URL(
  '../../brand/nucleate/Nucleate-Symbol-RGB-Positive.svg',
  import.meta.url,
);
/** Where the web app keeps what it serves beside its page, at fixed addresses. */
export const served = new URL('../../apps/web/public/', import.meta.url);

/** The sizes of the icon's bitmaps, in pixels: the one of `icon.png`, and those `favicon.ico` holds. */
export const sizes = { png: 512, ico: [16, 32, 48] };

/** How much of the disc's width the symbol's file takes. */
const share = 0.74;

/**
 * The icon as a drawing: the symbol of a file like the brand's, in the middle of a white disc.
 * Two things are taken of the file: how large it says it is (`viewBox`), and the outline of its
 * one path. A file with any other element, or with a path that carries more than its outline, is
 * refused. Three things are dropped unread, though each could change what a browser draws of the
 * file: its rules of style, whatever its first element says beside its size, and an element
 * whose name is prefixed `svg:` or `style:`, which is taken for the frame or the styles. The
 * brand's file has none that does. A list of all that such a file may hold belongs to the change
 * that reads the logotype's own vector files.
 * @param {string} symbol the brand's file, as text
 */
export function iconFrom(symbol) {
  const [, width, height] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(symbol) ?? [];
  if (!width || !height) throw new Error('The symbol’s file does not say how large it is.');
  // Every element of the file but its frame and its list of styles.
  const drawn = symbol.match(/<(?!svg\b|style\b)[a-z][^>]*>/gi) ?? [];
  const [outline = ''] = drawn;
  if (drawn.length !== 1 || !/^<path d="[^"]+"\/>$/.test(outline)) {
    throw new Error('The symbol’s file is not one outline with no colour of its own.');
  }
  // An even side, so that the disc's middle is a whole number.
  const side = 2 * Math.round(Number(width) / share / 2);
  const [across, down] = [(side - Number(width)) / 2, (side - Number(height)) / 2];
  const half = String(side / 2);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(side)} ${String(side)}">`,
    `<circle cx="${half}" cy="${half}" r="${half}" fill="#FFFFFF"/>`,
    `<g transform="translate(${String(across)} ${String(down)})">${outline}</g>`,
    '</svg>\n',
  ].join('\n');
}

/**
 * An icon file (`.ico`) that holds a PNG for each size: a list of what it holds, then the
 * pictures as they are.
 * @param {{ size: number, png: Buffer }[]} pictures each no larger than 255 pixels
 */
export function icoOf(pictures) {
  const list = Buffer.alloc(6 + 16 * pictures.length);
  list.writeUInt16LE(1, 2); // an icon, not a cursor
  list.writeUInt16LE(pictures.length, 4);
  let from = list.length;
  pictures.forEach(({ size, png }, index) => {
    const entry = list.subarray(6 + 16 * index);
    entry.writeUInt8(size, 0);
    entry.writeUInt8(size, 1);
    entry.writeUInt16LE(1, 4); // one plane
    entry.writeUInt16LE(32, 6); // of 32 bits a pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(from, 12);
    from += png.length;
  });
  return Buffer.concat([list, ...pictures.map(({ png }) => png)]);
}

/**
 * Writes the icon's files from the brand's symbol, in place of the ones that are there.
 * @param {URL} [folder] where to; the web app's own folder unless another is named
 * @returns {Promise<string[]>} the names of the files written
 */
export async function written(folder = served) {
  const icon = iconFrom(readFileSync(symbolFile, 'utf8'));
  // Asked for here, and not at the top: composing the drawing needs no browser.
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  try {
    // The drawing is the whole page, so it fills a window of any size, and nothing is behind it.
    const page = await browser.newPage();
    await page.goto(`data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}`);
    const png = async (/** @type {number} */ size) => {
      await page.setViewportSize({ width: size, height: size });
      return { size, png: await page.screenshot({ omitBackground: true }) };
    };
    const small = [];
    for (const size of sizes.ico) small.push(await png(size));
    const files = {
      'icon.svg': icon,
      'icon.png': (await png(sizes.png)).png,
      'favicon.ico': icoOf(small),
    };
    for (const [name, contents] of Object.entries(files)) {
      writeFileSync(new URL(name, folder), contents);
    }
    return Object.keys(files);
  } finally {
    await browser.close();
  }
}
