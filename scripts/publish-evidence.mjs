// pnpm evidence:publish: puts the videos of the stories that were just recorded on the evidence
// gallery, with a page for each story and an index, and notes each story's link on the board.
//
//   pnpm seed && pnpm e2e:evidence e2e/na-13.spec.ts && pnpm evidence:publish
//
// It takes the recordings from the results of the last run (`test-results/results.json`): for each
// story's spec, the MP4 of every passed test named `AC<n>: …`. A test that is not named for a
// criterion has no place on a story's page. The gallery is built in `evidence/gallery/`, which git
// ignores. A gallery is published whole, so the stories published before are kept: from that
// folder, or, on a machine that has never published, fetched back from the gallery itself.
import './lib/through-proxy.mjs';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { folderOf, headers, indexPage, storyPage, styles } from './lib/gallery.mjs';
import { readSettings } from './lib/local-settings.mjs';
import { account, gallery, galleryProject } from './lib/published.mjs';
import { storyOf } from './lib/stories.mjs';
import { wrangler } from './lib/wrangler.mjs';

/** @typedef {import('./lib/gallery.mjs').PublishedStory} PublishedStory */

const repository = fileURLToPath(new URL('..', import.meta.url));
const folder = join(repository, 'evidence/gallery');
const inGallery = (/** @type {string[]} */ ...path) => join(folder, ...path);
/** @param {string} words */
const say = (words) => process.stdout.write(`${words}\n`);

/** @param {string} file @returns {unknown} */
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/**
 * The recordings of the last run: for each story, the MP4 of each criterion whose test passed.
 * @returns {Map<string, Map<number, { mp4: string, test: string }>>}
 */
function recorded() {
  const results = join(repository, process.env.E2E_OUTPUT ?? 'test-results', 'results.json');
  if (!existsSync(results)) return new Map();
  const report = /** @type {import('@playwright/test/reporter').JSONReport} */ (readJson(results));
  /** @type {Map<string, Map<number, { mp4: string, test: string }>>} */
  const found = new Map();
  /** @param {import('@playwright/test/reporter').JSONReportSuite} suite */
  const read = (suite) => {
    const [, story] = /(?:^|\/)(na-\d+)\.spec\.ts$/.exec(suite.file) ?? [];
    for (const { title, tests } of story ? suite.specs : []) {
      const [, criterion] = /^AC(\d+): /.exec(title) ?? [];
      const filmed = tests
        .filter(({ projectName }) => projectName === 'evidence')
        .flatMap(({ results: runs }) => runs.filter(({ status }) => status === 'passed'))
        .flatMap(({ attachments }) => attachments.filter(({ name }) => name === 'video'))
        .map(({ path = '' }) => path.replace(/\.webm$/, '.mp4'))
        .find((mp4) => existsSync(mp4));
      if (!story || !criterion || !filmed) continue;
      const key = story.toUpperCase();
      /** @type {Map<number, { mp4: string, test: string }>} */
      const ofStory = found.get(key) ?? new Map();
      found.set(key, ofStory.set(Number(criterion), { mp4: filmed, test: title }));
    }
    for (const inner of suite.suites ?? []) read(inner);
  };
  report.suites.forEach(read);
  return found;
}

/**
 * The stories the gallery already shows: what this machine published before, or else what the
 * gallery itself says it holds, with their videos fetched back.
 * @returns {Promise<PublishedStory[]>}
 */
async function publishedBefore() {
  if (existsSync(inGallery('gallery.json'))) {
    return /** @type {PublishedStory[]} */ (readJson(inGallery('gallery.json')));
  }
  const listed = await fetch(`${gallery}/gallery.json`).catch(() => undefined);
  if (!listed?.ok) return [];
  /** @type {unknown} */
  const held = await listed.json();
  const stories = /** @type {PublishedStory[]} */ (held);
  for (const { key, criteria } of stories) {
    for (const file of criteria.flatMap(({ video }) => (video ? [video.file, video.poster] : []))) {
      const fetched = await fetch(`${gallery}/${folderOf(key)}/${file}`);
      if (!fetched.ok) throw new Error(`The gallery lists ${key}'s ${file} and does not have it.`);
      mkdirSync(inGallery(folderOf(key)), { recursive: true });
      writeFileSync(inGallery(folderOf(key), file), Buffer.from(await fetched.arrayBuffer()));
    }
  }
  return stories;
}

/**
 * Puts a story's recordings in the gallery's folder, each with a still picture of its title card
 * to show before it plays, and answers with the story as its page shows it.
 * @param {string} key @param {Map<number, { mp4: string, test: string }>} videos
 * @returns {PublishedStory}
 */
function place(key, videos) {
  const story = storyOf(key);
  mkdirSync(inGallery(folderOf(key)), { recursive: true });
  const criteria = story.criteria.map((text, at) => {
    const filmed = videos.get(at + 1);
    if (!filmed) return { text };
    const video = { file: `ac${at + 1}.mp4`, poster: `ac${at + 1}.jpg`, test: filmed.test };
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
if (now.size === 0) {
  process.stderr.write(
    'The last run recorded no criterion of any story. Record one first: `pnpm e2e:evidence e2e/<key>.spec.ts`.\n',
  );
  process.exit(1);
}
const kept = (await publishedBefore()).filter(({ key }) => !now.has(key));
const stories = [...kept, ...[...now].map(([key, videos]) => place(key, videos))].sort(
  inBacklogOrder,
);

/** @type {Record<string, string>} */
const pages = {
  'index.html': indexPage(stories),
  'styles.css': styles,
  _headers: headers,
  'gallery.json': JSON.stringify(stories, null, 2),
  ...Object.fromEntries(
    stories.map((story) => [`${folderOf(story.key)}/index.html`, storyPage(story)]),
  ),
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
for (const { key, criteria } of stories) {
  say(
    `${key}: ${criteria.filter(({ video }) => video).length} of ${criteria.length} criteria on video`,
  );
}

say(`Publishing ${stories.length} stories to ${gallery}`);
process.env.CLOUDFLARE_ACCOUNT_ID ??= account;
const deploy = ['pages', 'deploy', folder, '--project-name', galleryProject, '--branch', 'main'];
const published = wrangler([...deploy, '--commit-dirty=true'], { quiet: true });
if (!published.ok) {
  process.stderr.write(
    `${published.output.trim()}\n\nNot published. What Wrangler said is above.\n`,
  );
  process.exit(1);
}
// The board's page links each story to its videos from now on.
for (const key of now.keys()) {
  const link = `${gallery}/${folderOf(key)}/`;
  execFileSync('node', ['scripts/board.mjs', 'gallery', key, '--url', link], { cwd: repository });
  say(`${key}: ${link}`);
}
say(`\nThe gallery is at ${gallery}`);
