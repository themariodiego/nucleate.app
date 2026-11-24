// What `pnpm check:isolation` reads in the Worker's source: that a chapter's store is reached
// through the membership check and in no other way (docs/ARCHITECTURE.md, section 4). The check
// then runs the isolation suite, which asks every route and every connector tool for another
// chapter's records (scripts/check-isolation.mjs).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import ts from 'typescript';

const source = 'apps/worker/src';

/** The isolation suite: the Worker's test that asks every route and tool as Alpha's lead for Beta's records. */
export const suite = `${source}/isolation.test.ts`;

/** The one file that names the chapter stores' binding, and makes the two doors to a store. */
export const doors = `${source}/chapter/doors.ts`;

/** The door for a store with no member to check, which `doors` makes. */
const secondDoor = 'storeWithoutMembership';

/**
 * Every place that opens a chapter's store with no member to check, by how often its file calls
 * the door for that. docs/ARCHITECTURE.md, section 4, says what bounds each. This list is held
 * whole: a new line here is a new way round the membership check, and a question for the product
 * owner before it is written.
 */
export const withoutMembership = new Map([
  // An invitation is opened: its person becomes a member of the chapter that invited.
  [`${source}/auth/invitation.ts`, 1],
  // A chapter is started, with an id made a moment before.
  [`${source}/operator/operator.ts`, 1],
  // The demo chapters are loaded again, and one's people are listed.
  [`${source}/demo/demo.ts`, 2],
]);

/**
 * The Worker's source: each file's text by its path from the checkout, the tests left out. Every
 * other file of the folder is among them, whatever its kind: what cannot be read is refused, not
 * passed over (`faultsIn`).
 * @param {URL} checkout the checkout's folder
 */
export function workerSources(checkout) {
  const folder = new URL(`${source}/`, checkout);
  return new Map(
    readdirSync(folder, { recursive: true })
      .map(String)
      .filter((file) => statSync(new URL(file, folder)).isFile() && !file.endsWith('.test.ts'))
      .sort()
      .map((file) => [`${source}/${file}`, readFileSync(new URL(file, folder), 'utf8')]),
  );
}

/**
 * Every place where a file's code uses a name: as a name of its own, or in quotes, which is how a
 * binding is also reached (`env['CHAPTER']`). A comment uses nothing.
 * @param {ts.SourceFile} code the file, read
 * @param {string} name
 */
function usesOf(code, name) {
  /** @type {(ts.Identifier | ts.StringLiteralLike)[]} */
  const found = [];
  const visit = (/** @type {ts.Node} */ node) => {
    if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && node.text === name) {
      found.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(code);
  return found;
}

/**
 * Whether a name stands where only a type can: inside a type, or in an import or export of types.
 * A class that another class extends is named as a value, though TypeScript files it with types.
 * @param {ts.Node} use
 */
function isATypeAlone(use) {
  for (let around = use.parent; !ts.isSourceFile(around); around = around.parent) {
    if (ts.isHeritageClause(around)) {
      return !(around.token === ts.SyntaxKind.ExtendsKeyword && ts.isClassLike(around.parent));
    }
    const brings = [ts.isImportSpecifier, ts.isImportClause, ts.isExportSpecifier];
    const ofTypes = /** @type {{ isTypeOnly?: boolean }} */ (around).isTypeOnly === true;
    if (brings.some((is) => is(around)) && ofTypes) return true;
    // What stands after `extends` is filed with the types, and is decided by its clause above.
    if (ts.isTypeNode(around) && !ts.isExpressionWithTypeArguments(around)) return true;
  }
  return false;
}

/** The store's class, and the files that name it as a value: the one that makes it and the one that hands it to the runtime. */
const storeClass = 'ChapterStore';
const namesTheClass = [`${source}/chapter/chapter-store.ts`, `${source}/index.ts`, doors];
/**
 * The runtime's loopback bindings, by every name the runtime gives them: `ctx.exports` and the
 * `exports` of `cloudflare:workers`, and the two functions that put others in their place. They
 * hold a namespace of the chapter stores beside the binding (`exports.ChapterStore`).
 */
const loopback = ['exports', 'withExports', 'withEnvAndExports'];

const times = (/** @type {number} */ count) => (count === 1 ? 'once' : `${count} times`);

/** Whether a use of a name is a call of it: `name(…)`, and nothing between the name and the call. */
const isCalled = (/** @type {ts.Node} */ use) =>
  ts.isCallExpression(use.parent) && use.parent.expression === use;

/**
 * Whether a use of the second door's name is one of the two that are no call and are in order: an
 * import of it by its own name, and, in the file that makes it, its declaration.
 * @param {ts.Node} use
 * @param {string} file
 */
const isImportedOrMade = (use, file) =>
  (ts.isImportSpecifier(use.parent) && use.parent.propertyName === undefined) ||
  (file === doors && ts.isFunctionDeclaration(use.parent) && use.parent.name === use);

/**
 * What in the Worker's source reaches a chapter's store by a way that is not known: one sentence
 * for each fault, and none when every store opens through `chapterStore`, which takes only what
 * the membership check handed over, or at one of the known places with no member to check.
 * @param {Map<string, string>} sources each file's text by its path from the checkout
 */
export function faultsIn(sources) {
  const faults = [];
  for (const [file, text] of sources) {
    if (!file.endsWith('.ts')) {
      faults.push(
        `${file} is not a .ts file. The Worker’s code is TypeScript, and this reading knows no other: a way to a chapter’s store in a file of another kind would not be seen.`,
      );
      continue;
    }
    const code = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    if (file !== doors && usesOf(code, 'CHAPTER').length > 0) {
      faults.push(
        `${file} names the binding CHAPTER. Only ${doors} does: everything else opens a chapter’s store through chapterStore, with a chapter the membership check handed over.`,
      );
    }
    for (const name of loopback.filter((one) => usesOf(code, one).length > 0)) {
      faults.push(
        `${file} names ${name}. The runtime’s loopback bindings hold a way to every chapter’s store beside the binding, and the Worker uses them nowhere: a store opens through ${doors} alone.`,
      );
    }
    const asAValue = usesOf(code, storeClass).filter((use) => !isATypeAlone(use));
    if (!namesTheClass.includes(file) && asAValue.length > 0) {
      faults.push(
        `${file} uses ${storeClass} as a value. Outside the file that makes the store’s class and the one that hands it to the runtime it is a type alone: by its name the runtime’s loopback bindings open any chapter’s store, where ${doors} is the one way to one.`,
      );
    }
    const ofTheDoor = usesOf(code, secondDoor);
    const calls = ofTheDoor.filter(isCalled).length;
    const known = withoutMembership.get(file);
    const bounds = `A chapter’s store opens with no member to check for an invitation, a new chapter and the demo data, and for nothing else (docs/ARCHITECTURE.md, section 4): the known places and their calls are listed in scripts/lib/isolation.mjs, and a new one is a question for the product owner first.`;
    if (!ofTheDoor.every((use) => isCalled(use) || isImportedOrMade(use, file))) {
      faults.push(
        `${file} uses ${secondDoor} other than by calling it. Under another name, in quotes or handed on, its calls cannot be counted: it is imported by its own name and called where it is needed. ${bounds}`,
      );
    }
    if (calls !== (known ?? 0)) {
      const expected =
        known === undefined ? 'and is not a place that may' : `where the list knows ${known}`;
      faults.push(`${file} calls ${secondDoor} ${times(calls)}, ${expected}. ${bounds}`);
    }
  }
  return faults;
}
