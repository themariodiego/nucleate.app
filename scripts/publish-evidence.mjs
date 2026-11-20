// pnpm evidence:publish: puts the videos of the stories that were just recorded on the evidence
// gallery, with a page for each story and an index, and notes each story's link on the board.
//
//   pnpm seed && pnpm e2e:evidence e2e/na-13.spec.ts && pnpm evidence:publish
//
// It takes the recordings from the results of the last run (`test-results/results.json`): for each
// story's spec, the MP4 of every passed test named `AC<n>: …`. A test that is not named for a
// criterion has no place on a story's page. So the videos in the gallery are the files QA judged.
//
// The gallery is a bucket and one function that reads it (scripts/lib/gallery-home.mjs). This
// command sends a story's files to the bucket and writes every page anew; the stories published
// before are the ones the bucket's own list names, and their videos stay where they are. It can
// send nowhere but to that bucket (scripts/lib/gallery-store.mjs), and it deletes nothing.
//
//   pnpm evidence:publish NA-13     sends a story again from `evidence/gallery/`, where an
//                                   earlier run on this machine placed it, without a new recording
import './lib/through-proxy.mjs';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeHome } from './lib/gallery-home.mjs';
import { put, read } from './lib/gallery-store.mjs';
import { folderOf, indexPage, missingPage, storyPage, styles } from './lib/gallery.mjs';
import { readSettings } from './lib/local-settings.mjs';
import { gallery } from './lib/published.mjs';
import { storyOf } from './lib/stories.mjs';

/** @typedef {import('./lib/gallery.mjs').PublishedStory} PublishedStory */

const repository = fileURLToPath(new URL('..', import.meta.url));
const folder = join(repository, 'evidence/gallery');
const inGallery = (/** @type {string[]} */ ...path) => join(folder, ...path);
/** @param {string} words */
const say = (words) => process.stdout.write(`${words}\n`);

/** @param {string} file @returns {unknown} */
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** @typedef {{ mp4: string, test: string, recorded: string }} Recording a criterion's video, its test and the day it was recorded */

/**
 * The recordings of the last run: for each story, the MP4 of each criterion whose test passed.
 * @returns {Map<string, Map<number, Recording>>}
 */
function recorded() {
  const results = join(repository, process.env.E2E_OUTPUT ?? 'test-results', 'results.json');
  if (!existsSync(results)) return new Map();
  const report = /** @type {import('@playwright/test/reporter').JSONReport} */ (readJson(results));
  /** @type {Map<string, Map<number, Recording>>} */
  const found = new Map();
  /** @param {import('@playwright/test/reporter').JSONReportSuite} suite */
  const read = (suite) => {
    const [, story] = /(?:^|\/)(na-\d+)\.spec\.ts$/.exec(suite.file) ?? [];
    for (const { title, tests } of story ? suite.specs : []) {
      const [, criterion] = /^AC(\d+): /.exec(title) ?? [];
      const filmed = tests
        .filter(({ projectName }) => projectName === 'evidence')
        .flatMap(({ results: runs }) => runs.filter(({ status }) => status === 'passed'))
        .flatMap(({ attachments, startTime }) =>
          attachments
            .filter(({ name }) => name === 'video')
            .map(({ path = '' }) => ({
              mp4: path.replace(/\.webm$/, '.mp4'),
              recorded: startTime.slice(0, 10),
            })),
        )
        .find(({ mp4 }) => existsSync(mp4));
      if (!story || !criterion || !filmed) continue;
      const key = story.toUpperCase();
      /** @type {Map<number, Recording>} */
      const ofStory = found.get(key) ?? new Map();
      found.set(key, ofStory.set(Number(criterion), { ...filmed, test: title }));
    }
    for (const inner of suite.suites ?? []) read(inner);
  };
  report.suites.forEach(read);
  return found;
}

/** The files of a story that are not its page: each criterion's video and the still picture shown before it. */
const filesOf = (/** @type {PublishedStory} */ { key, criteria }) =>
  criteria.flatMap(({ video }) =>
    video ? [`${folderOf(key)}/${video.file}`, `${folderOf(key)}/${video.poster}`] : [],
  );

/**
 * A story that an earlier run on this machine placed in the gallery's folder, to be sent again.
 * @param {string} key
 */
function placedBefore(key) {
  const placed = existsSync(inGallery('gallery.json'))
    ? /** @type {PublishedStory[]} */ (readJson(inGallery('gallery.json')))
    : [];
  const story = placed.find((one) => one.key === key);
  if (!story || !filesOf(story).every((file) => existsSync(inGallery(file)))) {
    throw new Error(
      `This machine holds no recording of ${key} in evidence/gallery/. Record it first.`,
    );
  }
  // One placed before the day was kept: its files were placed here on the day they were recorded.
  const criteria = story.criteria.map(({ text, video }) => {
    if (!video || video.recorded) return { text, video };
    const placedOn = statSync(inGallery(folderOf(key), video.file)).mtime.toISOString();
    return { text, video: { ...video, recorded: placedOn.slice(0, 10) } };
  });
  return { ...story, criteria };
}

