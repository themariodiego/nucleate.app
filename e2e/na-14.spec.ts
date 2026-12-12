import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { brandDrawing } from '../scripts/lib/brand-drawing.mjs';
import { builtFiles, serveBuild } from '../scripts/lib/builds.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { connectorClient } from './support/connector-client';
import { caption, captionBriefly, hold, openEvidencePage, run, show } from './support/evidence';
import { test } from './support/fresh-clone';
import {
  asRgb,
  backdropOf,
  coloursUsed,
  contrast,
  drawingCarriedBy,
  focusRingOf,
  fontsDrawn,
  inkOf,
  intrudersWithin,
  linesOf,
  misfits,
  pixelsOf,
  shapeOf,
} from './support/measure';

// Each test opens its own page and none leans on another, so they run side by side. The recording
// rests on every step for a viewer, which takes a test past the usual half minute.
test.describe.configure({ mode: 'parallel', timeout: 180_000 });

const componentsPage = '/components';

// The Nucleate palette, copied from docs/DESIGN.md, sections 2 and 3, and not read from the app:
// a token with the wrong value must fail here.
const brand = {
  white: '#FFFFFF',
  lightGrey: '#F9FAFC',
  grey: '#E5E7EA',
  black: '#000000',
  green: '#13D6B0',
  blue: '#38C7E8',
  purple: '#918AE1',
  yellow: '#FFC162',
  red: '#FC827F',
  greenLight: '#A6FBE3',
  greenDark: '#045456',
  blueLight: '#AFF2FB',
  blueDark: '#043E66',
  purpleLight: '#E3DEFF',
  purpleDark: '#463473',
  yellowLight: '#FFEFC2',
  yellowDark: '#EC8200',
  redLight: '#FFE4E2',
  redDark: '#B20237',
};
// The greys the design guide adds between the brand's grey and black, for contrast and for states.
const added = { lineStrong: '#878D9A', inkSoft: '#5B616E', inkHover: '#2A2D33' };
const cardShadow = ['rgba(0, 0, 0, 0.03)', 'rgba(16, 24, 40, 0.06)'];
const palette = [...Object.values({ ...brand, ...added }).map(asRgb), ...cardShadow];

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** Brings a block of the page to the top of the window, as a person scrolling to it would. */
async function bringToTop(block: Locator) {
  await block.evaluate((element) => {
    element.scrollIntoView({ block: 'start' });
  });
}

/**
 * Opens a screen with the page's clock stopped, so that a toast's four seconds pass only when the
 * test says so, and a recording can rest on a toast for as long as a viewer needs.
 */
async function openWithClockStopped(page: Page, path: string) {
  await page.clock.install({ time: new Date('2026-11-19T09:00:00') });
  await page.goto(path);
  // Once the screen has its answer: the hour the clock jumps would run out the 20 seconds the app
  // waits for one (story 2.7), and the screen would say it could not be loaded.
  await expect(page.locator('main[aria-busy="true"]')).toHaveCount(0);
  await page.clock.pauseAt(new Date('2026-11-19T10:00:00'));
}

/**
 * The ring of the design guide on the control that has the keyboard: 2 pixels, whole, and easy to
 * tell from what is behind it. It stands 2 pixels off a control. On a control that sits on black it
 * is inside the control's edge, so that all of it is on the black. A ring fades in, so this looks
 * until the ring is there.
 */
async function expectRingOn(control: Locator) {
  await expect(control).toBeFocused();
  await expect(control).toBeInViewport({ ratio: 1 });
  const name = (await control.getAttribute('aria-label')) ?? (await control.innerText());
  const behind = await backdropOf(control);
  const onBlack = asRgb(brand.black) === `rgb(${behind.join(', ')})`;
  await expect(async () => {
    const ring = await focusRingOf(control);
    expect(ring, `The focus ring on "${name}"`).toMatchObject({
      line: '2px solid',
      offset: onBlack ? '-2px' : '2px',
      uncut: true,
    });
    const against = contrast(ring.colour, behind);
    expect(against, `Contrast of the focus ring on "${name}"`).toBeGreaterThanOrEqual(3);
  }).toPass({ timeout: 5000 });
}

/**
 * Every control of the screen that can be used now, in the order of the page: each one stop for
 * Tab. Of a group of radio buttons that is the chosen one: the arrow keys move among the rest,
 * which story 2.8's spec walks (the page had no radio button before it). A toast is not part of
 * the screen.
 */
const controls = (page: Page) =>
  page.locator('main').locator(
    // A field of several lines is among them since story 3.1 brought one to the page. Of a
    // segmented control (story 3.2) Tab reaches the chosen tab, as of a group of radio buttons:
    // the arrow keys move among the rest, which story 3.2's spec walks.
    'button:not([disabled]):not([role="tab"]:not([aria-selected="true"])), input:not([disabled]):not([type="radio"]:not(:checked)), textarea:not([disabled]), select:not([disabled]), a[href]',
  );

/** The toast on screen, if there is one. */
const liveToast = (page: Page) => page.getByRole('status');

// What each orb is lit with: docs/DESIGN.md, section 4, and the brand's light partners.
const orbLights = {
  Focus: [brand.green, brand.blue, brand.greenLight],
  Rank: [brand.purple, brand.blueLight, brand.purpleLight],
  Events: [brand.yellow, brand.redLight, brand.yellowLight],
};

/** The colour of the brand palette that a drawn pixel is closest to. */
function nearestBrandColour(pixel: readonly number[]): string {
  const distance = (hex: string) =>
    Math.hypot(...channels(hex).map((channel, at) => channel - (pixel[at] ?? 0)));
  const [nearest = ''] = Object.values(brand).sort((one, other) => distance(one) - distance(other));
  return nearest;
}

