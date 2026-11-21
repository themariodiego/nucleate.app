import { describe, expect, it } from 'vitest';
import { drawn, files, logotype, pictureIn, served, symbolIn } from './app-icon.mjs';

/**
 * Where something drawn lies and how far it spreads: how much there is of it in all, its middle,
 * and its spread across and down, with each pixel weighed by how much of it is drawn.
 * @param {number} width @param {number} height @param {(x: number, y: number) => number} drawnAt
 */
function lieOf(width, height, drawnAt) {
  let [all, across, down, acrossSquared, downSquared] = [0, 0, 0, 0, 0];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const much = drawnAt(x, y);
      all += much;
      across += much * (x + 0.5);
      down += much * (y + 0.5);
      acrossSquared += much * (x + 0.5) ** 2;
      downSquared += much * (y + 0.5) ** 2;
    }
  }
  const middle = { x: across / all, y: down / all };
  return {
    all,
    middle,
    spread: {
      x: Math.sqrt(acrossSquared / all - middle.x ** 2),
      y: Math.sqrt(downSquared / all - middle.y ** 2),
    },
  };
}

const logo = pictureIn(logotype);
const symbol = symbolIn(logo);
const sizes = Object.values(files).flat();
const icons = new Map(sizes.map((size) => [size, drawn(symbol, size)]));
const iconAt = (/** @type {number} */ size) => icons.get(size) ?? Buffer.alloc(0);

describe('the symbol, cut from the brand’s logotype', () => {
  it('is everything drawn left of the word, and nothing of the word', () => {
    // Measured in the brand's file: the symbol is its first 172 columns, the word begins at 220.
    expect([symbol.width, symbol.height]).toEqual([172, 101]);
    const drawnIn = (/** @type {number} */ from, /** @type {number} */ to) =>
      lieOf(logo.width, logo.height, (x, y) =>
        x >= from && x < to ? (logo.rgba[(y * logo.width + x) * 4 + 3] ?? 0) : 0,
      ).all;
    expect(drawnIn(172, 220)).toBe(0);
    expect(symbol.ink.reduce((sum, ink) => sum + ink, 0)).toBe(drawnIn(0, 220));
    expect(drawnIn(220, logo.width)).toBeGreaterThan(0);
  });

  /** A picture of one row, made of pixels given as red, green, blue and how much is drawn. */
  const row = (/** @type {number[][]} */ ...pixels) => ({
    width: pixels.length,
    height: 1,
    rgba: Buffer.from(pixels.flat()),
  });
  const [black, half, bare, red] = [
    [0, 0, 0, 255],
    [0, 0, 0, 128],
    [0, 0, 0, 0],
    [255, 0, 0, 255],
  ];

  it('ends at the first column in which nothing is drawn, and keeps how much of each pixel is drawn', () => {
    expect(symbolIn(row(black, half, bare, black))).toEqual({
      width: 2,
      height: 1,
      ink: new Uint8Array([255, 128]),
    });
  });

  it('is cut from nothing but a black logotype in which it stands apart', () => {
    expect(() => symbolIn(row(black, red, bare, black))).toThrow(/not black/);
    expect(() => symbolIn(row(black, black))).toThrow(/stands apart/);
    expect(() => symbolIn(row(bare, black))).toThrow(/stands apart/);
  });
});

describe.each(sizes)('the icon at %i pixels', (size) => {
  const icon = iconAt(size);
  const pixel = (/** @type {number} */ x, /** @type {number} */ y) =>
    Array.from(icon.subarray((y * size + x) * 4, (y * size + x) * 4 + 4));
  /** How dark the icon is at a pixel: 0 where it is white or not drawn. */
  const darkAt = (/** @type {number} */ x, /** @type {number} */ y) => 255 - (pixel(x, y)[0] ?? 0);

  it('is a white disc as wide as the icon, with nothing drawn outside it', () => {
    const disc = lieOf(size, size, (x, y) => (pixel(x, y)[3] ?? 0) / 255);
    expect(disc.all / (Math.PI * (size / 2) ** 2)).toBeCloseTo(1, 2);
    expect(disc.middle.x).toBeCloseTo(size / 2, 6);
    expect(disc.middle.y).toBeCloseTo(size / 2, 6);
    expect(pixel(0, 0)).toEqual([255, 255, 255, 0]);
    // The middle of each edge is of the disc, and white.
    expect(pixel(size / 2, 0).slice(0, 3)).toEqual([255, 255, 255]);
    expect(pixel(size / 2, 0)[3]).toBeGreaterThan(200);
  });

  it('is drawn in black and white alone: no pixel has a colour', () => {
    for (let at = 0; at < icon.length; at += 4) {
      expect(icon[at + 1] === icon[at] && icon[at + 2] === icon[at], `pixel ${at / 4}`).toBe(true);
    }
  });

  it('holds the whole symbol, centred, at about three quarters of the disc’s width, and not stretched', () => {
    const asCut = lieOf(
      symbol.width,
      symbol.height,
      (x, y) => symbol.ink[y * symbol.width + x] ?? 0,
    );
    const inTheIcon = lieOf(size, size, darkAt);
    // All of its ink is there and no more: so many pixels of the icon to one of the symbol.
    const scale = Math.sqrt(inTheIcon.all / asCut.all);
    const share = (scale * symbol.width) / size;
    expect(share).toBeGreaterThan(0.72);
    expect(share).toBeLessThan(0.76);
    // The middle of the symbol's box is the middle of the icon.
    expect(inTheIcon.middle.x - scale * (asCut.middle.x - symbol.width / 2)).toBeCloseTo(
      size / 2,
      1,
    );
    expect(inTheIcon.middle.y - scale * (asCut.middle.y - symbol.height / 2)).toBeCloseTo(
      size / 2,
      1,
    );
    // And it is as wide for its height as it was cut: one scale, across and down.
    expect(inTheIcon.spread.x / asCut.spread.x / scale).toBeCloseTo(1, 1);
    expect(inTheIcon.spread.y / asCut.spread.y / scale).toBeCloseTo(1, 1);
  });
});

describe('the icon’s files in the web app', () => {
  it.each(
    Object.entries(files).flatMap(([name, held]) =>
      held.map((size, index) => ({ name, size, index })),
    ),
  )(
    '$name holds, at $size pixels, what scripts/app-icon.mjs makes of the brand’s file today',
    ({ name, size, index }) => {
      const kept = pictureIn(new URL(name, served), index);
      expect([kept.width, kept.height]).toEqual([size, size]);
      // Made by hand, or left behind by a change to the brand's file or to the drawing: run the script.
      expect(kept.rgba.equals(iconAt(size)), 'node scripts/app-icon.mjs makes it anew').toBe(true);
    },
  );
});
