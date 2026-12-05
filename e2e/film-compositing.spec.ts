import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect } from '@playwright/test';
import { frame, phone } from '../scripts/lib/screens.mjs';
import { captionStrip, stage, titleCard } from './support/captions';
import { test } from './support/evidence';
import { Film } from './support/film';
import { probe } from './support/video';

const exec = promisify(execFile);

// Compare the encoded pixels with the complete card or strip as drawn for the final frame.
// Encoders may map black to 0 or 16. Keep the black strip, dark stage and light lettering
// distinct, then measure the structural similarity of their shapes.
async function similarity(movie: string, second: number, reference: string) {
  const shapes = "format=gray,lut=y='if(gt(val,128),255,if(gt(val,30),64,0))'";
  const { stderr } = await exec('ffmpeg', [
    ...['-ss', String(second), '-i', movie, '-i', reference],
    '-lavfi',
    `[0:v]${shapes}[film];[1:v]${shapes}[still];[film][still]ssim`,
    ...['-frames:v', '1', '-f', 'null', '-'],
  ]);
  const score = /All:([\d.]+)/.exec(stderr);
  if (!score) throw new Error('FFmpeg could not compare the encoded frame with its reference.');
  return Number(score[1]);
}

test.use({
  ...phone,
  // Film a page in its own context so the evidence fixture can never start a second screencast on it.
  page: async ({ browser }, use) => {
    const subject = await browser.newPage(phone);
    try {
      await use(subject);
    } finally {
      await subject.context().close();
    }
  },
});

test('A high-density phone film preserves the full title and the measured caption strip', async ({
  page,
  browser,
}, info) => {
  const story = 'NA-50';
  const title = 'AC1: on the day a crew member ticks in a confirmed attendee @phone';
  const caption =
    'A crew member taps the confirmed name and reopens the list to see who checked in.';
  expect(await page.evaluate(() => devicePixelRatio)).toBe(phone.deviceScaleFactor);
  await page.setContent('<meta name="viewport" content="width=device-width">');
  await page.addStyleTag({ content: 'body { background: ' + stage + '; }' });
  const film = await Film.start(page, info.outputPath('phone'));
  film.say(caption, 'bottom');
  const strip = await film.strip(title);
  // Keep several frames of the caption after the title card for the comparison below.
  await page.waitForTimeout(400);
  const output = info.outputPath('phone-film');
  await film.cut({ story, criterion: title }, output);

  const movie = output + '.mp4';
  const { width, height, seconds } = await probe(movie);
  expect({ width, height }).toEqual(frame);
  const reference = await browser.newPage({
    viewport: frame,
    isMobile: false,
    deviceScaleFactor: 1,
  });
  try {
    await reference.setContent(titleCard(story, title));
    const card = info.outputPath('reference-title.png');
    await reference.screenshot({ path: card });
    expect(await similarity(movie, 1, card), 'Complete opening card').toBeGreaterThan(0.99);

    await reference.setContent(captionStrip(caption, 'bottom'));
    await reference.addStyleTag({ content: 'body { background: ' + stage + '; }' });
    const box = await reference.locator('p').boundingBox();
    if (!box) throw new Error('The reference caption is missing.');
    expect(strip).toEqual({ top: box.y, bottom: box.y + box.height });
    const words = info.outputPath('reference-caption.png');
    await reference.screenshot({ path: words });
    expect(
      await similarity(movie, seconds - 0.08, words),
      'Complete bottom caption',
    ).toBeGreaterThan(0.99);
  } finally {
    await reference.context().close();
  }
});