test('AC1: the components page shows buttons, cards, chips, inputs, big numbers, a toast and the orb in the Nucleate palette', async ({
  page,
}) => {
  await test.step('Open the components page', async () => {
    await openWithClockStopped(page, componentsPage);
    await expect(page.getByRole('heading', { level: 1, name: 'Components' })).toBeVisible();
    // The product first, with the orb at the top, and the tokens it is made of after.
    const blocks = await page.getByRole('heading', { level: 2 }).allInnerTexts();
    expect(blocks).toEqual([
      'Orb',
      'Buttons',
      'Chips',
      'Segmented control',
      'Tags',
      'Avatars',
      'Rows',
      'Task controls',
      'Sheet',
      'Inputs',
      'Big numbers',
      'Cards',
      'Toast',
      'Colour',
      'Type',
    ]);
    await hold(page);
  });

  const block = (name: string, seen: string, shows: (block: Locator) => Promise<void>) =>
    test.step(name, async () => {
      const region = page.getByRole('region', { name, exact: true });
      await region.evaluate((element) => {
        element.scrollIntoView({ block: 'center' });
      });
      await shows(region);
      await caption(page, `${name}: ${seen}.`, 'top');
    });

  await block(
    'Orb',
    'a soft sphere that glows, for focus, for rank and for events, breathing slowly',
    async (orbs) => {
      // One orb is as large as on the session screen: half as wide as its card.
      const large = orbs.getByRole('figure', { name: 'At the size of a session' });
      const [largeBox, cardBox] = [
        await large.locator('[aria-hidden="true"]').boundingBox(),
        await orbs.boundingBox(),
      ];
      expect(largeBox?.width, 'The session orb, in pixels').toBeGreaterThanOrEqual(200);
      expect((largeBox?.width ?? 0) / (cardBox?.width ?? 1)).toBeGreaterThan(0.4);

      for (const [name, lights] of Object.entries(orbLights)) {
        const orb = orbs.getByRole('figure', { name, exact: true }).locator('[aria-hidden="true"]');
        await expect(orb).toBeVisible();

        // Drawn: a picture of the orb is in its own colours where the sphere is, and is the card
        // where the sphere is not. An orb that draws nothing is white all over and fails here.
        // Three places on the sphere, away from the white light at its heart, and one corner of its box.
        const [below, lowerRight, left, corner] = await pixelsOf(orb, [
          [0.5, 0.8],
          [0.72, 0.72],
          [0.2, 0.5],
          [0.02, 0.02],
        ]);
        for (const pixel of [below, lowerRight, left]) {
          expect(lights, `The ${name} orb is drawn in its own colours`).toContain(
            nearestBrandColour(pixel ?? []),
          );
        }
        expect([brand.white, brand.lightGrey], `The ${name} orb is round`).toContain(
          nearestBrandColour(corner ?? []),
        );

        // Moving: one animation is running on the orb, six seconds a cycle, without end, and half
        // way through a cycle the orb is 1.04 times as wide as at its start.
        const breathing = await orb.evaluate((element) =>
          element.getAnimations().map((animation) => {
            const timing = animation.effect?.getComputedTiming();
            return {
              name: animation instanceof CSSAnimation ? animation.animationName : null,
              state: animation.playState,
              cycle: timing?.duration,
              cycles: timing?.iterations,
            };
          }),
        );
        expect(breathing, `The ${name} orb breathes`).toEqual([
          { name: 'breathe', state: 'running', cycle: 6000, cycles: Infinity },
        ]);
        const elapsed = () =>
          orb.evaluate((element) => Number(element.getAnimations()[0]?.currentTime));
        const before = await elapsed();
        await expect.poll(elapsed, `The ${name} orb's cycle moves on`).toBeGreaterThan(before);
        const widthAt = (time: number) =>
          orb.evaluate((element, at) => {
            const [animation] = element.getAnimations();
            if (!animation) throw new Error('The orb has no animation.');
            animation.pause();
            animation.currentTime = at;
            const { width } = element.getBoundingClientRect();
            animation.play();
            return width;
          }, time);
        expect((await widthAt(3000)) / (await widthAt(0)), `The ${name} orb swells`).toBeCloseTo(
          1.04,
          2,
        );
      }
    },
  );

  await block(
    'Buttons',
    'primary, secondary and quiet, in a dense row, switched off, under way',
    async (buttons) => {
      const primary = buttons.getByRole('button', { name: 'Start session' });
      await expect(primary).toBeVisible();
      await expect(primary).toHaveCSS('background-color', asRgb(brand.black));
      await expect(primary).toHaveCSS('color', asRgb(brand.white));
      await expect(primary).toHaveCSS('height', '52px');
      const secondary = buttons.getByRole('button', { name: 'Give task back' });
      await expect(secondary).toHaveCSS('background-color', asRgb(brand.white));
      await expect(secondary).toHaveCSS('color', asRgb(brand.black));
      await expect(buttons.getByRole('button', { name: 'Skip for now' })).toBeVisible();
      await expect(buttons.getByRole('button', { name: 'Claim task' })).toHaveCSS('height', '44px');
      await expect(buttons.getByRole('button', { name: 'Publish task' })).toBeDisabled();

      // Under way: the button keeps its name, its width and its colour under the pointer.
      const send = buttons.getByRole('button', { name: 'Send for review' });
      const widthAtRest = (await send.boundingBox())?.width;
      await send.click();
      await expect(send).toHaveAttribute('aria-busy', 'true');
      expect((await send.boundingBox())?.width, 'A busy button keeps its width').toBe(widthAtRest);
      await expect(send, 'A busy button keeps still under the pointer').toHaveCSS(
        'background-color',
        asRgb(brand.black),
      );
      await page.mouse.down();
      await expect(send, 'And under a press').toHaveCSS('background-color', asRgb(brand.black));
      await page.mouse.up();
    },
  );

  await test.step('Two seconds later the button is itself again', async () => {
    const send = page.getByRole('button', { name: 'Send for review' });
    await expect(send).toHaveAttribute('aria-busy', 'true');
    await page.clock.fastForward(2000);
    await expect(send).not.toHaveAttribute('aria-busy');
  });

  await block('Chips', 'a pill with a line icon and a label, black when chosen', async (chips) => {
    const selected = chips.getByRole('button', { name: 'Design', pressed: true });
    await expect(selected).toHaveCSS('background-color', asRgb(brand.black));
    await expect(selected).toHaveCSS('color', asRgb(brand.white));
    const other = chips.getByRole('button', { name: 'Events' });
    await expect(other).toHaveAttribute('aria-pressed', 'false');
    await expect(other).toHaveCSS('background-color', asRgb(brand.white));
    await expect(other.locator('svg')).toBeVisible(); // a line icon beside the label
    await expect(chips.getByRole('button', { name: 'Archive' })).toBeDisabled();
    // Switched off, a chip that was chosen still shows it, and is not drawn as one that was not.
    const pinned = chips.getByRole('button', { name: 'Pinned', pressed: true });
    await expect(pinned).toBeDisabled();
    await expect(pinned).toHaveCSS('background-color', asRgb(brand.grey));
  });

  await block('Inputs', 'at rest with a hint, with an error, switched off', async (inputs) => {
    const title = inputs.getByLabel('Task title');
    await expect(title).toBeEditable();
    await expect(title).toHaveCSS('height', '52px');
    await expect(title).toHaveCSS('border-top-color', asRgb(added.lineStrong));
    const email = inputs.getByLabel('Email');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toHaveAccessibleDescription(
      'Enter the whole address, like sam@example.org.',
    );
    await expect(inputs.getByText('Enter the whole address')).toHaveCSS(
      'color',
      asRgb(brand.redDark),
    );
    await expect(inputs.getByLabel('Chapter')).toBeDisabled();
  });

  await block('Big numbers', 'a large figure with a small label under it', async (numbers) => {
    const figure = numbers.getByText('1,240');
    await expect(figure).toHaveCSS('font-size', '44px');
    const label = numbers.getByText('XP this week');
    await expect(label).toHaveCSS('color', asRgb(added.inkSoft));
    const [figureBox, labelBox] = [await figure.boundingBox(), await label.boundingBox()];
    expect(labelBox?.y, 'The label sits under its figure').toBeGreaterThanOrEqual(
      (figureBox?.y ?? 0) + (figureBox?.height ?? 0),
    );
  });

  await block('Cards', 'white, a large corner, a wide faint shadow, no border', async (cards) => {
    const title = cards.getByRole('heading', { name: 'Write the welcome playbook' });
    await expect(title).toBeVisible();
    // The card is the thing with a shadow that the title sits on.
    const card = await title.evaluate((heading) => {
      let around = heading.parentElement;
      while (around && getComputedStyle(around).boxShadow === 'none') around = around.parentElement;
      if (!around) return null;
      const { backgroundColor, borderRadius, borderTopWidth } = getComputedStyle(around);
      return { backgroundColor, borderRadius, borderTopWidth };
    });
    expect(card).toEqual({
      backgroundColor: asRgb(brand.white),
      borderRadius: '32px',
      borderTopWidth: '0px',
    });
  });

  await block('Toast', 'a black pill at the bottom of the window', async (toast) => {
    await toast.getByRole('button', { name: 'Show a toast', exact: true }).click();
    const shown = page.getByRole('status').getByText('Session saved.');
    await expect(shown).toBeVisible();
    await expect(shown).toBeInViewport({ ratio: 1 });
    const pill = await shown.evaluate((message) => {
      let around: Element | null = message;
      while (around && getComputedStyle(around).backgroundColor === 'rgba(0, 0, 0, 0)') {
        around = around.parentElement;
      }
      return around ? getComputedStyle(around).backgroundColor : null;
    });
    expect(pill, 'A toast is a black pill').toBe(asRgb(brand.black));
    await expect(shown).toHaveCSS('color', asRgb(brand.white));
  });

  await test.step('Every colour on the page, at rest and under the pointer, is from the Nucleate palette', async () => {
    // With reduced motion a control changes colour at once, so no colour is caught half-way. A
    // fade that began before motion was switched off is waited for: the last press was just now.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const stillFading = () =>
      page.evaluate(
        () =>
          document.getAnimations().filter((animation) => animation.playState === 'running').length,
      );
    await expect.poll(stillFading, 'Nothing is still fading').toBe(0);
    const used = await coloursUsed(page);
    for (const control of await controls(page).all()) {
      await control.hover();
      Object.assign(used, await coloursUsed(page));
    }
    const strays = Object.entries(used).filter(([colour]) => !palette.includes(colour));
    expect(strays, 'Colours that are not in docs/DESIGN.md').toEqual([]);
    await bringToTop(page.getByRole('region', { name: 'Colour' }));
    await caption(
      page,
      `The page draws with ${Object.keys(used).length} colours, at rest and under the pointer. ` +
        'Every one is in the palette of the design guide.',
      'top',
    );
  });

  await test.step('With reduced motion on, the orb is still', async () => {
    const orb = page
      .getByRole('figure', { name: 'Focus', exact: true })
      .locator('[aria-hidden="true"]');
    expect(await orb.evaluate((element) => element.getAnimations().length)).toBe(0);
    await page.emulateMedia({ reducedMotion: null });
  });

  await test.step('The page passes the accessibility check', async () => {
    // Axe waits on the page's clock, so the clock runs again, and with it the toast's four seconds.
    // The pointer rests on the toast, which keeps it there for the whole check.
    const toast = liveToast(page).getByText('Session saved.');
    await toast.hover();
    await page.clock.resume();
    await expectNoAccessibilityViolations(page);
    await expect(toast, 'The toast was on screen for the whole check').toBeVisible();
    await caption(
      page,
      'The accessibility check (axe, WCAG 2.2 A and AA) found nothing, and left nothing undecided.',
      'top',
    );
  });
});

