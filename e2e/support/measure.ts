import type { Locator, Page } from '@playwright/test';

/** Functions that measure a screen the way a design reviewer would, so that a test can assert on numbers. */

/** WCAG's contrast ratio between two colours, each `[red, green, blue]` from 0 to 255. */
export function contrast(one: readonly number[], other: readonly number[]): number {
  const luminance = (colour: readonly number[]) => {
    const [red = 0, green = 0, blue = 0] = colour.map((channel) => {
      const share = channel / 255;
      return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** `#13D6B0` as the browser writes it: `rgb(19, 214, 176)`. */
export function asRgb(hex: string): string {
  const channels = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return `rgb(${channels.join(', ')})`;
}

/**
 * Every colour the screen draws with: text, fills, edges, focus rings, shadows, gradients and the
 * strokes of icons. Each comes with one place that uses it, so that a stray colour can be found.
 */
export function coloursUsed(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const used: Record<string, string> = {};
    const colour = /rgba?\([^)]+\)|#[0-9a-f]{3,8}\b|\b(?:oklch|oklab|color|hsl)\([^)]+\)/gi;
    for (const element of document.querySelectorAll('body, body *')) {
      const where = `<${element.tagName.toLowerCase()}> ${element.textContent.trim().slice(0, 40)}`;
      const note = (value: string) => {
        for (const found of value.match(colour) ?? []) {
          if (found !== 'rgba(0, 0, 0, 0)') used[found] ??= where;
        }
      };
      // The element itself, and what it draws before and after its content: the orb's lights are there.
      for (const part of [null, '::before', '::after']) {
        const style = getComputedStyle(element, part);
        if (part && style.content === 'none') continue;
        note(style.color);
        note(style.backgroundColor);
        note(style.backgroundImage);
        note(style.boxShadow);
        if (style.outlineStyle !== 'none') note(style.outlineColor);
        for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
          if (style[`border${side}Width`] !== '0px') note(style[`border${side}Color`]);
        }
        if (element instanceof SVGElement) note(`${style.stroke} ${style.fill}`);
      }
    }
    return used;
  });
}

/** What stands closer to an element than `clearance` pixels, on any side: the edges of the page included. */
export function intrudersWithin(element: Locator, clearance: number): Promise<string[]> {
  return element.evaluate(
    (target, { space }) => {
      const own = target.getBoundingClientRect();
      const zone = {
        left: own.left - space,
        right: own.right + space,
        top: own.top - space,
        bottom: own.bottom + space,
      };
      const found: string[] = [];
      if (zone.left < 0) found.push('the left edge of the page');
      if (zone.top + window.scrollY < 0) found.push('the top edge of the page');
      if (zone.right > document.documentElement.clientWidth)
        found.push('the right edge of the page');

      const inZone = (box: DOMRect) =>
        box.width > 0 &&
        box.height > 0 &&
        box.left < zone.right &&
        box.right > zone.left &&
        box.top < zone.bottom &&
        box.bottom > zone.top;
      const range = document.createRange();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ALL);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node instanceof Text && node.data.trim()) {
          range.selectNodeContents(node);
          if (Array.from(range.getClientRects()).some(inZone)) found.push(`"${node.data.trim()}"`);
        }
        if (!(node instanceof Element) || node.contains(target)) continue;
        const style = getComputedStyle(node);
        const drawn =
          style.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
          style.backgroundImage !== 'none' ||
          style.boxShadow !== 'none' ||
          style.borderTopWidth !== '0px' ||
          node.matches('img, svg, input, button');
        if (drawn && style.visibility !== 'hidden' && inZone(node.getBoundingClientRect())) {
          found.push(`<${node.tagName.toLowerCase()}> ${node.textContent.trim().slice(0, 40)}`);
        }
      }
      return found;
    },
    { space: clearance },
  );
}

/**
 * The drawing an image carries in its own address (`data:image/svg+xml`), as the text the browser
 * draws it from. An image that is fetched, or that is a bitmap, carries none.
 */
export async function drawingCarriedBy(image: Locator): Promise<string> {
  const address = (await image.getAttribute('src')) ?? '';
  const [, base64, carried] = /^data:image\/svg\+xml(;base64)?,(.*)$/s.exec(address) ?? [];
  if (carried === undefined) {
    throw new Error(`The image carries no drawing. Its address begins: ${address.slice(0, 40)}`);
  }
  return base64 ? Buffer.from(carried, 'base64').toString() : decodeURIComponent(carried);
}

/**
 * A drawing's size and the outline of its one path, with every run of space as one space: how a
 * drawing is written between its numbers changes nothing of what it draws.
 */
