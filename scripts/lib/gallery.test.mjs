import { expect, test } from 'vitest';
import { folderOf, indexPage, missingPage, storyPage } from './gallery.mjs';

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