/** The brand's logotype for light backgrounds, as its vector file has it. */
const logotype = brandDrawing('Nucleate-Logotype-RGB-Positive.svg', 'black');

/** Draws the clear space a logotype must have, so that a viewer sees what was measured. */
async function outlineClearSpace(logo: Locator) {
  await logo.evaluate((image) => {
    const box = image.getBoundingClientRect();
    const frame = document.createElement('div');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText =
      `position:absolute;left:${box.left - box.height + scrollX}px;top:${box.top - box.height + scrollY}px;` +
      `width:${box.width + 2 * box.height}px;height:${3 * box.height}px;` +
      'box-sizing:border-box;border:1px dashed #b20237;pointer-events:none;';
    document.documentElement.append(frame);
  });
}

test('AC2: the logo is black on a light background, with clear space of at least its own height', async ({
  page,
}) => {
  const components = { name: 'The components page', path: componentsPage, title: 'Components' };
  const signIn = { name: 'The sign-in screen', path: '/', title: 'Sign in to your chapter' };
  const check = ({ name: screen, path, title }: typeof signIn, width: number, height: number) =>
    test.step(`${screen}, ${width} by ${height}`, async () => {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      const logo = page.getByRole('img', { name: 'Nucleate' });
      await expect(logo, 'One logotype on the screen').toHaveCount(1);
      await expect(logo).toBeVisible();

      // Black: every pixel of the picture that is not see-through is black.
      const { lightest } = await inkOf(logo);
      expect(lightest, 'The lightest solid pixel of the logotype, from 0 to 255').toBeLessThan(16);

      // On a light background: the brand's light grey canvas or a white card.
      const backdrop = await backdropOf(logo);
      expect([channels(brand.lightGrey), channels(brand.white)]).toContainEqual(backdrop);

      // The brand's own drawing, and not a picture of one: the page carries the outline of the
      // brand's vector file, number for number. So it is sharp at any size and on any screen.
      expect(shapeOf(await drawingCarriedBy(logo)), 'The drawing the page carries').toEqual(
        shapeOf(logotype.file),
      );

      // Clear space: nothing else within the logotype's own height, on any side.
      const box = await logo.boundingBox();
      if (!box) throw new Error('The logotype has no box.');
      // Never stretched: 32 pixels high, and as wide as the brand's file is for that height.
      expect(box.height, 'The height of the logotype').toBe(32);
      expect(box.width / box.height, 'Its width for its height').toBeCloseTo(
        logotype.width / logotype.height,
        2,
      );
      expect(await intrudersWithin(logo, box.height), 'Inside the clear space').toEqual([]);

      await outlineClearSpace(logo);
      await caption(
        page,
        `${screen}, ${width} by ${height}. The logotype is ${Math.round(box.height)} pixels high. ` +
          'The dashed line is its own height away on every side, and nothing else is inside it.',
        'bottom',
      );
    });

  await check(components, 1280, 720);
  await check(components, 360, 720);
  await check(signIn, 1280, 720);
  await check(signIn, 390, 844);
  await check({ ...signIn, name: 'The sign-in screen, a phone on its side' }, 844, 390);
});

// Roobert is a paid typeface and is not in the repository. An openly licensed font, as unlike
// Arial as can be, stands in for it under Roobert's file name, in a clone that is thrown away.
const standIn = { family: 'Courier Prime', package: '@fontsource/courier-prime' };
const standInFile = fileURLToPath(
  new URL(
    `../node_modules/${standIn.package}/files/courier-prime-latin-400-normal.woff2`,
    import.meta.url,
  ),
);
const fontFolder = 'brand/nucleate/fonts';
/** The one file the app looks for, when it is built or started (apps/web/src/brand-font.ts). */
const fontFile = `${fontFolder}/Roobert-Regular.woff2`;
const fontStack = 'Roobert, Arial, Helvetica, sans-serif';

/** The fonts a page has loaded under Roobert's name, and the font stack it asks for. */
const fontsAsked = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const faces = Array.from(document.fonts).filter((face) => face.family.includes('Roobert'));
    return {
      stack: getComputedStyle(document.body).fontFamily,
      roobert: faces.map((face) => face.status),
    };
  });

/** What this machine draws when a page asks for Arial alone. */
async function arialOnThisMachine(page: Page) {
  await page.evaluate(() => {
    const probe = document.createElement('p');
    probe.id = 'arial-probe';
    probe.style.fontFamily = 'Arial';
    probe.textContent = 'Arial';
    document.body.append(probe);
  });
  const [arial] = await fontsDrawn(page, '#arial-probe');
  await page.locator('#arial-probe').evaluate((probe) => {
    probe.remove();
  });
  return arial;
}

