import { taskLimits } from '@nucleate/shared';
import { text } from '../text';

const words = text.tasks;

/** What is said under each field the shared schema refused, for the form to show. */
export interface Wrong {
  note?: string | undefined;
  links?: string | undefined;
}

/** The links field's lines as links: one address on each, with the spaces around it and the lines that say nothing let go. */
export const linksIn = (typed: string) =>
  typed
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

/** What is said of the links as a list, by the schema's own name for each way it fails: none, too many, or one twice. */
const ofTheList = {
  too_small: words.noLinks,
  too_big: words.tooManyLinks,
  custom: words.linkTwice,
} satisfies Record<string, string>;
const isOfTheList = (code: string): code is keyof typeof ofTheList => code in ofTheList;

/**
 * What the shared schema's refusals say, each under its field and one sentence for each cause: no
 * note; of the links, none, more than five, or one listed twice; of one link, that it is too long,
 * or that it is no web address beginning `https://`, which is the one sentence for every other way
 * a line can fail, since the schema does not say which part of an address is wrong. The first
 * cause found for a field is the one said.
 */
export function wrongIn(issues: { path: PropertyKey[]; code: string }[]): Wrong {
  const wrong: Wrong = {};
  for (const { path, code } of issues) {
    const [field, line] = path;
    if (field === 'note') wrong.note ??= words.noNote;
    if (field !== 'links') continue;
    const ofOne = code === 'too_big' ? words.tooLongLink(taskLimits.link) : words.badLink;
    wrong.links ??=
      line === undefined ? (isOfTheList(code) ? ofTheList[code] : words.noLinks) : ofOne;
  }
  return wrong;
}
