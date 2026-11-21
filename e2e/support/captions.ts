/**
 * What a film adds to the pictures of a test: the title card it opens on, and the strip that says
 * what is being shown. Both are drawn for the frame of the video, 1280 by 720, and never for the
 * window under test, so their letters are the same size whatever window is filmed.
 *
 * The product owner watches these videos on a phone held upright, where the frame is 390 pixels
 * wide and everything in it is 30% of its size. So nothing here is set smaller than 44 pixels, the
 * design guide's smaller display size: 13 pixels on that phone.
 *
 * The look is the brand's: black with white letters, in the brand's font stack. No screen of the app
 * is black from edge to edge, so a viewer never takes a card or a strip for the app.
 */
import { brandDrawing } from '../../scripts/lib/brand-drawing.mjs';

const type = 'font-family:Roobert,Arial,Helvetica,sans-serif;font-weight:400;';
const blackWithWhite = 'background:#000;color:#fff;';
const page = '<!doctype html><meta charset="utf-8">';

/** What is behind a window that does not fill the frame: the guide's darkest grey, not the black of a strip. */
export const stage = '#2A2D33';

const escaped = (words: string) =>
  words.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);

/**
 * The first picture of a film: the white logotype, the story the film belongs to, and the criterion
 * it proves. The logotype has its own height clear on every side, as the brand asks. The criterion
 * is in the larger display size, or the smaller when it is too long for that.
 *
 * The card is black, so it takes the brand's vector file for dark backgrounds itself, read whole
 * and refused if it does not draw in white: a film cannot be cut with the black one. The card
 * carries the file as it is and draws it as a picture, so it is sharp in a frame of any size and
 * nothing in it can run.
 */
export function titleCard(story: string, criterion: string): string {
  const logotype = brandDrawing('Nucleate-Logotype-RGB-Negative.svg', 'white').file;
  const size = criterion.length > 150 ? 44 : 64;
  return (
    `${page}<body style="${type}${blackWithWhite}box-sizing:border-box;height:100vh;margin:0;padding:64px 96px;display:flex;flex-direction:column;justify-content:center;">` +
    `<img alt="Nucleate" src="data:image/svg+xml;base64,${Buffer.from(logotype).toString('base64')}" style="align-self:start;height:44px;">` +
    `<p style="margin:64px 0 16px;font-size:44px;line-height:1;">${escaped(story)}</p>` +
    `<h1 style="margin:0;font-size:${size}px;font-weight:400;line-height:1.1;letter-spacing:-0.02em;">${escaped(criterion)}</h1>`
  );
}

/** What lies over the film while nothing is said: a picture that is see-through all over. */
export const nothing = page;

/** Where a caption strip lies: along the top of the frame, or along the bottom when the proof is at the top. */
export type Edge = 'top' | 'bottom';

/** The caption: a strip along one edge of the frame, as wide as the frame. Around it the picture shows through. */
export function captionStrip(words: string, edge: Edge): string {
  return (
    `${page}<body style="margin:0;">` +
    `<p style="${type}${blackWithWhite}position:fixed;${edge}:0;left:0;right:0;margin:0;padding:12px 32px;font-size:44px;line-height:1.1;">${escaped(words)}</p>`
  );
}

/** How long a viewer needs to read these words, in milliseconds: never less than `atLeast`, never more than six seconds. */
export const readingTime = (words: string, atLeast: number) =>
  Math.min(6000, Math.max(atLeast, 60 * words.length));