test('AC3: text is set in Roobert when the font files are present, and in Arial when they are not', async ({
  page,
  freshClone,
}) => {
  test.setTimeout(240_000);
  // What this proves: with a font file where Roobert belongs, the app carries it and every text is
  // drawn with the font in that file; without one, nothing of Roobert is asked for and every text
  // is drawn with the font the machine uses for Arial. What it cannot prove: how Roobert itself
  // looks, since the file is a stand-in, and how Arial itself looks on a machine that has none
  // (a cloud machine draws Liberation Sans in its place, and the recording says so). This is the
  // app as `pnpm dev` serves it; the test after this one asks the same of a build.

  await openEvidencePage(page, 'A fresh clone, which has no font files');
  const clone = await test.step('Clone the repository into an empty folder', freshClone);
  await test.step('Set it up, and list the font files it has: none', async () => {
    expect((await run(page, ['pnpm', 'app:setup'], clone)).exitCode).toBe(0);
    const listed = await run(page, ['git', 'ls-files', 'brand'], clone);
    expect(listed.output).not.toMatch(/woff|ttf|otf/i);
  });

  await test.step('Without the font files, every text on the page is drawn in Arial', async () => {
    const origin = await clone.startApp();
    await page.goto(origin + componentsPage);
    await expect(page.getByRole('heading', { level: 1, name: 'Components' })).toBeVisible();

    expect(await fontsAsked(page)).toEqual({ stack: fontStack, roobert: [] });
    const arial = await arialOnThisMachine(page);
    expect(arial?.fromThePage, 'Arial comes from the machine').toBe(false);
    expect(await fontsDrawn(page), 'One font draws all the text: the machine’s Arial').toEqual([
      arial,
    ]);
    const typeface = page.getByRole('region', { name: 'Type' });
    await expect(typeface.getByText('Arial, the fallback')).toBeVisible();

    await bringToTop(typeface);
    const standsIn =
      arial?.family === 'Arial' ? '' : ` This machine has no Arial: ${arial?.family} stands in.`;
    await caption(
      page,
      `No font files in ${fontFolder}. All text is drawn in ${arial?.family}, the machine’s font for Arial.${standsIn}`,
      'bottom',
    );
  });

  await test.step('Put a font file where Roobert belongs, and start the app again', async () => {
    await clone.stopApp();
    await openEvidencePage(page, `A font file in ${fontFolder}`);
    const env = { cwd: clone.cwd };
    expect((await run(page, ['mkdir', '-p', fontFolder], env)).exitCode).toBe(0);
    expect((await run(page, ['cp', standInFile, fontFile], env)).exitCode).toBe(0);
  });

  await test.step('With the font file, every text on the page is drawn in that font', async () => {
    const origin = await clone.startApp();
    await page.goto(origin + componentsPage);
    await expect(page.getByRole('heading', { level: 1, name: 'Components' })).toBeVisible();

    expect(await fontsAsked(page)).toEqual({ stack: fontStack, roobert: ['loaded'] });
    expect(await fontsDrawn(page), 'One font draws all the text: the one in the file').toEqual([
      { family: standIn.family, fromThePage: true },
    ]);
    const typeface = page.getByRole('region', { name: 'Type' });
    await expect(typeface.getByText('Roobert', { exact: true })).toBeVisible();

    await bringToTop(typeface);
    await caption(
      page,
      `Roobert-Regular.woff2 is in ${fontFolder}. All text is drawn with the font in that file ` +
        `(here ${standIn.family}, standing in for Roobert, which is not in the repository).`,
      'bottom',
    );
  });
});

test('A build carries the font file that is there and draws every text with it, and a build without one carries no font and names none', async ({
  page,
  freshClone,
}) => {
  test.setTimeout(240_000);
  // The font criterion on the path that ships: a build, made as GitHub makes the preview's
  // (.github/workflows/preview.yml) in a clone that is thrown away, and served as Cloudflare
  // serves it, under the pages' own headers. The app names its font from its script, with the
  // address the build gave the file (apps/web/src/brand-font.ts): no stylesheet holds a rule for
  // it, so "names" is read from every file of the build and from what the page asks the server.
  const aFont = /\.(woff2?|ttf|otf)\b|Roobert-Regular/i;
  await openEvidencePage(page, 'A fresh clone, built as GitHub builds the preview');
  const clone =
    await test.step('Clone the repository and install what the lockfile names', async () => {
      const made = await freshClone();
      expect((await run(page, ['pnpm', 'install', '--frozen-lockfile'], made)).exitCode).toBe(0);
      return made;
    });

  /** Builds the clone as it stands, and answers with the build's font files and the files that name one. */
  const build = async () => {
    expect((await run(page, ['pnpm', 'build:preview'], clone)).exitCode).toBe(0);
    const files = builtFiles(clone.cwd);
    expect(files.length, 'Files of the build').toBeGreaterThan(4);
    return {
      fonts: files.filter(({ name }) => aFont.test(name)).map(({ name }) => name),
      naming: files.filter(({ contents }) => aFont.test(contents)).map(({ name }) => name),
    };
  };
  /** Serves the clone's build, opens its components page, and answers with the fonts the page asked the server for. */
  const draw = async (look: (fetched: string[]) => Promise<void>) => {
    const served = await serveBuild('preview', clone.cwd);
    try {
      const fetched: string[] = [];
      const note = (answer: Response) => {
        if (answer.request().resourceType() !== 'font') return;
        const kind = answer.headers()['content-type'] ?? 'no type';
        fetched.push(`${new URL(answer.url()).pathname}: ${answer.status()}, ${kind}`);
      };
      page.on('response', note);
      await page.goto(served.origin + componentsPage);
      await expect(page.getByRole('heading', { level: 1, name: 'Components' })).toBeVisible();
      await look(fetched);
      // Left before the build stops being served: a page left open would ask for it again.
      await openEvidencePage(page, 'The build, served as Cloudflare serves it');
      page.off('response', note);
    } finally {
      await served.stop();
    }
  };

  await test.step('Built without a font file: the build carries no font, and none of its files names one', async () => {
    const built = await build();
    expect(built).toEqual({ fonts: [], naming: [] });
    await show(page, 'Font files in the build, and files of it that name one', 'none, and none');
  });

  await test.step('Served, that build asks for no font and draws every text in Arial', async () => {
    await draw(async (fetched) => {
      expect(await fontsAsked(page)).toEqual({ stack: fontStack, roobert: [] });
      const arial = await arialOnThisMachine(page);
      expect(arial?.fromThePage, 'Arial comes from the machine').toBe(false);
      expect(await fontsDrawn(page), 'One font draws all the text: the machine’s Arial').toEqual([
        arial,
      ]);
      expect(fetched, 'Fonts the page asked the server for').toEqual([]);
      const typeface = page.getByRole('region', { name: 'Type' });
      await expect(typeface.getByText('Arial, the fallback')).toBeVisible();
      await bringToTop(typeface);
      await caption(
        page,
        `A build without a font file: no font is fetched, and all text is drawn in ${arial?.family}, the machine’s font for Arial.`,
        'bottom',
      );
    });
  });

  const carried =
    await test.step('Built with a font file where Roobert belongs: the build carries that file, and its script names it', async () => {
      const env = { cwd: clone.cwd };
      expect((await run(page, ['mkdir', '-p', fontFolder], env)).exitCode).toBe(0);
      expect((await run(page, ['cp', standInFile, fontFile], env)).exitCode).toBe(0);
      const built = await build();
      expect(built.fonts, 'Font files in the build').toHaveLength(1);
      const [font = ''] = built.fonts;
      expect(font).toMatch(/^client\/assets\/Roobert-Regular-[\w-]+\.woff2$/);
      // The file itself, byte for byte: a file of that name that held anything else would be no font.
      const inTheBuild = await readFile(join(clone.cwd, 'apps/web/dist', font));
      expect(inTheBuild.equals(await readFile(standInFile)), 'The file as it was put there').toBe(
        true,
      );
      // Named by the app's script, at the address the build gave the file, and by nothing else.
      expect(built.naming).toHaveLength(1);
      expect(built.naming[0]).toMatch(/^client\/assets\/index-[\w-]+\.js$/);
      const script = await readFile(
        join(clone.cwd, 'apps/web/dist', built.naming[0] ?? ''),
        'utf8',
      );
      const address = font.replace(/^client/, '');
      expect(script, 'The script names the file by its address').toContain(address);
      await show(
        page,
        'The font file in the build, named by the script',
        `${font}\n${built.naming[0]}`,
      );
      return address;
    });

  await test.step('Served, that build fetches the file and draws every text with the font in it', async () => {
    await draw(async (fetched) => {
      expect(await fontsAsked(page)).toEqual({ stack: fontStack, roobert: ['loaded'] });
      expect(await fontsDrawn(page), 'One font draws all the text: the one in the file').toEqual([
        { family: standIn.family, fromThePage: true },
      ]);
      // Under the pages' content security policy, which lets a page take a font from the app alone.
      expect(fetched, 'Fonts the page asked the server for').toEqual([
        `${carried}: 200, font/woff2`,
      ]);
      const typeface = page.getByRole('region', { name: 'Type' });
      await expect(typeface.getByText('Roobert', { exact: true })).toBeVisible();
      await bringToTop(typeface);
      await caption(
        page,
        `A build with ${fontFile}: the page fetches the file, and all text is drawn with the font in it ` +
          `(here ${standIn.family}, standing in for Roobert, which is not in the repository).`,
        'bottom',
      );
    });
  });
});