export function shapeOf(drawing: string) {
  const said = (word: string) =>
    new RegExp(`\\s${word}=(["'])([^"']*)\\1`).exec(drawing)?.[2]?.replace(/\s+/g, ' ').trim();
  return { viewBox: said('viewBox'), outline: said('d') };
}

/**
 * The lightest and the darkest channel of an image's pixels, from 0 to 255, leaving out those that
 * are see-through: 0 and 0 for a picture all in black, 255 and 255 for one all in white.
 */
export function inkOf(image: Locator): Promise<{ lightest: number; darkest: number }> {
  return image.evaluate((picture: HTMLImageElement) => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [picture.naturalWidth, picture.naturalHeight];
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser has no 2D canvas.');
    context.drawImage(picture, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const solid: number[] = [];
    for (let at = 0; at < data.length; at += 4) {
      if ((data[at + 3] ?? 0) >= 128)
        solid.push(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0);
    }
    if (solid.length === 0) throw new Error('The picture has no pixels.');
    return solid.reduce(
      ({ lightest, darkest }, channel) => ({
        lightest: Math.max(lightest, channel),
        darkest: Math.min(darkest, channel),
      }),
      { lightest: 0, darkest: 255 },
    );
  });
}

/** The colour behind an element: the fill of the nearest thing under it that has one. */
export function backdropOf(element: Locator): Promise<number[]> {
  return element.evaluate((target) => {
    for (let under = target.parentElement; under; under = under.parentElement) {
      const fill = getComputedStyle(under).backgroundColor;
      if (fill !== 'rgba(0, 0, 0, 0)') return (fill.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    }
    return [255, 255, 255]; // a page with no fill at all is white
  });
}

/** The focus ring of an element as it is drawn now, and whether the whole ring can be seen. */
export function focusRingOf(element: Locator) {
  return element.evaluate((target) => {
    const style = getComputedStyle(target);
    const reach = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const box = target.getBoundingClientRect();
    const holds = (frame: { left: number; top: number; right: number; bottom: number }) =>
      box.left - reach >= frame.left &&
      box.top - reach >= frame.top &&
      box.right + reach <= frame.right &&
      box.bottom + reach <= frame.bottom;
    const window_ = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    let uncut = holds(window_);
    for (let around = target.parentElement; around; around = around.parentElement) {
      const clips = getComputedStyle(around).overflow !== 'visible';
      if (clips && !holds(around.getBoundingClientRect())) uncut = false;
    }
    return {
      line: `${style.outlineWidth} ${style.outlineStyle}`,
      offset: style.outlineOffset,
      colour: (style.outlineColor.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number),
      uncut,
    };
  });
}

/**
 * The colours an element is drawn with, read from a picture of it and not from its styles. Each
 * point is a share of the element's box, from 0 to 1 across and down. What loops is drawn as it
 * starts, so that the same point is the same colour on every run.
 */
export async function pixelsOf(
  element: Locator,
  points: readonly (readonly [across: number, down: number])[],
): Promise<number[][]> {
  const picture = await element.screenshot({ animations: 'disabled', scale: 'css' });
  return element.page().evaluate(
    async ({ png, at }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.width, image.height];
      const context = canvas.getContext('2d');
      if (!context) throw new Error('This browser has no 2D canvas.');
      context.drawImage(image, 0, 0);
      return at.map(([across, down]) => {
        const [x, y] = [across * (image.width - 1), down * (image.height - 1)].map(Math.round);
        return Array.from(context.getImageData(x ?? 0, y ?? 0, 1, 1).data.slice(0, 3));
      });
    },
    { png: picture.toString('base64'), at: points },
  );
}

/**
 * Every colour that is drawn in one part of the window, read from a picture of it and not from
 * its styles: `rgb(255, 255, 255)` alone where nothing but a white card is drawn. The part is given
 * as the browser measures a box, in the window's own pixels.
 */
export async function coloursDrawnIn(
  page: Page,
  part: { left: number; top: number; right: number; bottom: number },
): Promise<string[]> {
  const clip = {
    x: Math.ceil(part.left),
    y: Math.ceil(part.top),
    width: Math.floor(part.right) - Math.ceil(part.left),
    height: Math.floor(part.bottom) - Math.ceil(part.top),
  };
  if (clip.width < 1 || clip.height < 1) return [];
  const picture = await page.screenshot({ clip, animations: 'disabled', scale: 'css' });
  return page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [image.width, image.height];
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser has no 2D canvas.');
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const drawn = new Set<string>();
    for (let at = 0; at < data.length; at += 4) {
      drawn.add(`rgb(${String(data[at])}, ${String(data[at + 1])}, ${String(data[at + 2])})`);
    }
    return Array.from(drawn);
  }, picture.toString('base64'));
}

