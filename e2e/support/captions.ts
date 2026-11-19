/**
 * What a recording adds to the screen: the title card a video opens on, and the strip that says
 * what is being shown. Both are the brand's dark blue with white letters, a colour no screen of the
 * app is filled with, so a viewer never takes them for the app. Nothing here is part of the app.
 */
const look = 'background:#043e66;color:#fff;font-family:Arial,Helvetica,sans-serif;';

const escaped = (words: string) =>
  words.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);

/** The first picture of a video: the story it belongs to, and the criterion it proves. */
export function titleCard(story: string, criterion: string): string {
  return (
    `<!doctype html><title>${escaped(story)}</title>` +
    `<body style="${look}box-sizing:border-box;height:100vh;margin:0;padding:0 96px;display:flex;flex-direction:column;justify-content:center;gap:32px;">` +
    `<p style="margin:0;font-size:32px;">nucleate.app · ${escaped(story)}</p>` +
    `<h1 style="margin:0;font-size:56px;font-weight:400;line-height:1.1;letter-spacing:-0.02em;">${escaped(criterion)}</h1>`
  );
}

/**
 * The caption: a strip along the top or the bottom of the window. Its letters are 28 pixels high
 * in the 1280 pixel frame of a recording, which can be read on a phone held sideways, and smaller
 * in a narrower window, where they would otherwise fill it.
 */
export function captionStrip(words: string, edge: 'top' | 'bottom'): string {
  return `<div style="${look}position:fixed;${edge}:0;left:0;right:0;padding:12px 24px;font-size:clamp(15px,2.2vw,28px);line-height:1.25;">${escaped(words)}</div>`;
}

/** How long a viewer needs to read these words, in milliseconds. */
export const readingTime = (words: string) => Math.min(6000, Math.max(1200, 60 * words.length));
