import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { brandFolder } from './brand-drawing.mjs';
import { folderOf, indexPage, logo, missingPage, storyPage, styles } from './gallery.mjs';

/** @type {import('./gallery.mjs').PublishedStory} */
const story = {
  key: 'NA-3',
  number: '1.1',
  title: 'Open the door & <keep> it open',
  criteria: [
    {
      text: 'The door opens.',
      video: { file: 'ac1.mp4', poster: 'ac1.jpg', test: 'AC1: it opens' },
    },
    { text: 'It says "welcome" <b>once</b>.' },
  ],
};

test('a story’s page lists its criteria in order, each with its video or a line that there is none', () => {
  const page = storyPage(story);

  const [first = '', second = ''] = page.split('<li class="card">').slice(1);
  expect(first).toContain('<p>The door opens.</p>');
  expect(first).toContain('<source src="ac1.mp4" type="video/mp4" />');
  expect(second).toContain('No video yet.');
  expect(second).not.toContain('<video');
});

test('a video plays in the page on a phone: its own controls, inline, and a picture before anything loads', () => {
  const [video = ''] = /<video[^>]*>/.exec(storyPage(story)) ?? [];

  expect(video).toContain(' controls ');
  expect(video).toContain(' playsinline ');
  expect(video).toContain(' preload="none" ');
  expect(video).toContain(' poster="ac1.jpg" ');
});

test('words from a story are written as words, never as markup', () => {
  const pages = storyPage(story) + indexPage([story]);

  expect(pages).toContain('Open the door &amp; &lt;keep&gt; it open');
  expect(pages).toContain('It says &quot;welcome&quot; &lt;b&gt;once&lt;/b&gt;.');
  expect(pages).not.toContain('<keep>');
  expect(pages).not.toContain('<b>');
});

test('the index links each story to its page and says how many criteria are on video', () => {
  const index = indexPage([story, { ...story, key: 'NA-17', number: '1.5', criteria: [] }]);

  expect(index).toContain('<a class="card" href="/na-3/">');
  expect(index).toContain('1 of 2 criteria on video');
  expect(index).toContain('<a class="card" href="/na-17/">');
  expect(folderOf('NA-17')).toBe('na-17');
});

test('every page asks not to be indexed, and has nothing in it that is not the gallery’s own', () => {
  for (const page of [indexPage([story]), storyPage(story), missingPage()]) {
    expect(page).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(page).not.toMatch(/<script|style=|https?:/);
  }
});

test('an address with nothing says so and leads back to the stories', () => {
  expect(missingPage()).toContain('<h1>Nothing here</h1>');
  expect(missingPage()).toContain('<a href="/">All stories</a>');
});

test('a criterion with a video says that its test passed, and on which day it was recorded', () => {
  const recorded = {
    ...story,
    criteria: [
      { text: 'The door opens.', video: { ...story.criteria[0]?.video, recorded: '2026-11-20' } },
      ...story.criteria.slice(1),
    ],
  };
  const [first = '', second = ''] = storyPage(/** @type {typeof story} */ (recorded))
    .split('<li class="card">')
    .slice(1);

  expect(first).toContain(
    '<p class="soft"><strong>Passed</strong> · recorded on 20 November 2026</p>',
  );
  // A criterion without a video claims nothing.
  expect(second).not.toContain('Passed');
  // One published before the day was kept says what is known: that it passed.
  expect(storyPage(story)).toContain('<p class="soft"><strong>Passed</strong></p>');
});

test('a command in a criterion’s words is set as a command, not shown between backticks', () => {
  const page = storyPage({
    ...story,
    criteria: [{ text: 'After `pnpm setup` and `pnpm dev`, I see `<main>`.' }],
  });

  expect(page).toContain(
    '<p>After <code>pnpm setup</code> and <code>pnpm dev</code>, I see <code>&lt;main&gt;</code>.</p>',
  );
  expect(page).not.toContain('`');
});

test('a story’s page leads back to the stories at its foot too, and the logo leads there from every page', () => {
  const page = storyPage(story);

  expect(page.split('</ol>')[1]).toContain('<p><a href="/">All stories</a></p>');
  expect(page.split('<h1>')[0]).toContain('<p><a href="/">All stories</a></p>');
  for (const one of [page, indexPage([story]), missingPage()]) {
    expect(one).toMatch(
      /<a class="home" href="\/"><img class="logo" [^>]* alt="Nucleate" [^>]*\/><\/a>/,
    );
  }
});

test('every page draws the logotype from the brand’s vector file for light backgrounds, in the file’s own proportions', () => {
  // What is published as `logo.svg` is the brand's file as it is: sharp on any phone.
  const brand = readFileSync(new URL('Nucleate-Logotype-RGB-Positive.svg', brandFolder), 'utf8');
  expect(logo.file).toBe(brand);
  for (const one of [storyPage(story), indexPage([story]), missingPage()]) {
    expect(one).toContain(
      '<img class="logo" src="/logo.svg" alt="Nucleate" width="870" height="122" />',
    );
  }
});

test('a card that is a link, and a link, answer the pointer and a press', () => {
  // Under the pointer only where there is one: a phone has no hover to get stuck in.
  expect(styles).toMatch(
    /@media \(hover: hover\) \{[^@]*a\.card:hover \{ border-color: var\(--line-strong\); \}/,
  );
  expect(styles).toMatch(/@media \(hover: hover\) \{[^@]*p > a:hover \{ text-decoration: none; \}/);
  expect(styles).toContain('a.card:active { border-color: var(--ink); background: var(--line); }');
  expect(styles).toContain('p > a:active { color: var(--ink-soft); }');
});