test('A build stops at a logotype file that holds more than a brand drawing, names it, and leaves nothing to deploy', async ({
  page,
  freshClone,
}) => {
  test.setTimeout(240_000);
  // The app takes the logotype's file as it is, and the preview is built and deployed from an epic
  // branch without a test being run. So the build itself reads the file first. This builds as
  // GitHub does for the preview (.github/workflows/preview.yml), in a clone that is thrown away.
  const named = 'Nucleate-Logotype-RGB-Positive.svg';
  await openEvidencePage(page, 'A fresh clone, built as GitHub builds the preview');
  const clone =
    await test.step('Clone the repository and install what the lockfile names', async () => {
      const made = await freshClone();
      expect((await run(page, ['pnpm', 'install', '--frozen-lockfile'], made)).exitCode).toBe(0);
      return made;
    });
  const buildWith = async (file: string) => {
    await writeFile(join(clone.cwd, 'brand/nucleate', named), file);
    const { exitCode, output } = await run(page, ['pnpm', 'build:preview'], clone);
    return { exitCode, output, left: existsSync(join(clone.cwd, 'apps/web/dist')) };
  };

  await test.step('With the brand’s own file, the build is made', async () => {
    expect(await buildWith(logotype.file)).toMatchObject({ exitCode: 0, left: true });
  });

  await test.step('With a script written into the file: no build, and the file and the script are named', async () => {
    const script = '<script>fetch("https://elsewhere.example/")</script>';
    const built = await buildWith(logotype.file.replace('<path', `${script}\n<path`));
    expect(built.output).toContain(`${named} holds an element, <script>.`);
    expect(built, 'The build of a moment ago is gone too').toMatchObject({
      exitCode: 1,
      left: false,
    });
  });

  await test.step('With the white logotype under the black one’s name: no build, and the file and its ink are named', async () => {
    const white = brandDrawing('Nucleate-Logotype-RGB-Negative.svg', 'white');
    const built = await buildWith(white.file);
    expect(built.output).toContain(`${named} draws in white, and was asked for in black.`);
    expect(built).toMatchObject({ exitCode: 1, left: false });
  });
});

test('AC4: every control is reached with the keyboard, and the focus ring always shows where I am', async ({
  page,
}) => {
  await openWithClockStopped(page, componentsPage);
  await expect(page.getByRole('heading', { level: 1, name: 'Components' })).toBeVisible();

  await test.step('Tab through the page: each control takes focus in turn, with a ring', async () => {
    const all = await controls(page).all();
    expect(all.length).toBeGreaterThan(12);
    // The controls that are switched off stand between these in the page. Each Tab lands on the
    // next control that can be used, so a switched-off one that took the keyboard would fail here.
    const off = page.getByRole('main').locator('button:disabled, input:disabled');
    expect(await off.count(), 'Switched-off controls for Tab to pass over').toBeGreaterThan(3);
    await caption(
      page,
      `Pressing Tab ${all.length} times, once for each control on the page.`,
      'top',
    );
    for (const [at, control] of all.entries()) {
      await page.keyboard.press('Tab');
      await expectRingOn(control);
      await captionBriefly(page, `Tab ${at + 1} of ${all.length}.`);
    }
    await hold(page);
  });

  await test.step('Space and Enter work a control: a chip is chosen from the keyboard', async () => {
    const chip = page.getByRole('button', { name: 'Events' });
    await chip.focus();
    await page.keyboard.press('Space');
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
  });

  await test.step('A toast with Undo: F8 reaches Undo from anywhere, with a ring that is whole and on black', async () => {
    const opener = page.getByRole('button', { name: 'Show a toast with Undo' });
    await opener.focus();
    await page.keyboard.press('Enter');
    const undo = liveToast(page).getByRole('button', { name: 'Undo' });
    await expect(undo).toBeVisible();
    await expect(
      liveToast(page).getByText('F8', { exact: true }),
      'The toast names the key',
    ).toBeVisible();
    // Kept in one pixel, so not seen, and not `display: none`, so read out with the message.
    await expect(liveToast(page).getByText('Press F8 for')).toHaveCSS('display', 'block');
    await caption(page, 'A toast with Undo. It names the key that goes to it: F8.', 'top');

    await page.keyboard.press('F8');
    await expectRingOn(undo);
    // The ring is inside the pill, with black on both sides of it: no part of it on what is behind.
    const [ringEdge, pillEdge] = await undo.evaluate((button) => {
      let pill = button.parentElement;
      while (pill && getComputedStyle(pill).backgroundColor === 'rgba(0, 0, 0, 0)') {
        pill = pill.parentElement;
      }
      if (!pill) throw new Error('Undo is not on a pill.');
      return [button, pill].map((part) => {
        const { left, top, right, bottom } = part.getBoundingClientRect();
        return { left, top, right, bottom };
      });
    });
    if (!ringEdge || !pillEdge) throw new Error('Unreachable: two boxes were asked for.');
    for (const side of ['left', 'top'] as const) {
      expect(ringEdge[side] - pillEdge[side], `Black outside the ring, ${side}`).toBeGreaterThan(0);
    }
    for (const side of ['right', 'bottom'] as const) {
      expect(pillEdge[side] - ringEdge[side], `Black outside the ring, ${side}`).toBeGreaterThan(0);
    }
    await caption(page, 'F8 went from the button to Undo in the toast.', 'top');

    // The toast waits for as long as the keyboard is on it.
    await page.clock.fastForward(10_000);
    await expect(undo).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(liveToast(page).getByText('Undone. The task is yours again.')).toBeVisible();
    await expectRingOn(opener);
    await caption(
      page,
      'Enter pressed Undo, and the keyboard is back on the button it came from.',
      'top',
    );
  });
});

/**
 * What the design guide's columns ask of the components page: a single column is no wider than a
 * page for reading, a field no wider than a form, and where there are two columns the three kinds of
 * button stand in one row.
 */
async function expectColumnsToHold(page: Page, columns: number) {
  const widthOf = async (part: Locator) => (await part.boundingBox())?.width ?? 0;
  for (const field of await page.getByRole('textbox').all()) {
    expect(await widthOf(field), 'A field is at most 440 pixels wide').toBeLessThanOrEqual(440);
  }
  if (columns === 1) {
    for (const block of await page.getByRole('region').all()) {
      expect(await widthOf(block), 'One column is at most 720 pixels wide').toBeLessThanOrEqual(
        720,
      );
    }
    return;
  }
  const tops = [];
  for (const name of ['Start session', 'Give task back', 'Skip for now']) {
    tops.push((await page.getByRole('button', { name }).boundingBox())?.y);
  }
  expect(new Set(tops).size, 'Primary, secondary and quiet stand in one row').toBe(1);
}