/**
 * In how many pixels two pictures differ: none when they are one picture, pixel for pixel. Two
 * pictures of different sizes differ in every pixel of the larger.
 */
export function pixelsThatDiffer(page: Page, one: Buffer, other: Buffer): Promise<number> {
  return page.evaluate(
    async (pngs) => {
      const [first, second] = await Promise.all(
        pngs.map(async (png) => {
          const image = new Image();
          image.src = `data:image/png;base64,${png}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          [canvas.width, canvas.height] = [image.width, image.height];
          const context = canvas.getContext('2d');
          if (!context) throw new Error('This browser has no 2D canvas.');
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height);
        }),
      );
      if (!first || !second) throw new Error('Two pictures are compared.');
      if (first.width !== second.width || first.height !== second.height) {
        return Math.max(first.data.length, second.data.length) / 4;
      }
      let differing = 0;
      for (let at = 0; at < first.data.length; at += 4) {
        if ([0, 1, 2, 3].some((channel) => first.data[at + channel] !== second.data[at + channel]))
          differing += 1;
      }
      return differing;
    },
    [one.toString('base64'), other.toString('base64')],
  );
}

/**
 * The lines an element's words are drawn on, from the top: each line as its words. This is where
 * the browser broke the text in this window, which no style says.
 */
export function linesOf(element: Locator): Promise<string[]> {
  return element.evaluate((target) => {
    const lines = new Map<number, string[]>();
    const range = document.createRange();
    const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const top = Math.round(range.getBoundingClientRect().top);
        lines.set(top, [...(lines.get(top) ?? []), word[0]]);
      }
    }
    return Array.from(lines)
      .sort(([above], [below]) => above - below)
      .map(([, words]) => words.join(' '));
  });
}

/**
 * The lines of an element's words that are drawn past its own sides, each as how far, in pixels.
 * Empty when every line stands inside. A word too long for its line runs past the side of its
 * box, which no box of the layout shows: a heading in a sheet does so without moving the page.
 */
export function linesOutside(element: Locator): Promise<number[]> {
  return element.evaluate((target) => {
    const box = target.getBoundingClientRect();
    const words = document.createRange();
    words.selectNodeContents(target);
    return Array.from(words.getClientRects())
      .filter((line) => line.width > 0)
      .map((line) => Math.round(Math.max(box.left - line.left, line.right - box.right)))
      .filter((past) => past > 0);
  });
}

/** What sticks out of the window sideways, or is cut off by its own box. Empty when the screen fits. */
export function misfits(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const page_ = document.documentElement;
    if (page_.scrollWidth > page_.clientWidth) {
      found.push(`the page is ${page_.scrollWidth} wide in a window of ${page_.clientWidth}`);
    }
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      const box = element.getBoundingClientRect();
      const name = `<${element.tagName.toLowerCase()}> ${element.textContent.trim().slice(0, 40)}`;
      if (box.width === 0 || box.height === 0) continue;
      // Words for a screen reader only are kept in a single pixel: cut on purpose, and not seen.
      if (box.width <= 1 && box.height <= 1) continue;
      if (box.left < 0 || box.right > page_.clientWidth + 0.5) found.push(`${name} sticks out`);
      // An input scrolls its own text, which is not a fault of the layout.
      const cut = element.scrollWidth > element.clientWidth + 1 && !element.matches('input');
      if (cut && getComputedStyle(element).overflowX !== 'visible') found.push(`${name} is cut`);
    }
    return found;
  });
}

/** One font the browser really drew text with, as Chromium's developer tools report it. */
export interface DrawnFont {
  family: string;
  /** True for a font the page brought with it, false for one installed on the machine. */
  fromThePage: boolean;
}

/**
 * The fonts the text under `root` was drawn with. This is what was painted, not what the stylesheet
 * asked for: a font stack names wishes, and the machine picks the first one it has.
 */
export async function fontsDrawn(page: Page, root = 'body'): Promise<DrawnFont[]> {
  const tools = await page.context().newCDPSession(page);
  await tools.send('DOM.enable');
  await tools.send('CSS.enable');
  const document = await tools.send('DOM.getDocument');
  const within = await tools.send('DOM.querySelector', {
    nodeId: document.root.nodeId,
    selector: root,
  });
  const { nodeIds } = await tools.send('DOM.querySelectorAll', {
    nodeId: within.nodeId,
    selector: '*',
  });
  const drawn = new Map<string, DrawnFont>();
  for (const nodeId of [within.nodeId, ...nodeIds]) {
    const { fonts } = await tools.send('CSS.getPlatformFontsForNode', { nodeId });
    for (const font of fonts) {
      drawn.set(font.familyName, { family: font.familyName, fromThePage: font.isCustomFont });
    }
  }
  await tools.detach();
  return Array.from(drawn.values());
}
