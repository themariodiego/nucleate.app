import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  iconFrom,
  icoOf,
  pwaIcons,
  served,
  sizes,
  squareIconFrom,
  symbolFile,
} from './app-icon.mjs';

const brand = readFileSync(symbolFile, 'utf8');
/** The symbol's outline, as the brand's file has it between its quotation marks. */
const [, outline = ''] = /<path d="([^"]+)"\/>/.exec(brand) ?? [];

describe('the icon, composed from the brand’s symbol', () => {
  const icon = iconFrom(brand);

  it('holds the symbol’s outline exactly as the brand drew it, once, and draws nothing else but the disc', () => {
    expect(outline.length).toBeGreaterThan(500);
    expect(icon.split(`<path d="${outline}"/>`)).toHaveLength(2);
    expect(icon.match(/<[a-z]+/g)).toEqual(['<svg', '<circle', '<g', '<path']);
  });

  it('sets it in the middle of a white disc as wide as the icon, at about 74% of the disc’s width', () => {
    // The brand's file is 206 wide and 122 high, with the symbol in its middle. In an icon 278
    // wide that is 74%, and it is moved by half of what is left over: 36 across and 78 down.
    expect(brand).toContain('viewBox="0 0 206 122"');
    expect(icon).toContain('viewBox="0 0 278 278"');
    expect(icon).toContain('<circle cx="139" cy="139" r="139" fill="#FFFFFF"/>');
    expect(icon).toContain('<g transform="translate(36 78)">');
  });

  it('neither scales the symbol nor gives it a colour: it is moved, and stays the file’s own black', () => {
    expect(icon.match(/transform/g)).toHaveLength(1);
    expect(icon.match(/fill|style|class|stroke|opacity/g)).toEqual(['fill']);
  });

  it('is made of nothing but a file like the brand’s: one outline, with no colour of its own', () => {
    const [box, path] = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 4">',
      '<path d="M0,0h10v4z"/>',
    ];
    expect(iconFrom(`${box}${path}</svg>`)).toContain(path);
    expect(() => iconFrom(`${box}${path}${path}</svg>`)).toThrow(/one outline/);
    expect(() => iconFrom(`${box}${path}<circle r="2"/></svg>`)).toThrow(/<circle>/);
    expect(() => iconFrom(`${box}<path class="st0" d="M0,0h10v4z"/></svg>`)).toThrow(/class st0/);
    expect(() => iconFrom(`${box.replace(/ viewBox="[^"]+"/, '')}${path}</svg>`)).toThrow(
      /how large/,
    );
  });

  // What the icon took unread until the logotype's files were read too: each could change what a
  // browser draws of a later upload. scripts/lib/brand-drawing.test.mjs has the whole list.
  it.each([
    [
      'a rule of style for every outline',
      '</style>',
      'path{fill:#FF0000;}</style>',
      'rule of style',
    ],
    [
      'a colour on its frame',
      ' viewBox=',
      ' fill="#FF0000" viewBox=',
      'fill="#FF0000" on its <svg>',
    ],
    ['a drawing inside it', '<path', '<svg viewBox="0 0 9 9"></svg><path', 'a second <svg>'],
    [
      'an element with a prefix',
      '<path',
      '<svg:rect width="206" height="122"/><path',
      '<svg:rect>',
    ],
    [
      'a stylesheet from elsewhere',
      '<svg',
      '<?xml-stylesheet href="a.css"?><svg',
      '<?xml-stylesheet?>',
    ],
    ['a document type with entities', '<svg', '<!DOCTYPE svg [<!ENTITY a "b">]><svg', '<!DOCTYPE>'],
  ])('is not made of a file with %s', (_, where, added, named) => {
    const changed = brand.replace(where, added);
    expect(changed).not.toBe(brand);
    expect(() => iconFrom(changed)).toThrow(named);
  });

  it('is not made of the white symbol, whose outline it would turn black', () => {
    const white = readFileSync(new URL('Nucleate-Symbol-RGB-Negative.svg', symbolFile), 'utf8');
    expect(() => iconFrom(white)).toThrow('The symbol’s file draws in white');
  });
});

/** The width and height a PNG file says it has, in its first lines. */
const sizeOf = (/** @type {Buffer} */ png) => {
  expect(png.toString('latin1', 0, 8)).toBe('\x89PNG\r\n\x1a\n');
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

/** The pictures an icon file holds, as its list at the top says: the size each is listed with, and its bytes. */
function heldIn(/** @type {Buffer} */ ico) {
  expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
  return Array.from({ length: ico.readUInt16LE(4) }, (_, index) => {
    const entry = ico.subarray(6 + 16 * index, 22 + 16 * index);
    const [length, from] = [entry.readUInt32LE(8), entry.readUInt32LE(12)];
    return {
      listedAs: [entry[0], entry[1]],
      colour: [entry.readUInt16LE(4), entry.readUInt16LE(6)],
      bytes: ico.subarray(from, from + length),
    };
  });
}

describe('an icon file of several sizes', () => {
  it('lists each picture with its size, one plane of 32 bits, and where its bytes are, and holds them as they are', () => {
    const [small, large] = [Buffer.from('a small picture'), Buffer.from('a larger picture')];
    const held = heldIn(
      icoOf([
        { size: 16, png: small },
        { size: 48, png: large },
      ]),
    );
    expect(held).toEqual([
      { listedAs: [16, 16], colour: [1, 32], bytes: small },
      { listedAs: [48, 48], colour: [1, 32], bytes: large },
    ]);
  });
});

describe('the icon’s files in the web app', () => {
  const kept = (/** @type {string} */ name) => readFileSync(new URL(name, served));

  it('icon.svg is what scripts/app-icon.mjs composes from the brand’s file today', () => {
    // Changed by hand, or left behind by a change to the brand's file: the script makes it anew.
    expect(kept('icon.svg').toString()).toBe(iconFrom(brand));
  });

  it('the bitmaps have the sizes they are made in', () => {
    expect(sizeOf(kept('icon.png'))).toEqual([sizes.png, sizes.png]);
    const held = heldIn(kept('favicon.ico'));
    expect(held.map(({ listedAs }) => listedAs)).toEqual(sizes.ico.map((side) => [side, side]));
    expect(held.map(({ bytes }) => sizeOf(bytes))).toEqual(held.map(({ listedAs }) => listedAs));
  });

  it('the installable PWA icons exist in the expected PNG sizes and manifest.webmanifest matches them', () => {
    for (const { file, size } of pwaIcons) {
      expect(sizeOf(kept(file)), file).toEqual([size, size]);
    }
    expect(squareIconFrom(brand, 0.58)).toContain(
      '<rect width="356" height="356" fill="#FFFFFF"/>',
    );
    /** @type {unknown} */
    const rawManifest = JSON.parse(kept('manifest.webmanifest').toString('utf8'));
    const manifest =
      /** @type {{ name: string, short_name: string, start_url: string, scope: string, display: string, background_color: string, theme_color: string, icons: { src: string, sizes: string, type: string, purpose: string }[] }} */ (
        rawManifest
      );
    expect(manifest).toMatchObject({
      name: 'nucleate.app',
      short_name: 'nucleate.app',
      start_url: '/?source=pwa',
      scope: '/',
      display: 'standalone',
      background_color: '#F9FAFB',
      theme_color: '#000000',
    });
    expect(manifest.icons).toEqual([
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ]);
    const html = readFileSync(new URL('../index.html', served), 'utf8');
    expect(html.match(/<script\b/gi)).toHaveLength(1);
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon-180.png" />',
    );
  });
});