test('AC5: the page looks right at 360, 768 and 1440 pixels wide', async ({ page }) => {
  const widths = [
    { width: 360, height: 720, columns: 1, radius: '24px', padding: '20px', title: '44px' },
    { width: 768, height: 720, columns: 1, radius: '32px', padding: '32px', title: '64px' },
    { width: 1440, height: 810, columns: 2, radius: '32px', padding: '32px', title: '64px' },
  ];
  for (const { width, height, columns, radius, padding, title } of widths) {
    await test.step(`${width} pixels wide`, async () => {
      await page.setViewportSize({ width, height });
      await page.goto(componentsPage);
      const heading = page.getByRole('heading', { level: 1, name: 'Components' });
      await expect(heading).toBeVisible();
      await caption(page, `The window is ${width} pixels wide.`, 'bottom');

      expect(await misfits(page), 'Nothing sticks out sideways or is cut off').toEqual([]);

      // The type and the cards follow the width: a phone gets the smaller title and the tighter card.
      await expect(heading).toHaveCSS('font-size', title);
      // Each block of the page is a heading with a card under it: the card is the thing with a shadow.
      const cards = await page.getByRole('region').evaluateAll((blocks) =>
        blocks.flatMap((block) => {
          const parts = Array.from(block.querySelectorAll('*'));
          const card = parts.find((part) => getComputedStyle(part).boxShadow !== 'none');
          if (!card) return [];
          const { borderRadius, paddingLeft, paddingTop } = getComputedStyle(card);
          const { left, right } = card.getBoundingClientRect();
          return [{ borderRadius, paddingLeft, paddingTop, left, right }];
        }),
      );
      expect(cards.length, 'A card in each of the fifteen blocks').toBe(15);
      for (const card of cards) {
        expect(card).toMatchObject({
          borderRadius: radius,
          paddingLeft: padding,
          paddingTop: padding,
        });
        expect(card.left, 'A gutter of at least 16 pixels').toBeGreaterThanOrEqual(16);
        expect(width - card.right, 'A gutter of at least 16 pixels').toBeGreaterThanOrEqual(16);
      }
      expect(new Set(cards.map((card) => card.left)).size, 'Columns of cards').toBe(columns);
      const widest =
        Math.max(...cards.map((card) => card.right)) - Math.min(...cards.map((card) => card.left));
      expect(widest, 'The page column is at most 1120 pixels').toBeLessThanOrEqual(1120);
      await expectColumnsToHold(page, columns);

      // Every control is big enough to tap, and no label has had to wrap.
      for (const control of await controls(page).all()) {
        const box = await control.boundingBox();
        const name = (await control.getAttribute('aria-label')) ?? (await control.innerText());
        expect(box?.width, `Width of "${name}"`).toBeGreaterThanOrEqual(44);
        // A field of several lines is as high as its lines, and never lower than a field of one.
        if (await control.evaluate((one) => one.tagName === 'TEXTAREA')) {
          expect(box?.height, `Height of "${name}"`).toBeGreaterThanOrEqual(52);
        } else {
          expect([44, 52], `Height of "${name}"`).toContain(box?.height);
        }
      }

      await expectNoAccessibilityViolations(page);

      // For the viewer: the whole page at this width, one window at a time.
      await caption(page, `The window is ${width} pixels wide.`, 'bottom');
      const length = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let top = height; top < length; top += height - 80) {
        await page.evaluate((y) => {
          scrollTo(0, y);
        }, top);
        await hold(page);
      }
    });
  }
});

test('A white control changes its fill on a press, and a field with the keyboard on it stays black-edged under the pointer', async ({
  page,
}) => {
  // With motion off the scale does not answer, and from the keyboard nothing hovers first: the
  // fill has to.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(componentsPage);
  for (const name of ['Give task back', 'Skip for now', 'Save for later', 'Events']) {
    const control = page.getByRole('button', { name });
    const fill = () => control.evaluate((button) => getComputedStyle(button).backgroundColor);
    await control.focus();
    const atRest = await fill();
    await page.keyboard.down('Space');
    expect(await fill(), `The fill of "${name}" under a press`).toBe(asRgb(brand.grey));
    expect(atRest, `The fill of "${name}" at rest`).not.toBe(asRgb(brand.grey));
    await expect(control).toHaveCSS('border-top-color', asRgb(brand.black));
    await page.keyboard.up('Space');
  }
  await page.keyboard.press('Space'); // the chip is as it was

  const field = page.getByLabel('Task title');
  await field.focus();
  await expect(field).toHaveCSS('border-top-color', asRgb(brand.black));
  await field.hover();
  await expect(field, 'Black under the pointer too').toHaveCSS(
    'border-top-color',
    asRgb(brand.black),
  );
});

test('The page holds at the widths where its layout changes', async ({ page }) => {
  // A phone ends below 480, and two columns start at 1024: one pixel to either side of each.
  for (const [width, columns] of [
    [479, 1],
    [480, 1],
    [1023, 1],
    [1024, 2],
  ] as const) {
    await test.step(`${width} pixels wide`, async () => {
      await page.setViewportSize({ width, height: 720 });
      await page.goto(componentsPage);
      await expect(page.getByRole('heading', { level: 1, name: 'Components' })).toBeVisible();
      expect(await misfits(page), 'Nothing sticks out sideways or is cut off').toEqual([]);
      const lefts = await page
        .getByRole('region')
        .evaluateAll((blocks) => blocks.map((block) => block.getBoundingClientRect().left));
      expect(new Set(lefts).size, 'Columns').toBe(columns);
      await expectColumnsToHold(page, columns);
    });
  }
});

test('The sign-in screen is built from the same components and answers a press with a toast', async ({
  page,
}) => {
  const sizes = [
    { name: 'a phone', width: 390, height: 844 },
    { name: 'a phone on its side', width: 844, height: 390 },
    { name: 'a desktop', width: 1440, height: 900 },
  ];
  // The screen's toast says that a link could not be sent: every send of this test is lost.
  await page.route('**/api/sign-in/links', (route) => route.abort());
  for (const { name, width, height } of sizes) {
    await test.step(`On ${name}, ${width} by ${height}`, async () => {
      await page.setViewportSize({ width, height });
      await openWithClockStopped(page, '/');
      const button = page.getByRole('button', { name: 'Email me a sign-in link' });
      const field = page.getByLabel('Email');
      await expect(button).toBeVisible();
      expect(await misfits(page)).toEqual([]);

      // The card has the same space inside it on all four sides: no band is kept for an answer.
      const inside = await button.evaluate((send) => {
        let card = send.parentElement;
        while (card && getComputedStyle(card).boxShadow === 'none') card = card.parentElement;
        const first = card?.querySelector('h1');
        if (!card || !first) throw new Error('The sign-in screen has no card or no heading.');
        const [edge, top, bottom] = [card, first, send].map((part) => part.getBoundingClientRect());
        if (!edge || !top || !bottom) throw new Error('Unreachable: three boxes were asked for.');
        return {
          above: top.top - edge.top,
          below: edge.bottom - bottom.bottom,
          left: bottom.left - edge.left,
          right: edge.right - bottom.right,
        };
      });
      const padding = width < 480 ? 20 : 32;
      expect(inside).toEqual({ above: padding, below: padding, left: padding, right: padding });

      // The shared button and field answer the pointer.
      const fill = () => button.evaluate((send) => getComputedStyle(send).backgroundColor);
      const edge = () => field.evaluate((input) => getComputedStyle(input).borderTopColor);
      const [fillAtRest, edgeAtRest] = [await fill(), await edge()];
      await button.hover();
      await expect.poll(fill, 'The button changes under the pointer').not.toBe(fillAtRest);
      await field.hover();
      await expect.poll(edge, 'The field changes under the pointer').not.toBe(edgeAtRest);

      // The answer to a press is a toast, whole and inside the window however short the window is.
      await field.fill('alpha.member1@nucleate.test');
      await button.click();
      const answer = page.getByRole('status').getByText('Nothing was sent.');
      await expect(answer).toBeVisible();
      await expect(answer).toBeInViewport({ ratio: 1 });
      // Along the top, in one line: the toast is at the bottom, and in the window on its side a
      // caption of two lines would cut the logotype.
      await caption(
        page,
        `${width} by ${height}: the answer is a toast, inside the window.`,
        'top',
      );

      // It leaves after four seconds, and a second press is answered afresh. In a short window the
      // toast comes up under the pointer, which would rightly keep it there: move the pointer off.
      await page.mouse.move(0, 0);
      await page.clock.fastForward(3900);
      await expect(answer).toBeVisible();
      await page.clock.fastForward(200);
      await expect(answer).toBeHidden();
      await button.click();
      await expect(answer).toBeVisible();

      // The accessibility check, with the toast on screen and without. Axe waits on the page's
      // clock, so the clock runs again, and the pointer rests on the toast, which keeps it there.
      await answer.hover();
      await page.clock.resume();
      await expectNoAccessibilityViolations(page);
      await expect(answer, 'The toast was on screen for the whole check').toBeVisible();
      await page.goto('/');
      await expect(button).toBeVisible();
      await expectNoAccessibilityViolations(page);
    });
  }
});

