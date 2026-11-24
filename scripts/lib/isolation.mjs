// What `pnpm check:isolation` reads in the Worker's source: that a chapter's store is reached
// through the membership check and in no other way (docs/ARCHITECTURE.md, section 4). The check
// then runs the isolation suite, which asks every route and every connector tool for another
// chapter's records (scripts/check-isolation.mjs).
import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';

const source = 'apps/worker/src';

/** The isolation suite: the Worker's test that asks every route and tool as Alpha's lead for Beta's records. */
export const suite = `${source}/isolation.test.ts`;

/** The one file that names the chapter stores' binding, and makes the two doors to a store. */
export const doors = `${source}/chapter/doors.ts`;

/**
 * Every place that opens a chapter's store with no member to check, by how often its file names
 * the door for that, its import counted. docs/ARCHITECTURE.md, section 4, says what bounds each.
 * This list is held whole: a new line here is a new way round the membership check, and a question
 * for the product owner before it is written.
 */
export const withoutMembership = new Map([
  // Where the door is made.
  [doors, 1],
  // An invitation is opened: its person becomes a member of the chapter that invited.
  [`${source}/auth/invitation.ts`, 2],
  // A chapter is started, with an id made a moment before.
  [`${source}/operator/operator.ts`, 2],
  // The demo chapters are loaded again, and one's people are listed.
  [`${source}/demo/demo.ts`, 3],
]);

/**
 * The Worker's source: each file's text by its path from the checkout, the tests left out.
 * @param {URL} checkout the checkout's folder
 */
export function workerSources(checkout) {
  const folder = new URL(`${source}/`, checkout);
  return new Map(
    readdirSync(folder, { recursive: true })
      .map(String)
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .sort()
      .map((file) => [`${source}/${file}`, readFileSync(new URL(file, folder), 'utf8')]),
  );
}

/**
 * How often a file's code uses a name: as a name of its own, or in quotes, which is how a binding
 * is also reached (`env['CHAPTER']`). A comment uses nothing.
 * @param {string} text the file's text
 * @param {string} name
 */
function uses(text, name) {
  let count = 0;
  const visit = (/** @type {ts.Node} */ node) => {
    if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && node.text === name) count += 1;
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('source.ts', text, ts.ScriptTarget.Latest));
  return count;
}

const times = (/** @type {number} */ count) => (count === 1 ? 'once' : `${count} times`);

/**
 * What in the Worker's source reaches a chapter's store by a way that is not known: one sentence
 * for each fault, and none when every store opens through `chapterStore`, which takes only what
 * the membership check handed over, or at one of the known places with no member to check.
 * @param {Map<string, string>} sources each file's text by its path from the checkout
 */
export function faultsIn(sources) {
  const faults = [];
  for (const [file, text] of sources) {
    if (file !== doors && uses(text, 'CHAPTER') > 0) {
      faults.push(
        `${file} names the binding CHAPTER. Only ${doors} does: everything else opens a chapter’s store through chapterStore, with a chapter the membership check handed over.`,
      );
    }
    const [named, known] = [uses(text, 'storeWithoutMembership'), withoutMembership.get(file)];
    if (named === (known ?? 0)) continue;
    const found = `${file} names storeWithoutMembership ${times(named)}`;
    faults.push(
      `${found}, ${known === undefined ? 'and is not a place that may' : `where ${known} are known`}. A chapter’s store opens with no member to check for an invitation, a new chapter and the demo data, and for nothing else (docs/ARCHITECTURE.md, section 4): the known places are listed in scripts/lib/isolation.mjs, and a new one is a question for the product owner first.`,
    );
  }
  return faults;
}
