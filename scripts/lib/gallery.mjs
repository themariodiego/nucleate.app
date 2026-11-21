/**
 * The pages of the evidence gallery: an index of stories, and a page for each story that lists its
 * acceptance criteria, each with the video that proves it. Plain pages with no script, written for
 * a phone held upright, where the product owner watches them. The headers they are served with are
 * the gallery function's (apps/gallery/_worker.js).
 */
import { brandDrawing } from './brand-drawing.mjs';

/**
 * The logotype at the top of every page: the brand's vector file for light backgrounds, published
 * as it is, as `logo.svg`. A page draws it as a picture, in which nothing of a file can run, and
 * it is read whole here first: a file that holds more than a brand drawing is never published.
 */
export const logo = brandDrawing('Nucleate-Logotype-RGB-Positive.svg', 'black');

/**
 * @typedef {object} Criterion one acceptance criterion of a story, in the product owner's words
 * @property {string} text
 * @property {{ file: string, poster: string, test: string, recorded?: string } | undefined} [video]
 *   the recording of the test named for it, a still picture to show before it plays, and the day
 *   it was recorded, as `2026-11-20`. Only a test that passed is published. Paths are the story's own.
 * @typedef {object} PublishedStory
 * @property {string} key the work item, such as `NA-17`
 * @property {string} number
 * @property {string} title
 * @property {Criterion[]} criteria
 */

