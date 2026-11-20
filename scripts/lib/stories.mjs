import { readdirSync, readFileSync } from 'node:fs';

const folder = new URL('../../docs/stories/', import.meta.url);

/**
 * A story as the product owner wrote it: its number, its title and the words of each acceptance
 * criterion, in order. Read from `docs/stories/`, which only the product owner changes.
 * @param {string} key the story's work item, such as `NA-17`
 */
export function storyOf(key) {
  for (const file of readdirSync(folder).filter((name) => name.endsWith('.md'))) {
    for (const block of readFileSync(new URL(file, folder), 'utf8').split(/^## /m)) {
      if (!new RegExp(`\\*\\*Work Item:\\*\\* \\[?${key}\\b`).test(block)) continue;
      const [, number = '', title = ''] = /^Story ([\d.]+): (.+)/.exec(block) ?? [];
      const [, listed = ''] = /\*\*Acceptance criteria\*\*\n((?:- .+\n?)+)/.exec(block) ?? [];
      const criteria = listed.trim().split('\n');
      return { key, number, title, criteria: criteria.map((line) => line.replace(/^- /, '')) };
    }
  }
  throw new Error(`No story in docs/stories/ has the work item ${key}.`);
}