test('Every screen’s heading breaks into lines of about one length, and none ends with a full stop', async ({
  page,
  as,
}) => {
  // A heading is a title, not a sentence, and a title of two lines is two lines of words: never a
  // line and one word left over (docs/DESIGN.md, sections 3 and 7). Every screen that is one card
  // is opened here, in the order a visitor could meet them: signed out first, then as a member.
  const consent = (await connectorClient('Claude (a test client)').askToConnect()).href;
  const identityConsent = new URL(consent);
  identityConsent.searchParams.set('scope', 'identity');
  const session = '**/api/session';
  const screens: [name: string, heading: string, open: () => Promise<unknown>][] = [
    ['The sign-in screen', 'Sign in to your chapter', () => page.goto('/')],
    ['The demo page', 'Try it with demo data', () => page.goto('/demo')],
    [
      'A request to connect, signed out',
      'An app asks to connect to nucleate.app',
      () => page.goto(consent),
    ],
    [
      'A screen that could not be loaded',
      'This screen could not be loaded',
      async () => {
        await page.route(session, (route) => route.abort());
        await page.goto('/');
      },
    ],
    [
      'Home',
      'Home',
      async () => {
        await page.unroute(session);
        await as('alpha.member1');
        await page.goto('/alpha/home');
      },
    ],
    [
      'The home of a chapter I am not in',
      'There is no chapter here for you',
      () => page.goto('/beta/home'),
    ],
    ['A request to connect', 'An app asks to connect to your chapter', () => page.goto(consent)],
    [
      'A request to see who you are',
      'An app asks to see who you are',
      () => page.goto(identityConsent.href),
    ],
    ['A request that cannot be used', 'This request cannot be used', () => page.goto('/authorize')],
  ];
  // From the narrowest phone to a desk: the card is as wide as it gets from 472 pixels on.
  const widths = [320, 360, 390, 430, 1440];

  for (const [name, words, open] of screens) {
    await test.step(`${name}: “${words}”`, async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await open();
      const heading = page.getByRole('heading', { level: 1 });
      await expect(heading, 'The heading, word for word').toHaveText(words);
      await expect(heading, 'How the heading is told to break').toHaveCSS(
        'text-wrap-style',
        'balance',
      );
      for (const width of widths) {
        await page.setViewportSize({ width, height: 844 });
        const lines = await linesOf(heading);
        const alone = lines.length > 1 ? lines.filter((line) => !line.includes(' ')) : [];
        expect(alone, `${width} wide, “${lines.join(' / ')}”: words alone on a line`).toEqual([]);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await hold(page);
    });
  }
});