/**
 * Puts a story's recordings in the gallery's folder, each with a still picture of its title card
 * to show before it plays, and answers with the story as its page shows it.
 * @param {string} key @param {Map<number, Recording>} videos
 * @returns {PublishedStory}
 */
function place(key, videos) {
  const story = storyOf(key);
  mkdirSync(inGallery(folderOf(key)), { recursive: true });
  const criteria = story.criteria.map((text, at) => {
    const filmed = videos.get(at + 1);
    if (!filmed) return { text };
    const { test, recorded: day } = filmed;
    const video = { file: `ac${at + 1}.mp4`, poster: `ac${at + 1}.jpg`, test, recorded: day };
    copyFileSync(filmed.mp4, inGallery(folderOf(key), video.file));
    // One second in, the title card is on screen: the story and the criterion, in letters a phone shows.
    const still = ['-ss', '1', '-i', filmed.mp4, '-frames:v', '1', '-q:v', '3'];
    execFileSync('ffmpeg', ['-y', '-v', 'error', ...still, inGallery(folderOf(key), video.poster)]);
    return { text, video };
  });
  return { ...story, criteria };
}

/** Story 1.10 comes after story 1.9, and Epic 2 after Epic 1. */
const inBacklogOrder = (/** @type {PublishedStory} */ one, /** @type {PublishedStory} */ other) =>
  one.number.localeCompare(other.number, 'en', { numeric: true });

const now = recorded();
const again = process.argv.slice(2).map((key) => key.toUpperCase());
if (now.size === 0 && again.length === 0) {
  process.stderr.write(
    'The last run recorded no criterion of any story. Record one first: `pnpm e2e:evidence e2e/<key>.spec.ts`.\n',
  );
  process.exit(1);
}
const sent = [
  ...again.filter((key) => !now.has(key)).map(placedBefore),
  ...[...now].map(([key, videos]) => place(key, videos)),
];

await makeHome(say);
/** @type {unknown} */
const listed = JSON.parse((await read('gallery.json')) ?? '[]');
const kept = /** @type {PublishedStory[]} */ (listed);
const stories = [...kept.filter(({ key }) => !sent.some((one) => one.key === key)), ...sent].sort(
  inBacklogOrder,
);

/** @type {Record<string, string>} */
const pages = {
  'index.html': indexPage(stories),
  '404.html': missingPage(),
  'styles.css': styles,
  ...Object.fromEntries(
    stories.map((story) => [`${folderOf(story.key)}/index.html`, storyPage(story)]),
  ),
  // The list goes last: it never names a story whose page and videos are not there yet.
  'gallery.json': JSON.stringify(stories, null, 2),
};
// Nothing secret is published: a page that carried a secret of this machine would stop here.
const secrets = Object.entries(readSettings()).flatMap(([name, value]) =>
  /_(SECRET|TOKEN|KEY)$/.test(name) && value ? [value] : [],
);
for (const [name, contents] of Object.entries(pages)) {
  if (secrets.some((secret) => contents.includes(secret))) {
    throw new Error(`${name} carries a secret of this machine. Nothing was published.`);
  }
  mkdirSync(dirname(inGallery(name)), { recursive: true });
  writeFileSync(inGallery(name), contents);
}
copyFileSync(join(repository, 'brand/nucleate/nucleate-logo-black.png'), inGallery('logo.png'));

say(`Publishing to ${gallery}`);
for (const story of sent) {
  for (const file of filesOf(story)) await put(file, new Uint8Array(readFileSync(inGallery(file))));
  const { key, criteria } = story;
  say(
    `${key}: ${criteria.filter(({ video }) => video).length} of ${criteria.length} criteria on video`,
  );
}
await put('logo.png', new Uint8Array(readFileSync(inGallery('logo.png'))));
for (const [name, contents] of Object.entries(pages)) await put(name, contents);

// Published means a visitor gets it: the gallery itself is asked for each story that was sent.
for (const { key } of sent) {
  const link = `${gallery}/${folderOf(key)}/`;
  const shown = await fetch(link);
  if (!shown.ok || !(await shown.text()).includes(key)) {
    throw new Error(
      `${link} does not show ${key} (status ${shown.status}), though its files were sent.`,
    );
  }
  // The board's page links the story to its videos from now on.
  execFileSync('node', ['scripts/board.mjs', 'gallery', key, '--url', link], { cwd: repository });
  say(`${key}: ${link}`);
}
say(`\nThe gallery is at ${gallery} and shows ${stories.map(({ key }) => key).join(', ')}.`);