/** @param {string} text */
const escaped = (text) =>
  text.replace(/[&<>"]/g, (sign) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[sign]};`);

/**
 * A criterion's words as a page shows them. A command that the product owner wrote between
 * backticks is set as a command.
 * @param {string} text
 */
const worded = (text) => escaped(text).replace(/`([^`]+)`/g, '<code>$1</code>');

/** A day as a person reads it: `20 November 2026`. @param {string} day as `2026-11-20` */
const dayInWords = (day) =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );

/** The folder of a story's page and videos in the gallery, and so its address there: `na-17`. */
export const folderOf = (/** @type {string} */ key) => key.toLowerCase();

/** @param {string} title @param {string} body */
const page = (title, body) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    <title>${escaped(title)}</title>
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <main>
      <a class="home" href="/"><img class="logo" src="/logo.svg" alt="Nucleate" width="${logo.width}" height="${logo.height}" /></a>
${body}
    </main>
  </body>
</html>
`;

/** How many of a story's criteria have a video, said as the index says it. */
const onVideo = (/** @type {Criterion[]} */ criteria) =>
  `${criteria.filter(({ video }) => video).length} of ${criteria.length} criteria on video`;

/**
 * The gallery's first page: every published story, in the order of the backlog.
 * @param {PublishedStory[]} stories
 */
export function indexPage(stories) {
  const links = stories.map(
    ({ key, number, title, criteria }) => `        <li>
          <a class="card" href="/${folderOf(key)}/">
            <span class="soft">${escaped(key)}</span>
            <span class="title">${escaped(number)} ${escaped(title)}</span>
            <span class="soft">${onVideo(criteria)}</span>
          </a>
        </li>`,
  );
  return page(
    'Evidence · nucleate.app',
    `      <h1>Evidence</h1>
      <p class="soft">A video for each acceptance criterion of each story, recorded from the tests that prove it. Everything in them is demo data.</p>
      <ul>
${links.join('\n')}
      </ul>`,
  );
}

/** What the gallery shows at an address that has nothing: a line that says so, and the way back. */
export const missingPage = () =>
  page(
    'Nothing here · nucleate.app',
    `      <h1>Nothing here</h1>
      <p class="soft">This address has no story and no video. A story appears here once its videos are published.</p>
      <p><a href="/">All stories</a></p>`,
  );

/** What a story's page says of a criterion that has no passed video. */
export const noVideoYet = 'No video yet.';

/**
 * A story's page: its criteria in the story's order, each with its video, that its test passed and
 * when it was recorded, or a line that says there is no video yet. A video plays in the page, with
 * the browser's own controls. The way back to the stories is at the top and at the foot: on a
 * phone the page is some screens long.
 * @param {PublishedStory} story
 */
export function storyPage({ key, number, title, criteria }) {
  const items = criteria.map(({ text, video }, at) => {
    const shown = video
      ? `<p class="soft"><strong>Passed</strong>${video.recorded ? ` · recorded on ${dayInWords(video.recorded)}` : ''}</p>
          <video controls playsinline preload="none" poster="${escaped(video.poster)}" width="1280" height="720" aria-label="Video of criterion ${at + 1}">
            <source src="${escaped(video.file)}" type="video/mp4" />
          </video>`
      : `<p class="soft">${noVideoYet}</p>`;
    return `        <li class="card">
          <p>${worded(text)}</p>
          ${shown}
        </li>`;
  });
  return page(
    `${key} · ${number} ${title}`,
    `      <p><a href="/">All stories</a></p>
      <h1><span class="soft">${escaped(key)}</span> ${escaped(number)} ${escaped(title)}</h1>
      <ol>
${items.join('\n')}
      </ol>
      <p><a href="/">All stories</a></p>`,
  );
}

// The look is the app's: the values are the tokens of docs/DESIGN.md, section 3, by their names.
export const styles = `:root {
  --canvas: #f9fafc;
  --surface: #ffffff;
  --ink: #000000;
  --ink-soft: #5b616e;
  --line: #e5e7ea;
  --line-strong: #878d9a;
  --accent-ink: #045456;
  --radius-card: 24px;
  --radius-field: 16px;
  --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.03), 0 24px 60px rgba(16, 24, 40, 0.06);
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--canvas); color: var(--ink); font: 17px/1.2 Roobert, Arial, Helvetica, sans-serif; }
main { display: grid; gap: 16px; max-width: 720px; margin: 0 auto; padding: 0 16px 96px; }
/* The logotype brings its own clear space: its height on every side. It leads to the first page,
   so it is a thing to tap, 44 high: 6 of the 32 above and below it are the link's own. */
.home { display: block; justify-self: center; margin: 26px 0; padding: 6px 0; }
.logo { display: block; width: auto; height: 32px; }
h1 { margin: 0; font-size: 32px; font-weight: 400; line-height: 1.1; overflow-wrap: anywhere; }
p { margin: 0; }
.soft { color: var(--ink-soft); font-size: 15px; }
.soft strong { color: var(--accent-ink); font-weight: 400; }
code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 0.9em; overflow-wrap: anywhere; }
h1 .soft { display: block; padding-bottom: 8px; }
ul, ol { display: grid; gap: 16px; margin: 8px 0 0; padding: 0; list-style: none; }
ol { counter-reset: criterion; }
.card { display: grid; gap: 12px; padding: 20px; border-radius: var(--radius-card); background: var(--surface); box-shadow: var(--shadow-card); }
ol .card::before { counter-increment: criterion; content: 'Criterion ' counter(criterion); color: var(--ink-soft); font-size: 15px; }
a { color: var(--ink); }
a.card { text-decoration: none; }
/* A card at rest has no edge but its shadow. The edge it gets is there from the start, unseen. */
.card { border: 1px solid transparent; }
/* How a link answers (docs/DESIGN.md, section 4): under the pointer, where there is one, and to a press. */
@media (hover: hover) {
  a.card:hover { border-color: var(--line-strong); }
  p > a:hover { text-decoration: none; }
}
a.card:active { border-color: var(--ink); background: var(--line); }
p > a:active { color: var(--ink-soft); }
a .title { font-size: 20px; line-height: 1.1; }
p > a { display: inline-flex; align-items: center; min-height: 44px; }
a:focus-visible, video:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
@media (prefers-reduced-motion: no-preference) {
  a { transition: border-color 150ms cubic-bezier(0.2, 0.8, 0.2, 1), background-color 150ms cubic-bezier(0.2, 0.8, 0.2, 1), color 150ms cubic-bezier(0.2, 0.8, 0.2, 1); }
}
video { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; border-radius: var(--radius-field); background: var(--ink); }
@media (min-width: 480px) {
  :root { --radius-card: 32px; }
  .card { padding: 32px; }
}
`;