test.describe('The toast and the keyboard', () => {
  /** Shows the toast with Undo by pressing its button on the components page, with the keyboard on that button. */
  async function raiseToastWithUndo(page: Page) {
    const opener = page.getByRole('button', { name: 'Show a toast with Undo' });
    await opener.focus();
    await page.keyboard.press('Enter');
    const undo = liveToast(page).getByRole('button', { name: 'Undo' });
    await expect(undo).toBeVisible();
    return { opener, undo };
  }

  test('Tab, Shift+Tab and Escape always do something, whatever had the keyboard when the toast came', async ({
    page,
  }) => {
    await openWithClockStopped(page, componentsPage);
    const opener = page.getByRole('button', { name: 'Show a toast with Undo' });
    const undo = liveToast(page).getByRole('button', { name: 'Undo' });
    const main = page.getByRole('main');
    await expect(opener).toBeVisible();
    const [first, second] = await controls(page).all();
    if (!first || !second) throw new Error('The components page has fewer than two controls.');

    await test.step('Nothing had the keyboard: Tab walks the page from its top', async () => {
      // A press that does not move the keyboard: a click in a browser that leaves it where it was.
      await opener.dispatchEvent('click');
      await expect(undo).toBeVisible();
      await expect(page.locator('body')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(first).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(second).toBeFocused();
    });

    await test.step('From Undo, Shift+Tab and Tab move on as from any control', async () => {
      await page.keyboard.press('F8');
      await expect(undo).toBeFocused();
      // The toast is the last thing on the page: the control before it is the last of the screen.
      await page.keyboard.press('Shift+Tab');
      await expect(controls(page).last()).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(undo).toBeFocused();
      // Tab from the last thing on a page goes to the browser's own controls, and once more comes
      // back to the top of the page.
      await page.keyboard.press('Tab');
      await expect(undo).not.toBeFocused();
      await page.keyboard.press('Tab');
      await expect(first).toBeFocused();
    });

    await test.step('Four seconds after the keyboard has left it, the toast leaves', async () => {
      await page.clock.fastForward(3900);
      await expect(undo).toBeVisible();
      await page.clock.fastForward(200);
      await expect(undo).toBeHidden();
    });

    await test.step('The control that raised it gave the keyboard up: every press still moves it', async () => {
      await opener.focus();
      await page.keyboard.press('Enter');
      await expect(undo).toBeVisible();
      await opener.evaluate((button: HTMLElement) => {
        button.blur();
      });
      await expect(page.locator('body')).toBeFocused();
      /** Which element of the page has the keyboard, as its place in the page. */
      const keyboardAt = () =>
        page.evaluate(() =>
          Array.from(document.querySelectorAll('*')).indexOf(
            document.activeElement ?? document.body,
          ),
        );
      let was = await keyboardAt();
      for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab']) {
        await page.keyboard.press(key);
        const is = await keyboardAt();
        expect(is, `${key} moved the keyboard`).not.toBe(was);
        was = is;
      }
    });

    await test.step('Escape dismisses the toast, and the keyboard goes to a place with a name', async () => {
      // It came to Undo from nowhere, so it goes to the screen's main content, with a ring, and Tab
      // goes on from there.
      await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      });
      await page.keyboard.press('F8');
      await expect(undo).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(undo).toBeHidden();
      await expect(main).toBeFocused();
      // Its ring is inside its own edge: the main content can be as wide as the window.
      const ring = await focusRingOf(main);
      expect(ring).toMatchObject({ line: '2px solid', offset: '-2px' });
      expect(contrast(ring.colour, await backdropOf(main))).toBeGreaterThanOrEqual(3);
      await page.keyboard.press('Tab');
      await expect(first).toBeFocused();
    });
  });

  test('A toast with Undo stays while the keyboard is on it, and gives the keyboard back when it leaves', async ({
    page,
  }) => {
    await openWithClockStopped(page, componentsPage);

    await test.step('It stays for as long as the keyboard is on Undo', async () => {
      const { undo } = await raiseToastWithUndo(page);
      await page.keyboard.press('F8');
      await expect(undo).toBeFocused();
      await page.clock.fastForward(60_000);
      await expect(undo).toBeVisible();
      await expect(undo).toBeFocused();
    });

    await test.step('Escape dismisses it: the keyboard is back where it came from', async () => {
      const opener = page.getByRole('button', { name: 'Show a toast with Undo' });
      await page.keyboard.press('Escape');
      await expect(liveToast(page).getByRole('button', { name: 'Undo' })).toBeHidden();
      await expect(opener).toBeFocused();
    });

    await test.step('Undo: the keyboard is back where it came from', async () => {
      const { opener } = await raiseToastWithUndo(page);
      await page.keyboard.press('F8');
      await page.keyboard.press('Enter');
      await expect(liveToast(page).getByText('Undone. The task is yours again.')).toBeVisible();
      await expect(opener).toBeFocused();
    });

    await test.step('Replaced by another toast: the keyboard is back where it came from', async () => {
      const { opener, undo } = await raiseToastWithUndo(page);
      await page.keyboard.press('F8');
      await expect(undo).toBeFocused();
      // Something else raises a toast: a press that does not move the keyboard stands in for it.
      await page.getByRole('button', { name: 'Show a toast', exact: true }).dispatchEvent('click');
      await expect(liveToast(page).getByText('Session saved.')).toBeVisible();
      await expect(undo).toBeHidden();
      await expect(opener).toBeFocused();
    });

    await test.step('The place it came from is gone: the keyboard goes to the main content', async () => {
      const { opener, undo } = await raiseToastWithUndo(page);
      await page.keyboard.press('F8');
      await expect(undo).toBeFocused();
      await opener.evaluate((button) => {
        button.remove();
      });
      await page.keyboard.press('Escape');
      await expect(undo).toBeHidden();
      await expect(page.getByRole('main')).toBeFocused();
    });
  });

  test('A key press that something else has handled is left alone', async ({ page }) => {
    await openWithClockStopped(page, componentsPage);
    const field = page.getByLabel('Task title');
    // A widget of its own: this field keeps Tab and F8 for itself, as an editor or a grid would.
    await field.evaluate((input: HTMLElement) => {
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Tab' || event.key === 'F8') event.preventDefault();
      });
    });
    const { undo } = await raiseToastWithUndo(page);
    await field.focus();
    await page.keyboard.press('Tab');
    await expect(field, 'Tab stays with the widget that handled it').toBeFocused();
    await page.keyboard.press('F8');
    await expect(field, 'F8 stays with the widget that handled it').toBeFocused();

    // From a control that leaves the keys alone, Tab goes to the next control and F8 to Undo.
    const chip = page.getByRole('button', { name: 'Design' });
    await chip.focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Events' })).toBeFocused();
    await page.keyboard.press('F8');
    await expect(undo).toBeFocused();
  });

  test('A window that loses focus is not the keyboard leaving the toast', async ({
    playwright,
    baseURL,
  }) => {
    // The browser the suite runs in is a headless shell: it has no window, so its pages can never
    // lose focus. This test starts Chromium whole, without a screen ("new headless"), where a page
    // that is not in front does lose focus as it does on a desktop, once Playwright's pretence that
    // every page is focused is switched off for it.
    //
    // What this proves: when another page of the same browser comes to the front, Chromium takes
    // the focus from this one (the test waits until the page itself says so), and the toast does
    // not read that as the keyboard leaving. What it does not prove: a switch to another program,
    // which no test can make. A headed Chromium sends the same events for both.
    const browser = await playwright.chromium
      .launch({ channel: 'chromium', headless: true })
      .catch((error: unknown) => {
        throw new Error(
          'This test needs Chromium whole, not only the headless shell the rest of the suite runs ' +
            'in, and it did not start. `pnpm exec playwright install chromium` installs both; on ' +
            'a new machine add `--with-deps` for the system libraries it needs.',
          { cause: error },
        );
      });
    try {
      const context = await browser.newContext(baseURL ? { baseURL } : {});
      const page = await context.newPage();
      await openWithClockStopped(page, componentsPage);
      const tools = await context.newCDPSession(page);
      await tools.send('Emulation.setFocusEmulationEnabled', { enabled: false });
      const windowHasFocus = () => page.evaluate(() => document.hasFocus());
      const switchAway = async () => {
        const other = await context.newPage();
        await other.bringToFront();
        await expect.poll(windowHasFocus, 'The window has lost focus').toBe(false);
        return async () => {
          await page.bringToFront();
          await other.close();
          await expect.poll(windowHasFocus, 'The window has focus again').toBe(true);
        };
      };

      const { opener, undo } = await raiseToastWithUndo(page);
      await page.keyboard.press('F8');
      await expect(undo).toBeFocused();
      let comeBack = await switchAway();
      await page.clock.fastForward(60_000);
      await comeBack();
      await expect(undo, 'The toast waited').toBeVisible();
      await expect(undo, 'The keyboard is where it was').toBeFocused();
      await page.clock.fastForward(60_000);
      await expect(undo, 'It still stays while the keyboard is on it').toBeVisible();
      await page.keyboard.press('Escape');
      await expect(undo).toBeHidden();
      await expect(opener, 'It still knows where the keyboard came from').toBeFocused();

      // A toast that nobody can be looking at waits: its four seconds start when the window is back.
      await page.getByRole('button', { name: 'Show a toast', exact: true }).click();
      const saved = liveToast(page).getByText('Session saved.');
      await expect(saved).toBeVisible();
      await page.mouse.move(0, 0);
      comeBack = await switchAway();
      await page.clock.fastForward(60_000);
      await comeBack();
      await expect(saved).toBeVisible();
      await page.clock.fastForward(3900);
      await expect(saved).toBeVisible();
      await page.clock.fastForward(200);
      await expect(saved).toBeHidden();
    } finally {
      await browser.close();
    }
  });

  test('In a short window, a toast clears the control that raised it', async ({ page }) => {
    const sizes = [
      { width: 844, height: 390 },
      { width: 667, height: 375 },
      { width: 360, height: 420 },
    ];
    const boxOf = async (part: Locator) => {
      const box = await part.boundingBox();
      if (!box) throw new Error('Nothing is drawn where a box was asked for.');
      return box;
    };
    // The screen's toast says that a link could not be sent: every send of this test is lost.
    await page.route('**/api/sign-in/links', (route) => route.abort());
    for (const { width, height } of sizes) {
      for (const press of ['a click', 'Enter on the button', 'Enter in the field'] as const) {
        // Two lines of caption: in the smallest window the toast is at the bottom and the logotype
        // at the top, and a strip of one line would cut the logotype where two cover it whole.
        await test.step(`${width} by ${height}, ${press}: the toast stands clear of what raised it`, async () => {
          await page.setViewportSize({ width, height });
          await openWithClockStopped(page, '/');
          const button = page.getByRole('button', { name: 'Email me a sign-in link' });
          const field = page.getByLabel('Email');
          await field.fill('alpha.member1@nucleate.test');
          if (press === 'a click') await button.click();
          else {
            await (press === 'Enter on the button' ? button : field).focus();
            await page.keyboard.press('Enter');
          }
          const raisedBy = press === 'Enter in the field' ? field : button;
          const answer = liveToast(page).getByText('Nothing was sent.');
          await expect(answer).toBeVisible();
          await expect(answer).toBeInViewport({ ratio: 1 });
          await expect(raisedBy).toBeInViewport({ ratio: 1 });
          // The pill is the message with the space around it: 52 pixels high, centred on the words.
          const [words, control] = [await boxOf(answer), await boxOf(raisedBy)];
          const pillTop = words.y + words.height / 2 - 26;
          expect(
            pillTop - (control.y + control.height),
            'Space between the two',
          ).toBeGreaterThanOrEqual(8);
        });
      }
    }
  });

  test('With motion off, a toast leaves after four seconds without a fade', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openWithClockStopped(page, componentsPage);
    await page.getByRole('button', { name: 'Show a toast', exact: true }).click();
    const toast = liveToast(page).getByText('Session saved.');
    await expect(toast).toBeVisible();
    await page.mouse.move(0, 0);
    await page.clock.fastForward(3900);
    await expect(toast).toBeVisible();
    await page.clock.fastForward(200);
    await expect(toast).toBeHidden({ timeout: 1000 });
  });

  test('A toast stays while the pointer is on it and leaves four seconds after', async ({
    page,
  }) => {
    await openWithClockStopped(page, componentsPage);
    await page.getByRole('button', { name: 'Show a toast with Undo' }).click();
    const toast = page.getByRole('status').getByText('Task given back.');
    await expect(toast).toBeVisible();

    await toast.hover();
    await page.clock.fastForward(10_000);
    await expect(toast, 'Still there under the pointer').toBeVisible();

    await page.getByRole('heading', { level: 1 }).hover();
    await page.clock.fastForward(3900);
    await expect(toast).toBeVisible();
    await page.clock.fastForward(200);
    await expect(toast).toBeHidden();
  });
});
